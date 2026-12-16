import { redactPII } from "./redact";
// Server-only Razorpay helpers. Uses fetch + Web Crypto so it runs on Workers.
const BASE = "https://api.razorpay.com/v1";

export type RazorpayMode = "test" | "live";

/** Mode is decided by the key prefix: rzp_test_ keys never move real money. */
export function razorpayModeFor(keyId: string): RazorpayMode | null {
  if (keyId.startsWith("rzp_test_")) return "test";
  if (keyId.startsWith("rzp_live_")) return "live";
  return null;
}

export function razorpayKeys() {
  const keyId = process.env["RAZORPAY_KEY_ID"]?.trim();
  const keySecret = process.env["RAZORPAY_KEY_SECRET"]?.trim();
  if (!keyId || !keySecret) return null;
  const mode = razorpayModeFor(keyId);
  if (!mode) {
    console.error("RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_");
    return null;
  }
  return { keyId, keySecret, mode };
}

export async function rz<T = any>(
  path: string,
  init: { method?: string; body?: unknown; creds?: { keyId: string; keySecret: string } | undefined } = {},
): Promise<T> {
  const keys = init.creds ?? razorpayKeys();
  if (!keys) throw new Error("PAYMENTS_NOT_CONFIGURED");
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`,
      "Content-Type": "application/json",
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    console.error("Razorpay error", path, res.status, { code: json?.error?.code, reason: json?.error?.reason, field: json?.error?.field, description: redactPII(String(json?.error?.description ?? ""), 200) });
    throw new Error(json?.error?.description ?? `Razorpay request failed (${res.status})`);
  }
  return json as T;
}

export async function hmacSha256Hex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqualStr(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const unixToIso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

export async function verifyRazorpayOrderSignature(orderId: string, paymentId: string, signature: string, secret: string) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = await hmacSha256Hex(secret, `${orderId}|${paymentId}`);
  return timingSafeEqualStr(expected, signature);
}

export type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status: string;
  notes?: Record<string, string>;
};

export type RazorpayPayment = {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string; // created | authorized | captured | refunded | failed
  method?: string;
  vpa?: string;
  captured?: boolean;
  amount_refunded?: number;
  error_description?: string | null;
  error_reason?: string | null;
  notes?: Record<string, string>;
  created_at?: number;
};

export type RazorpayRefund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string; // pending | processed | failed
  notes?: Record<string, string>;
};

export async function createRazorpayOrder(opts: { amountPaise: number; receipt: string; notes?: Record<string, string> }) {
  return rz<RazorpayOrder>("/orders", {
    method: "POST",
    body: {
      amount: opts.amountPaise,
      currency: "INR",
      receipt: opts.receipt,
      payment_capture: 1,
      notes: opts.notes ?? {},
    },
  });
}

export async function fetchRazorpayPayment(
  paymentId: string,
  creds?: { keyId: string; keySecret: string },
) {
  return rz<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`, { creds });
}

export async function captureRazorpayPayment(
  paymentId: string,
  amountPaise: number,
  currency = "INR",
  creds?: { keyId: string; keySecret: string },
) {
  return rz<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: "POST",
    body: { amount: amountPaise, currency },
    creds,
  });
}

export async function fetchRazorpayOrderPayments(
  razorpayOrderId: string,
  creds?: { keyId: string; keySecret: string },
) {
  const res = await rz<{ items?: RazorpayPayment[] }>(`/orders/${encodeURIComponent(razorpayOrderId)}/payments`, { creds });
  return res.items ?? [];
}

export async function createRazorpayRefund(opts: {
  paymentId: string;
  amountPaise: number;
  notes?: Record<string, string>;
  creds?: { keyId: string; keySecret: string } | undefined;
}) {
  return rz<RazorpayRefund>(`/payments/${encodeURIComponent(opts.paymentId)}/refund`, {
    method: "POST",
    body: {
      amount: opts.amountPaise,
      speed: "normal",
      notes: opts.notes ?? {},
    },
    creds: opts.creds,
  });
}

export async function fetchRazorpayPaymentRefunds(
  paymentId: string,
  creds?: { keyId: string; keySecret: string },
) {
  const res = await rz<{ items?: RazorpayRefund[] }>(`/payments/${encodeURIComponent(paymentId)}/refunds`, { creds });
  return res.items ?? [];
}

export async function fetchRazorpayRefund(
  refundId: string,
  creds?: { keyId: string; keySecret: string },
) {
  return rz<RazorpayRefund>(`/refunds/${encodeURIComponent(refundId)}`, { creds });
}
