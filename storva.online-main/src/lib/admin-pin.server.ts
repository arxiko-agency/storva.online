import { hmacSha256Hex, timingSafeEqualStr } from "./razorpay.server";

const PIN_REGEX = /^\d{6}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const TOKEN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

type StoredPinRecord = {
  pinHash: string;
  pinSalt: string;
  failedAttempts: number;
  lockedUntil: string | null;
  updatedAt: string | null;
  source: "table" | "audit";
};

function getTokenSecret(): string {
  const secret = process.env["SUPER_ADMIN_TOKEN_SECRET"] || process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("SUPER_ADMIN_TOKEN_SECRET is not configured.");
  return secret;
}

function getEnvPin(): string | null {
  const raw =
    process.env["ADMIN_PANEL_PIN"]?.trim() ||
    process.env["SUPER_ADMIN_PIN"]?.trim();
  return raw && PIN_REGEX.test(raw) ? raw : null;
}

export function isValidSixDigitPin(pin: string): boolean {
  return PIN_REGEX.test(pin.trim());
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function hashSixDigitPin(pin: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const clean = pin.trim();
  if (!isValidSixDigitPin(clean)) {
    throw new Error("PIN must be exactly 6 digits.");
  }
  const saltBytes = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const salt = saltHex ?? bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(clean),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes as unknown as BufferSource,
      iterations: 100_000,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );
  return { hash: bytesToHex(new Uint8Array(bits)), salt };
}

export async function issueAdminPinToken(userId: string): Promise<{ token: string; expiresAt: string }> {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = `${userId}.${exp}`;
  const sig = await hmacSha256Hex(getTokenSecret(), payload);
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export async function verifyAdminPinToken(token: string | null | undefined, userId: string): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  if (parts.length !== 3) return false;
  const [uid, expStr, sig] = parts;
  if (!uid || !expStr || !sig || uid !== userId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  const expected = await hmacSha256Hex(getTokenSecret(), `${uid}.${expStr}`);
  return timingSafeEqualStr(expected, sig);
}

async function readStoredPin(): Promise<StoredPinRecord | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // 1. Prefer dedicated platform_admin_security table (migration 0022)
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabaseAdmin as any)
      .from("platform_admin_security")
      .select("pin_hash, pin_salt, failed_attempts, locked_until, updated_at")
      .eq("id", "default")
      .maybeSingle();

    if (!error && data?.pin_hash && data?.pin_salt) {
      return {
        pinHash: String(data.pin_hash),
        pinSalt: String(data.pin_salt),
        failedAttempts: Number(data.failed_attempts ?? 0),
        lockedUntil: data.locked_until ? String(data.locked_until) : null,
        updatedAt: data.updated_at ? String(data.updated_at) : null,
        source: "table",
      };
    }
  } catch {
    /* table may not be migrated yet; fall back to audit_log */
  }

  // 2. Fallback to audit_log config event so PIN works even prior to running 0022 SQL
  try {
    const { data } = await supabaseAdmin
      .from("audit_log")
      .select("details, created_at")
      .eq("entity", "platform_admin_pin")
      .eq("action", "admin_pin.config")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const details = (data?.details ?? null) as Record<string, unknown> | null;
    if (details && typeof details["pinHash"] === "string" && typeof details["pinSalt"] === "string") {
      return {
        pinHash: details["pinHash"],
        pinSalt: details["pinSalt"],
        failedAttempts: Number(details["failedAttempts"] ?? 0),
        lockedUntil: typeof details["lockedUntil"] === "string" ? details["lockedUntil"] : null,
        updatedAt: data?.created_at ?? null,
        source: "audit",
      };
    }
  } catch {
    /* ignore */
  }

  return null;
}

async function saveStoredPin(params: {
  userId: string;
  pinHash: string;
  pinSalt: string;
  failedAttempts: number;
  lockedUntil: string | null;
}): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Try dedicated table first
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any).from("platform_admin_security").upsert({
      id: "default",
      pin_hash: params.pinHash,
      pin_salt: params.pinSalt,
      failed_attempts: params.failedAttempts,
      locked_until: params.lockedUntil,
      updated_by: params.userId,
      updated_at: new Date().toISOString(),
    });
    if (!error) return;
  } catch {
    /* fallback to audit_log */
  }

  const { error: auditErr } = await supabaseAdmin.from("audit_log").insert({
    owner_id: params.userId,
    entity: "platform_admin_pin",
    entity_id: params.userId,
    action: "admin_pin.config",
    actor: params.userId,
    details: {
      pinHash: params.pinHash,
      pinSalt: params.pinSalt,
      failedAttempts: params.failedAttempts,
      lockedUntil: params.lockedUntil,
    },
  });
  if (auditErr) {
    throw new Error("Could not store Super Admin PIN cleanly. Run database/apply-missing.sql in Supabase.");
  }
}

