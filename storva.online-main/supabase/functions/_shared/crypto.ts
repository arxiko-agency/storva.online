// Shared AES-256-GCM secret encryption & constant-time HMAC helpers for Supabase Edge Functions.

function getMasterSecretSeed(): string {
  const denoEnv = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno?.env;
  const fromDeno =
    denoEnv?.get?.("PAYMENT_ENCRYPTION_KEY")?.trim() ||
    denoEnv?.get?.("PAYMENT_CREDENTIALS_SECRET")?.trim() ||
    denoEnv?.get?.("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (fromDeno) return fromDeno;

  if (typeof process !== "undefined" && process.env) {
    const fromProc =
      process.env["PAYMENT_ENCRYPTION_KEY"]?.trim() ||
      process.env["PAYMENT_CREDENTIALS_SECRET"]?.trim() ||
      process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
    if (fromProc) return fromProc;
  }

  throw new Error("PAYMENT_ENCRYPTION_KEY Edge Function secret is not configured.");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveAes256GcmKey(seedOverride?: string): Promise<CryptoKey> {
  const seed = seedOverride ?? getMasterSecretSeed();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plaintext: string, seedOverride?: string): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAes256GcmKey(seedOverride);
  const encoded = new TextEncoder().encode(clean);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(ct))}`;
}

export async function decryptSecret(payload: string, seedOverride?: string): Promise<string> {
  const raw = payload.trim();
  if (!raw) return "";
  const parts = raw.split(".");
  // Support both v1.<iv>.<ct> and legacy <iv>.<ct> formats
  const ivB64 = parts.length === 3 && parts[0] === "v1" ? parts[1] : parts[0];
  const ctB64 = parts.length === 3 && parts[0] === "v1" ? parts[2] : parts[1];
  if (!ivB64 || !ctB64) return "";
  try {
    const key = await deriveAes256GcmKey(seedOverride);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(ivB64) as BufferSource },
      key,
      fromBase64(ctB64) as BufferSource,
    );
    return new TextDecoder().decode(pt);
  } catch {
    return "";
  }
}

export function maskSecret(value: string): string {
  const s = value.trim();
  if (!s) return "";
  if (s.length <= 4) return "••••";
  if (s.startsWith("rzp_test_") || s.startsWith("rzp_live_")) {
    return `${s.slice(0, 9)}••••${s.slice(-4)}`;
  }
  if (s.length <= 10) return `••••${s.slice(-4)}`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) diff |= aBytes[i]! ^ bBytes[i]!;
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(new Uint8Array(sig));
}

export async function hmacSha256Base64(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toBase64(new Uint8Array(sig));
}

export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return toHex(new Uint8Array(digest));
}
