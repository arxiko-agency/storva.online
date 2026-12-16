import { hmacSha256Hex, timingSafeEqualStr } from "./razorpay.server";
import { notifyOwnerEvent } from "./notifications.server";

const REAUTH_TTL_MS = 15 * 60 * 1000;
const REAUTH_ERROR_PREFIX = "REAUTH_REQUIRED:";

function reauthSecret(): string {
  const s =
    process.env["PAYMENT_CREDENTIALS_SECRET"]?.trim() ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (s) return s;
  if (process.env["NODE_ENV"] === "production") {
    throw new Error("PAYMENT_CREDENTIALS_SECRET must be set in production.");
  }
  return "storva-dev-reauth-secret-do-not-use-in-prod";
}

/** Issues a short-lived HMAC-SHA256 re-authentication token bound to this user ID. */
export async function createReauthToken(userId: string): Promise<{ token: string; expiresAt: string }> {
  const exp = Date.now() + REAUTH_TTL_MS;
  const nonce = crypto.randomUUID();
  const payload = `${userId}.${exp}.${nonce}`;
  const sig = await hmacSha256Hex(reauthSecret(), payload);
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

/** Verifies a re-auth token matches the caller's userId and is still within its 15-minute window. */
export async function verifyReauthToken(userId: string, token: string | null | undefined): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 4) return false;
  const [tokUserId, expRaw, nonce, sig] = parts;
  if (!tokUserId || !expRaw || !nonce || !sig) return false;
  if (tokUserId !== userId) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = await hmacSha256Hex(reauthSecret(), `${tokUserId}.${expRaw}.${nonce}`);
  return timingSafeEqualStr(sig, expected);
}

/** Enforces that a valid re-auth token was supplied for sensitive payout/gateway/UPI mutations. */
export async function assertReauthOrThrow(
  userId: string,
  token: string | null | undefined,
  actionLabel: string,
): Promise<void> {
  const valid = await verifyReauthToken(userId, token);
  if (!valid) {
    throw new Error(
      `${REAUTH_ERROR_PREFIX} Confirm your identity before ${actionLabel}.`,
    );
  }
}

/** Verifies an account password directly against Supabase Auth without changing server sessions. */
export async function verifyPasswordWithSupabase(email: string, password: string): Promise<boolean> {
  const url = process.env["VITE_SUPABASE_URL"]?.trim() || process.env["SUPABASE_URL"]?.trim();
  const anonKey =
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
    process.env["VITE_SUPABASE_ANON_KEY"]?.trim() ||
    process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim() ||
    process.env["SUPABASE_ANON_KEY"]?.trim();
  if (!url || !anonKey) {
    throw new Error("Supabase URL or publishable key is missing.");
  }

  const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  return res.ok;
}

/** Sends a security alert email + in-app notification when gateway keys, UPI ID, or bank details change. */
export async function sendSecurityChangeEmail(params: {
  ownerId: string;
  changeSummary: string;
  link?: string;
}) {
  await notifyOwnerEvent({
    ownerId: params.ownerId,
    kind: "payment_update",
    title: `Security alert: ${params.changeSummary}`,
    body: `${params.changeSummary} was updated on your STORVA account at ${new Date().toISOString()}.\n\nIf you did not make this change, sign in immediately, rotate your gateway keys, and inspect your payout details.`,
    emailSubject: `[STORVA Security Alert] ${params.changeSummary}`,
    link: params.link ?? "/payments",
    sendEmail: true,
  });
}