export async function getAdminPinState(userId: string, token?: string | null) {
  const [stored, unlocked] = await Promise.all([readStoredPin(), verifyAdminPinToken(token, userId)]);
  const envPin = getEnvPin();
  const hasPin = Boolean(stored || envPin);
  const lockedUntilMs = stored?.lockedUntil ? Date.parse(stored.lockedUntil) : 0;
  const isLocked = Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now();
  return {
    pinConfigured: hasPin,
    unlocked,
    isLocked,
    lockedUntil: isLocked ? stored?.lockedUntil ?? null : null,
    failedAttempts: stored?.failedAttempts ?? 0,
    maxAttempts: MAX_FAILED_ATTEMPTS,
  };
}

export async function setupInitialAdminPin(userId: string, pin: string) {
  const existing = await readStoredPin();
  const envPin = getEnvPin();
  if (existing || envPin) {
    throw new Error("A 6-digit Super Admin PIN is already configured. Enter it to unlock.");
  }
  const { hash, salt } = await hashSixDigitPin(pin);
  await saveStoredPin({
    userId,
    pinHash: hash,
    pinSalt: salt,
    failedAttempts: 0,
    lockedUntil: null,
  });
  return issueAdminPinToken(userId);
}

export async function verifyAndUnlockAdminPin(userId: string, pin: string) {
  const clean = pin.trim();
  if (!isValidSixDigitPin(clean)) {
    throw new Error("Enter a valid 6-digit numeric PIN.");
  }

  const stored = await readStoredPin();
  const envPin = getEnvPin();

  if (!stored && !envPin) {
    throw new Error("PIN_NOT_CONFIGURED: Set up your 6-digit Super Admin PIN first.");
  }

  if (stored?.lockedUntil) {
    const lockMs = Date.parse(stored.lockedUntil);
    if (Number.isFinite(lockMs) && lockMs > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((lockMs - Date.now()) / 60000));
      throw new Error(`PIN_LOCKED: Too many incorrect attempts. Try again in ${minsLeft} minute(s).`);
    }
  }

  let matched = false;
  if (stored) {
    const attempt = await hashSixDigitPin(clean, stored.pinSalt);
    matched = timingSafeEqualStr(attempt.hash, stored.pinHash);
  }
  if (!matched && envPin) {
    matched = timingSafeEqualStr(clean, envPin);
  }

  if (!matched) {
    if (stored) {
      const nextAttempts = stored.failedAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
      const nextLockedUntil = shouldLock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
      await saveStoredPin({
        userId,
        pinHash: stored.pinHash,
        pinSalt: stored.pinSalt,
        failedAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil: nextLockedUntil,
      });
      if (shouldLock) {
        throw new Error(`PIN_LOCKED: Too many incorrect attempts. Locked for ${LOCK_MINUTES} minutes.`);
      }
      const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
      throw new Error(`Incorrect 6-digit PIN (${remaining} attempt${remaining === 1 ? "" : "s"} remaining).`);
    }
    throw new Error("Incorrect 6-digit PIN.");
  }

  if (stored && (stored.failedAttempts > 0 || stored.lockedUntil)) {
    await saveStoredPin({
      userId,
      pinHash: stored.pinHash,
      pinSalt: stored.pinSalt,
      failedAttempts: 0,
      lockedUntil: null,
    });
  }

  return issueAdminPinToken(userId);
}

export async function rotateAdminPin(userId: string, currentPin: string, nextPin: string) {
  await verifyAndUnlockAdminPin(userId, currentPin);
  const { hash, salt } = await hashSixDigitPin(nextPin);
  await saveStoredPin({
    userId,
    pinHash: hash,
    pinSalt: salt,
    failedAttempts: 0,
    lockedUntil: null,
  });
  return issueAdminPinToken(userId);
}
