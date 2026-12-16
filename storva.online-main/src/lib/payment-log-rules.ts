import { redactPII } from "./redact";

const SECRET_KEY_RE =
  /secret|token|password|authorization|auth_header|signature|checksum|cvv|cvc|card_number|cardnumber|pan|upi_pin|pin|otp|keysecret|clientsecret|credentials/i;

/** Recursively strips secret fields and redacts PII before persisting payment logs. */
export function sanitizePaymentMetadata(input: unknown, depth = 0): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || depth > 4) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (SECRET_KEY_RE.test(k)) continue;
    if (v === null || typeof v === "boolean" || typeof v === "number") {
      out[k] = v;
    } else if (typeof v === "string") {
      out[k] = redactPII(v, 240);
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 10).map((item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? sanitizePaymentMetadata(item, depth + 1)
          : typeof item === "string"
            ? redactPII(item, 120)
            : item,
      );
    } else if (typeof v === "object") {
      out[k] = sanitizePaymentMetadata(v, depth + 1);
    }
  }
  return out;
}
