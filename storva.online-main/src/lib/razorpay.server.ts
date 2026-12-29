// Server-only Razorpay helpers. Uses fetch + Web Crypto so it runs on Workers.
const BASE = "https://api.razorpay.com/v1";

export function razorpayKeys() {
  const keyId = process.env["RAZORPAY_KEY_ID"];
  const keySecret = process.env["RAZORPAY_KEY_SECRET"];
  return keyId && keySecret ? { keyId, keySecret } : null;
}

export async function rz<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const keys = razorpayKeys();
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
    console.error("Razorpay error", path, res.status, json);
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

export async function fetchRazorpayPayment(paymentId: string) {
  return rz<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`);
}

export async function captureRazorpayPayment(paymentId: string, amountPaise: number) {
  return rz<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: "POST",
    body: { amount: amountPaise, currency: "INR" },
  });
}

export async function fetchRazorpayOrderPayments(razorpayOrderId: string) {
  const res = await rz<{ items?: RazorpayPayment[] }>(`/orders/${encodeURIComponent(razorpayOrderId)}/payments`);
  return res.items ?? [];
}

export async function createRazorpayRefund(opts: { paymentId: string; amountPaise: number; notes?: Record<string, string> }) {
  return rz<RazorpayRefund>(`/payments/${encodeURIComponent(opts.paymentId)}/refund`, {
    method: "POST",
    body: {
      amount: opts.amountPaise,
      speed: "normal",
      notes: opts.notes ?? {},
    },
  });
}

export async function fetchRazorpayPaymentRefunds(paymentId: string) {
  const res = await rz<{ items?: RazorpayRefund[] }>(`/payments/${encodeURIComponent(paymentId)}/refunds`);
  return res.items ?? [];
}
