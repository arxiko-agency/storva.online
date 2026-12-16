import { hmacSha256Hex, razorpayModeFor, timingSafeEqualStr } from "./razorpay.server";
import type { GatewayMode, PaymentProviderId } from "./payment-providers";

const PAYTM_IV = "@@@@&&&&####$$$$";
const CASHFREE_API_VERSION = "2025-01-01";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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

export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return toHex(new Uint8Array(digest));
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

function resolveEncryptionSeed(): string {
  return (
    process.env["PAYMENT_CREDENTIALS_SECRET"]?.trim() ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() ||
    "storva-local-dev-only-key"
  );
}

async function deriveAesGcmKey(): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(resolveEncryptionSeed()),
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptGatewayCredentials(
  creds: Record<string, string>,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey();
  const plaintext = new TextEncoder().encode(JSON.stringify(creds));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return `${toBase64(iv)}.${toBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptGatewayCredentials(
  payload: string,
): Promise<Record<string, string>> {
  if (!payload || !payload.includes(".")) return {};
  const [ivB64, ctB64] = payload.split(".");
  if (!ivB64 || !ctB64) return {};
  try {
    const key = await deriveAesGcmKey();
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(ivB64) as BufferSource },
      key,
      fromBase64(ctB64) as BufferSource,
    );
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

export function maskCredentialValue(val: string): string {
  const s = val.trim();
  if (!s) return "";
  if (s.length <= 4) return "••••";
  if (s.startsWith("rzp_test_") || s.startsWith("rzp_live_")) {
    return `${s.slice(0, 9)}••••${s.slice(-4)}`;
  }
  if (s.length <= 10) return `•••${s.slice(-4)}`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function buildCredentialsHint(
  provider: PaymentProviderId,
  creds: Record<string, string>,
): Record<string, string | boolean> {
  if (provider === "razorpay") {
    return {
      keyId: maskCredentialValue(creds["keyId"] ?? ""),
      hasKeySecret: Boolean(creds["keySecret"]?.trim()),
      hasWebhookSecret: Boolean(creds["webhookSecret"]?.trim()),
    };
  }
  if (provider === "cashfree") {
    return {
      clientId: maskCredentialValue(creds["clientId"] ?? ""),
      hasClientSecret: Boolean(creds["clientSecret"]?.trim()),
    };
  }
  if (provider === "phonepe") {
    return {
      clientId: maskCredentialValue(creds["clientId"] ?? ""),
      clientVersion: (creds["clientVersion"] ?? "1").trim() || "1",
      hasClientSecret: Boolean(creds["clientSecret"]?.trim()),
      webhookUsername: creds["webhookUsername"]?.trim() ?? "",
      hasWebhookPassword: Boolean(creds["webhookPassword"]?.trim()),
    };
  }
  if (provider === "paytm") {
    return {
      mid: maskCredentialValue(creds["mid"] ?? ""),
      website: creds["website"]?.trim() ?? "",
      hasMerchantKey: Boolean(creds["merchantKey"]?.trim()),
    };
  }
  return {
    clientId: maskCredentialValue(creds["clientId"] ?? ""),
    hasClientSecret: Boolean(creds["clientSecret"]?.trim()),
    webhookId: creds["webhookId"]?.trim() ?? "",
  };
}

function randomSalt(length = 4): string {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) out += chars[bytes[i]! % chars.length];
  return out;
}

/**
 * Official Paytm AES-CBC + SHA-256 Checksum implementation using Web Crypto
 * (matches github.com/paytm/Paytm_Node_Checksum: sha256(params + "|" + salt) + salt encrypted with AES-128/256-CBC, IV "@@@@&&&&####$$$$").
 */
export async function generatePaytmChecksum(
  paramsStr: string,
  merchantKey: string,
): Promise<string> {
  const keyBytes = new TextEncoder().encode(merchantKey);
  if (keyBytes.length !== 16 && keyBytes.length !== 32) {
    throw new Error("Paytm Merchant Key must be 16 or 32 characters long.");
  }
  const salt = randomSalt(4);
  const hashHex = await sha256Hex(`${paramsStr}|${salt}`);
  const aesKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-CBC" },
    false,
    ["encrypt"],
  );
  const iv = new TextEncoder().encode(PAYTM_IV);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv },
    aesKey,
    new TextEncoder().encode(`${hashHex}${salt}`),
  );
  return toBase64(new Uint8Array(encrypted));
}

export async function verifyPaytmChecksum(
  paramsStr: string,
  merchantKey: string,
  checksum: string,
): Promise<boolean> {
  try {
    const keyBytes = new TextEncoder().encode(merchantKey);
    if (keyBytes.length !== 16 && keyBytes.length !== 32) return false;
    const aesKey = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-CBC" },
      false,
      ["decrypt"],
    );
    const iv = new TextEncoder().encode(PAYTM_IV);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv },
      aesKey,
      fromBase64(checksum) as BufferSource,
    );
    const decoded = new TextDecoder().decode(decrypted);
    if (decoded.length < 68) return false;
    const salt = decoded.slice(-4);
    const expectedHash = await sha256Hex(`${paramsStr}|${salt}`);
    return timingSafeEqualStr(decoded, `${expectedHash}${salt}`);
  } catch {
    return false;
  }
}

export type ConnectionTestResult = {
  ok: boolean;
  message: string;
};

export async function verifyProviderConnection(
  provider: PaymentProviderId,
  mode: GatewayMode,
  creds: Record<string, string>,
): Promise<ConnectionTestResult> {
  if (provider === "razorpay") {
    const keyId = (creds["keyId"] ?? "").trim();
    const keySecret = (creds["keySecret"] ?? "").trim();
    if (!keyId || !keySecret) {
      return { ok: false, message: "Enter both Razorpay Key ID and Key Secret." };
    }
    const detectedMode = razorpayModeFor(keyId);
    if (!detectedMode) {
      return {
        ok: false,
        message: "Key ID must start with rzp_test_ (Test) or rzp_live_ (Live).",
      };
    }
    if (detectedMode !== mode) {
      return {
        ok: false,
        message: `Key ID is for ${detectedMode} mode, but ${mode} mode is selected.`,
      };
    }
    const res = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      method: "GET",
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
      },
    });
    if (res.ok) {
      return { ok: true, message: `Razorpay (${mode}) connection verified.` };
    }
    const errJson = (await res.json().catch(() => ({}))) as {
      error?: { description?: string };
    };
    return {
      ok: false,
      message: errJson?.error?.description || `Razorpay authentication failed (HTTP ${res.status}).`,
    };
  }

  if (provider === "cashfree") {
    const clientId = (creds["clientId"] ?? "").trim();
    const clientSecret = (creds["clientSecret"] ?? "").trim();
    if (!clientId || !clientSecret) {
      return { ok: false, message: "Enter both Cashfree Client ID and Client Secret." };
    }
    const base =
      mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
    const res = await fetch(`${base}/orders/__storva_conn_check__`, {
      method: "GET",
      headers: {
        "x-api-version": CASHFREE_API_VERSION,
        "x-client-id": clientId,
        "x-client-secret": clientSecret,
      },
    });
    if (res.status === 200 || res.status === 404) {
      return { ok: true, message: `Cashfree (${mode}) connection verified.` };
    }
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    return {
      ok: false,
      message: errJson?.message || `Cashfree authentication failed (HTTP ${res.status}).`,
    };
  }

  if (provider === "phonepe") {
    const clientId = (creds["clientId"] ?? "").trim();
    const clientSecret = (creds["clientSecret"] ?? "").trim();
    const clientVersion = (creds["clientVersion"] ?? "1").trim() || "1";
    if (!clientId || !clientSecret) {
      return { ok: false, message: "Enter PhonePe Client ID and Client Secret." };
    }
    if (!/^\d+$/.test(clientVersion)) {
      return { ok: false, message: "PhonePe Client Version must be a whole number (e.g. 1)." };
    }
    const tokenUrl =
      mode === "test"
        ? "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token"
        : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      client_version: clientVersion,
      grant_type: "client_credentials",
    });
    const res = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      message?: string;
      error_description?: string;
    };
    if (res.ok && json.access_token) {
      return { ok: true, message: `PhonePe v2 (${mode}) OAuth connection verified.` };
    }
    return {
      ok: false,
      message:
        json.message ||
        json.error_description ||
        `PhonePe OAuth verification failed (HTTP ${res.status}).`,
    };
  }

  if (provider === "paytm") {
    const mid = (creds["mid"] ?? "").trim();
    const merchantKey = (creds["merchantKey"] ?? "").trim();
    if (!mid || !merchantKey) {
      return { ok: false, message: "Enter Paytm Merchant ID (MID) and Merchant Key." };
    }
    let checksum: string;
    const bodyObj = { mid, orderId: "STORVA_CONN_TEST" };
    const bodyStr = JSON.stringify(bodyObj);
    try {
      checksum = await generatePaytmChecksum(bodyStr, merchantKey);
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : "Invalid Paytm Merchant Key.",
      };
    }
    const url =
      mode === "test"
        ? "https://securestage.paytmpayments.com/v3/order/status"
        : "https://securegw.paytmpayments.com/v3/order/status";
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ head: { signature: checksum }, body: bodyObj }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      body?: { resultInfo?: { resultCode?: string; resultMsg?: string } };
    };
    const info = json?.body?.resultInfo;
    const code = String(info?.resultCode ?? "");
    const msg = String(info?.resultMsg ?? "");
    if (!res.ok) {
      return { ok: false, message: msg || `Paytm request failed (HTTP ${res.status}).` };
    }
    // 330/335/2005 with invalid mid/checksum indicate credential rejection; 334/401/227 mean MID & checksum verified cleanly.
    if (
      code === "330" ||
      code === "335" ||
      /invalid mid|invalid checksum|checksum provided is invalid|unauthorized/i.test(msg)
    ) {
      return { ok: false, message: msg || `Paytm credential verification failed (${code}).` };
    }
    if (code === "334" || code === "401" || code === "01" || /order id|doesn't exist/i.test(msg)) {
      return { ok: true, message: `Paytm (${mode}) MID and Merchant Key verified.` };
    }
    return {
      ok: false,
      message: msg || `Unexpected Paytm response (${code || res.status}).`,
    };
  }

  // PayPal REST API v2 OAuth2 check
  const clientId = (creds["clientId"] ?? "").trim();
  const clientSecret = (creds["clientSecret"] ?? "").trim();
  if (!clientId || !clientSecret) {
    return { ok: false, message: "Enter both PayPal Client ID and Client Secret." };
  }
  const oauthUrl =
    mode === "test"
      ? "https://api-m.sandbox.paypal.com/v1/oauth2/token"
      : "https://api-m.paypal.com/v1/oauth2/token";
  const res = await fetch(oauthUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (res.ok && json.access_token) {
    return { ok: true, message: `PayPal (${mode}) REST OAuth connection verified.` };
  }
  return {
    ok: false,
    message:
      json.error_description || `PayPal authentication failed (HTTP ${res.status}).`,
  };
}

/** Provider webhook signature checks matching official documentation. */
export async function verifyCashfreeWebhookSignature(input: {
  timestamp: string;
  signature: string;
  rawBody: string;
  clientSecret: string;
}): Promise<boolean> {
  if (!input.timestamp || !input.signature || !input.clientSecret) return false;
  const expected = await hmacSha256Base64(input.clientSecret, `${input.timestamp}${input.rawBody}`);
  return timingSafeEqualStr(expected, input.signature);
}

export async function verifyPhonePeWebhookAuth(input: {
  authorizationHeader: string;
  username: string;
  password: string;
}): Promise<boolean> {
  if (!input.authorizationHeader || !input.username || !input.password) return false;
  const expected = await sha256Hex(`${input.username}:${input.password}`);
  const cleanHeader = input.authorizationHeader.replace(/^SHA256\s+/i, "").trim().toLowerCase();
  return timingSafeEqualStr(expected, cleanHeader);
}

export async function verifyRazorpayWebhook(input: {
  signature: string;
  rawBody: string;
  webhookSecret: string;
}): Promise<boolean> {
  if (!input.signature || !input.webhookSecret) return false;
  const expected = await hmacSha256Hex(input.webhookSecret, input.rawBody);
  return timingSafeEqualStr(expected, input.signature);
}

export async function verifyPayPalWebhookPostback(input: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  webhookId: string;
  headers: Headers;
  rawEvent: unknown;
}): Promise<boolean> {
  if (!input.clientId || !input.clientSecret || !input.webhookId) return false;
  const base =
    input.mode === "test"
      ? "https://api-m.sandbox.paypal.com"
      : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${input.clientId}:${input.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return false;

  const verifyRes = await fetch(`${base}/v1/notifications/verify-webhook-signature`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      auth_algo: input.headers.get("paypal-auth-algo") ?? "",
      cert_url: input.headers.get("paypal-cert-url") ?? "",
      transmission_id: input.headers.get("paypal-transmission-id") ?? "",
      transmission_sig: input.headers.get("paypal-transmission-sig") ?? "",
      transmission_time: input.headers.get("paypal-transmission-time") ?? "",
      webhook_id: input.webhookId,
      webhook_event: input.rawEvent,
    }),
  });
  const verifyJson = (await verifyRes.json().catch(() => ({}))) as {
    verification_status?: string;
  };
  return verifyRes.ok && verifyJson.verification_status === "SUCCESS";
}

export type ActiveMerchantGateway = {
  provider: PaymentProviderId;
  mode: GatewayMode;
  credentials: Record<string, string>;
  enabledMethods: string[];
};

export async function getMerchantActiveGateways(
  ownerId: string,
): Promise<ActiveMerchantGateway[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabaseAdmin as any)
    .from("merchant_payment_providers")
    .select("provider, mode, credentials_encrypted, enabled_methods, is_enabled, test_status")
    .eq("owner_id", ownerId)
    .eq("is_enabled", true)
    .eq("test_status", "passed");

  if (error || !Array.isArray(data)) return [];
  const out: ActiveMerchantGateway[] = [];
  for (const row of data as Record<string, unknown>[]) {
    const creds = await decryptGatewayCredentials(String(row["credentials_encrypted"] ?? ""));
    out.push({
      provider: row["provider"] as PaymentProviderId,
      mode: row["mode"] === "live" ? "live" : "test",
      credentials: creds,
      enabledMethods: Array.isArray(row["enabled_methods"])
        ? (row["enabled_methods"] as string[])
        : [],
    });
  }
  return out;
}

export async function createRazorpayOrderWithCredentials(opts: {
  keyId: string;
  keySecret: string;
  amountPaise: number;
  currency?: string;
  receipt: string;
  captureAutomatic?: boolean;
  notes?: Record<string, string>;
}): Promise<{ id: string }> {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.keyId}:${opts.keySecret}`)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: opts.amountPaise,
      currency: opts.currency ?? "INR",
      receipt: opts.receipt,
      payment_capture: opts.captureAutomatic === false ? 0 : 1,
      notes: opts.notes ?? {},
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { description?: string };
  };
  if (!res.ok || !json.id) {
    throw new Error(json?.error?.description ?? "Could not start Razorpay checkout.");
  }
  return { id: json.id };
}

export async function createPhonePeCheckoutSession(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  clientVersion: string;
  merchantOrderId: string;
  amountPaise: number;
  redirectUrl: string;
}): Promise<{ redirectUrl: string }> {
  const tokenUrl =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token"
      : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      client_version: opts.clientVersion || "1",
      grant_type: "client_credentials",
    }).toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error("Could not authenticate with PhonePe Payment Gateway.");
  }

  const payUrl =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/pay"
      : "https://api.phonepe.com/apis/pg/checkout/v2/pay";
  const payRes = await fetch(payUrl, {
    method: "POST",
    headers: {
      Authorization: `O-Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      merchantOrderId: opts.merchantOrderId,
      amount: opts.amountPaise,
      expireAfter: 1800,
      paymentFlow: {
        type: "PG_CHECKOUT",
        merchantUrls: { redirectUrl: opts.redirectUrl },
      },
    }),
  });
  const payJson = (await payRes.json().catch(() => ({}))) as {
    redirectUrl?: string;
    message?: string;
  };
  if (!payRes.ok || !payJson.redirectUrl) {
    throw new Error(payJson.message ?? "Could not start PhonePe hosted checkout.");
  }
  return { redirectUrl: payJson.redirectUrl };
}

export async function checkPhonePeOrderStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  clientVersion: string;
  merchantOrderId: string;
}): Promise<{ state: "COMPLETED" | "FAILED" | "PENDING"; transactionId?: string; amountPaise?: number }> {
  const tokenUrl =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token"
      : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      client_version: opts.clientVersion || "1",
      grant_type: "client_credentials",
    }).toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { state: "PENDING" };

  const statusUrl =
    opts.mode === "test"
      ? `https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/order/${encodeURIComponent(opts.merchantOrderId)}/status`
      : `https://api.phonepe.com/apis/pg/checkout/v2/order/${encodeURIComponent(opts.merchantOrderId)}/status`;
  const res = await fetch(statusUrl, {
    method: "GET",
    headers: { Authorization: `O-Bearer ${tokenJson.access_token}` },
  });
  const json = (await res.json().catch(() => ({}))) as {
    state?: string;
    amount?: number;
    paymentDetails?: { transactionId?: string; amount?: number }[];
  };
  if (!res.ok) return { state: "PENDING" };
  const s = String(json.state ?? "").toUpperCase();
  if (s === "COMPLETED") {
    const txId = json.paymentDetails?.[0]?.transactionId;
    const amt = typeof json.amount === "number" ? json.amount : json.paymentDetails?.[0]?.amount;
    return {
      state: "COMPLETED",
      ...(txId ? { transactionId: txId } : {}),
      ...(typeof amt === "number" ? { amountPaise: amt } : {}),
    };
  }
  if (s === "FAILED") return { state: "FAILED" };
  return { state: "PENDING" };
}

export async function createCashfreeOrderWithCredentials(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  orderId: string;
  amount: number;
  currency?: string;
  customer: { id: string; name: string; phone: string; email?: string };
  returnUrl: string;
}): Promise<{ cfOrderId: string; paymentSessionId: string }> {
  const base =
    opts.mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const res = await fetch(`${base}/orders`, {
    method: "POST",
    headers: {
      "x-api-version": CASHFREE_API_VERSION,
      "x-client-id": opts.clientId,
      "x-client-secret": opts.clientSecret,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      order_id: opts.orderId,
      order_amount: opts.amount,
      order_currency: opts.currency ?? "INR",
      customer_details: {
        customer_id: opts.customer.id,
        customer_name: opts.customer.name,
        customer_phone: opts.customer.phone,
        ...(opts.customer.email ? { customer_email: opts.customer.email } : {}),
      },
      order_meta: { return_url: opts.returnUrl },
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    cf_order_id?: string;
    payment_session_id?: string;
    message?: string;
  };
  if (!res.ok || !json.payment_session_id) {
    throw new Error(json.message ?? "Could not start Cashfree checkout.");
  }
  return {
    cfOrderId: String(json.cf_order_id ?? opts.orderId),
    paymentSessionId: json.payment_session_id,
  };
}

export async function createPayPalCheckoutOrder(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  referenceId: string;
  amount: number;
  currency: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ paypalOrderId: string; approveUrl: string }> {
  const base =
    opts.mode === "test" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.clientId}:${opts.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error("Could not authenticate with PayPal.");
  }

  const orderRes = await fetch(`${base}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: opts.referenceId,
          amount: { currency_code: opts.currency, value: opts.amount.toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            return_url: opts.returnUrl,
            cancel_url: opts.cancelUrl,
          },
        },
      },
    }),
  });
  const orderJson = (await orderRes.json().catch(() => ({}))) as {
    id?: string;
    links?: { rel?: string; href?: string }[];
    message?: string;
  };
  const approveUrl =
    orderJson.links?.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href ?? "";
  if (!orderRes.ok || !orderJson.id || !approveUrl) {
    throw new Error(orderJson.message ?? "Could not start PayPal hosted checkout.");
  }
  return { paypalOrderId: orderJson.id, approveUrl };
}

export async function verifyCashfreeOrderStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  orderId: string;
}): Promise<{ status: "PAID" | "PENDING" | "FAILED"; cfPaymentId?: string; amount?: number; currency?: string }> {
  const base =
    opts.mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const headers = {
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": opts.clientId,
    "x-client-secret": opts.clientSecret,
  };
  const res = await fetch(`${base}/orders/${encodeURIComponent(opts.orderId)}`, { headers });
  const json = (await res.json().catch(() => ({}))) as {
    order_status?: string;
    order_amount?: number;
    order_currency?: string;
  };
  if (!res.ok) return { status: "PENDING" };
  const s = String(json.order_status ?? "").toUpperCase();
  if (s === "PAID") {
    const payRes = await fetch(`${base}/orders/${encodeURIComponent(opts.orderId)}/payments`, { headers });
    const pays = (await payRes.json().catch(() => [])) as Array<{ cf_payment_id?: string | number; payment_status?: string }>;
    const success = Array.isArray(pays) ? pays.find((p) => p.payment_status === "SUCCESS") : undefined;
    return {
      status: "PAID",
      ...(success?.cf_payment_id ? { cfPaymentId: String(success.cf_payment_id) } : {}),
      ...(typeof json.order_amount === "number" ? { amount: json.order_amount } : {}),
      ...(typeof json.order_currency === "string" ? { currency: json.order_currency.toUpperCase() } : {}),
    };
  }
  if (s === "EXPIRED" || s === "TERMINATED" || s === "CANCELLED") {
    return { status: "FAILED" };
  }
  return { status: "PENDING" };
}

export async function capturePayPalOrder(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  paypalOrderId: string;
}): Promise<{ status: "COMPLETED" | "PENDING" | "FAILED"; captureId?: string; amount?: number; currency?: string }> {
  const base =
    opts.mode === "test" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.clientId}:${opts.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { status: "PENDING" };

  type PayPalCaptureUnit = {
    payments?: {
      captures?: Array<{
        id?: string;
        status?: string;
        amount?: { value?: string; currency_code?: string };
      }>;
    };
  };

  const capRes = await fetch(
    `${base}/v2/checkout/orders/${encodeURIComponent(opts.paypalOrderId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: "{}",
    },
  );
  const capJson = (await capRes.json().catch(() => ({}))) as {
    status?: string;
    name?: string;
    purchase_units?: PayPalCaptureUnit[];
  };
  const capture = capJson.purchase_units?.[0]?.payments?.captures?.[0];
  if (capRes.ok && (capJson.status === "COMPLETED" || capture?.status === "COMPLETED")) {
    const val = capture?.amount?.value ? Number(capture.amount.value) : undefined;
    const cur = capture?.amount?.currency_code?.toUpperCase();
    return {
      status: "COMPLETED",
      captureId: capture?.id ?? opts.paypalOrderId,
      ...(typeof val === "number" && !Number.isNaN(val) ? { amount: val } : {}),
      ...(cur ? { currency: cur } : {}),
    };
  }
  // If already captured earlier, inspect GET order instead of failing
  const checkRes = await fetch(
    `${base}/v2/checkout/orders/${encodeURIComponent(opts.paypalOrderId)}`,
    { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
  );
  const checkJson = (await checkRes.json().catch(() => ({}))) as {
    status?: string;
    purchase_units?: PayPalCaptureUnit[];
  };
  if (checkRes.ok && checkJson.status === "COMPLETED") {
    const cap = checkJson.purchase_units?.[0]?.payments?.captures?.[0];
    const capId = cap?.id ?? opts.paypalOrderId;
    const val = cap?.amount?.value ? Number(cap.amount.value) : undefined;
    const cur = cap?.amount?.currency_code?.toUpperCase();
    return {
      status: "COMPLETED",
      captureId: capId,
      ...(typeof val === "number" && !Number.isNaN(val) ? { amount: val } : {}),
      ...(cur ? { currency: cur } : {}),
    };
  }
  if (checkJson.status === "VOIDED") return { status: "FAILED" };
  return { status: "PENDING" };
}

export async function fetchPayPalOrderStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  paypalOrderId: string;
}): Promise<{ status: "COMPLETED" | "PENDING" | "FAILED"; captureId?: string; amount?: number; currency?: string }> {
  const base =
    opts.mode === "test" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.clientId}:${opts.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { status: "PENDING" };

  const checkRes = await fetch(
    `${base}/v2/checkout/orders/${encodeURIComponent(opts.paypalOrderId)}`,
    { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
  );
  if (!checkRes.ok) return { status: "PENDING" };
  const checkJson = (await checkRes.json().catch(() => ({}))) as {
    status?: string;
    purchase_units?: Array<{
      payments?: {
        captures?: Array<{
          id?: string;
          status?: string;
          amount?: { value?: string; currency_code?: string };
        }>;
      };
    }>;
  };
  if (checkJson.status === "COMPLETED") {
    const cap = checkJson.purchase_units?.[0]?.payments?.captures?.[0];
    const capId = cap?.id ?? opts.paypalOrderId;
    const val = cap?.amount?.value ? Number(cap.amount.value) : undefined;
    const cur = cap?.amount?.currency_code?.toUpperCase();
    return {
      status: "COMPLETED",
      captureId: capId,
      ...(typeof val === "number" && !Number.isNaN(val) ? { amount: val } : {}),
      ...(cur ? { currency: cur } : {}),
    };
  }
  if (checkJson.status === "APPROVED") {
    return capturePayPalOrder(opts);
  }
  if (checkJson.status === "VOIDED") return { status: "FAILED" };
  return { status: "PENDING" };
}

export async function createPaytmTxnToken(opts: {
  mode: GatewayMode;
  mid: string;
  merchantKey: string;
  websiteName?: string;
  orderId: string;
  amount: number;
  currency?: string;
  custId: string;
  callbackUrl: string;
}): Promise<{ txnToken: string; host: string }> {
  const host =
    opts.mode === "test"
      ? "https://securestage.paytmpayments.com"
      : "https://securegw.paytmpayments.com";
  const bodyObj = {
    requestType: "Payment",
    mid: opts.mid,
    websiteName: opts.websiteName?.trim() || (opts.mode === "test" ? "WEBSTAGING" : "DEFAULT"),
    orderId: opts.orderId,
    callbackUrl: opts.callbackUrl,
    txnAmount: { value: opts.amount.toFixed(2), currency: opts.currency ?? "INR" },
    userInfo: { custId: opts.custId },
  };
  const checksum = await generatePaytmChecksum(JSON.stringify(bodyObj), opts.merchantKey);
  const res = await fetch(
    `${host}/theia/api/v1/initiateTransaction?mid=${encodeURIComponent(opts.mid)}&orderId=${encodeURIComponent(opts.orderId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ head: { signature: checksum }, body: bodyObj }),
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    body?: { txnToken?: string; resultInfo?: { resultMsg?: string } };
  };
  const txnToken = json.body?.txnToken ?? "";
  if (!res.ok || !txnToken) {
    throw new Error(json.body?.resultInfo?.resultMsg ?? "Could not start Paytm checkout.");
  }
  return { txnToken, host };
}

export async function getMerchantProviderConfig(
  ownerId: string,
  provider: PaymentProviderId,
): Promise<ActiveMerchantGateway | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabaseAdmin as any)
    .from("merchant_payment_providers")
    .select("provider, mode, credentials_encrypted, enabled_methods")
    .eq("owner_id", ownerId)
    .eq("provider", provider)
    .maybeSingle();
  if (error || !data?.credentials_encrypted) return null;
  const creds = await decryptGatewayCredentials(String(data.credentials_encrypted));
  return {
    provider,
    mode: data.mode === "live" ? "live" : "test",
    credentials: creds,
    enabledMethods: Array.isArray(data.enabled_methods) ? (data.enabled_methods as string[]) : [],
  };
}

export async function checkPaytmOrderStatus(opts: {
  mode: GatewayMode;
  mid: string;
  merchantKey: string;
  orderId: string;
}): Promise<{ status: "TXN_SUCCESS" | "TXN_FAILURE" | "PENDING"; txnId?: string; amount?: number; currency?: string }> {
  const host =
    opts.mode === "test"
      ? "https://securestage.paytmpayments.com"
      : "https://securegw.paytmpayments.com";
  const bodyObj = { mid: opts.mid, orderId: opts.orderId };
  const checksum = await generatePaytmChecksum(JSON.stringify(bodyObj), opts.merchantKey);
  const res = await fetch(`${host}/v3/order/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ head: { signature: checksum }, body: bodyObj }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    body?: { resultInfo?: { resultStatus?: string }; txnId?: string; txnAmount?: string };
  };
  const st = String(json.body?.resultInfo?.resultStatus ?? "");
  if (st === "TXN_SUCCESS") {
    const amt = json.body?.txnAmount ? Number(json.body.txnAmount) : undefined;
    return {
      status: "TXN_SUCCESS",
      ...(json.body?.txnId ? { txnId: json.body.txnId } : {}),
      ...(typeof amt === "number" && !Number.isNaN(amt) ? { amount: amt } : {}),
      currency: "INR",
    };
  }
  if (st === "TXN_FAILURE") return { status: "TXN_FAILURE" };
  return { status: "PENDING" };
}

export async function createCashfreeRefund(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  orderId: string;
  refundId: string;
  amount: number;
  note?: string;
}): Promise<{ id: string; status: "pending" | "processed" | "failed" }> {
  const base =
    opts.mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const res = await fetch(`${base}/orders/${encodeURIComponent(opts.orderId)}/refunds`, {
    method: "POST",
    headers: {
      "x-api-version": CASHFREE_API_VERSION,
      "x-client-id": opts.clientId,
      "x-client-secret": opts.clientSecret,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      refund_amount: Number(opts.amount.toFixed(2)),
      refund_id: opts.refundId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40),
      refund_note: (opts.note ?? "Order refund").slice(0, 200),
      refund_speed: "STANDARD",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    cf_refund_id?: string | number;
    refund_id?: string;
    refund_status?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(json.message ?? `Cashfree refund failed (HTTP ${res.status}).`);
  }
  const st = String(json.refund_status ?? "").toUpperCase();
  return {
    id: String(json.refund_id ?? json.cf_refund_id ?? opts.refundId),
    status: st === "SUCCESS" ? "processed" : st === "CANCELLED" || st === "REJECTED" ? "failed" : "pending",
  };
}

export async function fetchCashfreeRefundStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  orderId: string;
  refundId: string;
}): Promise<{ status: "pending" | "processed" | "failed"; reason?: string }> {
  const base =
    opts.mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const res = await fetch(
    `${base}/orders/${encodeURIComponent(opts.orderId)}/refunds/${encodeURIComponent(opts.refundId)}`,
    {
      headers: {
        "x-api-version": CASHFREE_API_VERSION,
        "x-client-id": opts.clientId,
        "x-client-secret": opts.clientSecret,
      },
    },
  );
  if (!res.ok) return { status: "pending" };
  const json = (await res.json().catch(() => ({}))) as {
    refund_status?: string;
    status_description?: string;
  };
  const st = String(json.refund_status ?? "").toUpperCase();
  if (st === "SUCCESS") return { status: "processed" };
  if (st === "CANCELLED" || st === "REJECTED") {
    return { status: "failed", ...(json.status_description ? { reason: json.status_description } : {}) };
  }
  return { status: "pending" };
}

export async function createPhonePeRefund(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  clientVersion: string;
  merchantRefundId: string;
  originalMerchantOrderId: string;
  amountPaise: number;
}): Promise<{ id: string; status: "pending" | "processed" | "failed" }> {
  const tokenUrl =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token"
      : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      client_version: opts.clientVersion || "1",
      grant_type: "client_credentials",
    }).toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error("Could not authenticate with PhonePe for refund.");
  }

  const cleanRefundId = opts.merchantRefundId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 63);
  const url =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/payments/v2/refund"
      : "https://api.phonepe.com/apis/pg/payments/v2/refund";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `O-Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      merchantRefundId: cleanRefundId,
      originalMerchantOrderId: opts.originalMerchantOrderId,
      amount: opts.amountPaise,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    refundId?: string;
    state?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(json.message ?? `PhonePe refund failed (HTTP ${res.status}).`);
  }
  const st = String(json.state ?? "").toUpperCase();
  return {
    id: cleanRefundId,
    status: st === "SUCCESS" || st === "COMPLETED" ? "processed" : st === "FAILED" || st === "FAILURE" ? "failed" : "pending",
  };
}

export async function fetchPhonePeRefundStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  clientVersion: string;
  merchantRefundId: string;
}): Promise<{ status: "pending" | "processed" | "failed" }> {
  const tokenUrl =
    opts.mode === "test"
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token"
      : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      client_version: opts.clientVersion || "1",
      grant_type: "client_credentials",
    }).toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { status: "pending" };

  const url =
    opts.mode === "test"
      ? `https://api-preprod.phonepe.com/apis/pg-sandbox/payments/v2/refund/${encodeURIComponent(opts.merchantRefundId)}/status`
      : `https://api.phonepe.com/apis/pg/payments/v2/refund/${encodeURIComponent(opts.merchantRefundId)}/status`;
  const res = await fetch(url, {
    headers: { Authorization: `O-Bearer ${tokenJson.access_token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) return { status: "pending" };
  const json = (await res.json().catch(() => ({}))) as { state?: string };
  const st = String(json.state ?? "").toUpperCase();
  if (st === "COMPLETED" || st === "SUCCESS") return { status: "processed" };
  if (st === "FAILED" || st === "FAILURE") return { status: "failed" };
  return { status: "pending" };
}

export async function createPayPalRefund(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  captureId: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  note?: string;
}): Promise<{ id: string; status: "pending" | "processed" | "failed" }> {
  const base =
    opts.mode === "test" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.clientId}:${opts.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error("Could not authenticate with PayPal for refund.");
  }

  const res = await fetch(
    `${base}/v2/payments/captures/${encodeURIComponent(opts.captureId)}/refund`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": opts.idempotencyKey,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        amount: { value: opts.amount.toFixed(2), currency_code: opts.currency || "USD" },
        note_to_payer: (opts.note ?? "Order refund").slice(0, 200),
      }),
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    status?: string;
    message?: string;
  };
  if (!res.ok || !json.id) {
    throw new Error(json.message ?? `PayPal refund failed (HTTP ${res.status}).`);
  }
  const st = String(json.status ?? "").toUpperCase();
  return {
    id: json.id,
    status: st === "COMPLETED" ? "processed" : st === "FAILED" || st === "CANCELLED" ? "failed" : "pending",
  };
}

export async function fetchPayPalRefundStatus(opts: {
  mode: GatewayMode;
  clientId: string;
  clientSecret: string;
  refundId: string;
}): Promise<{ status: "pending" | "processed" | "failed" }> {
  const base =
    opts.mode === "test" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${opts.clientId}:${opts.clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { status: "pending" };
  const res = await fetch(`${base}/v2/payments/refunds/${encodeURIComponent(opts.refundId)}`, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) return { status: "pending" };
  const json = (await res.json().catch(() => ({}))) as { status?: string };
  const st = String(json.status ?? "").toUpperCase();
  if (st === "COMPLETED") return { status: "processed" };
  if (st === "FAILED" || st === "CANCELLED") return { status: "failed" };
  return { status: "pending" };
}

export async function createPaytmRefund(opts: {
  mode: GatewayMode;
  mid: string;
  merchantKey: string;
  orderId: string;
  txnId: string;
  refId: string;
  amount: number;
  reason?: string;
}): Promise<{ id: string; status: "pending" | "processed" | "failed" }> {
  const host =
    opts.mode === "test"
      ? "https://securestage.paytmpayments.com"
      : "https://securegw.paytmpayments.com";
  const cleanRefId = opts.refId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 50);
  const bodyObj = {
    mid: opts.mid,
    txnType: "REFUND",
    orderId: opts.orderId,
    txnId: opts.txnId,
    refId: cleanRefId,
    refundAmount: opts.amount.toFixed(2),
    refundReason: (opts.reason ?? "Order refund").slice(0, 120),
  };
  const checksum = await generatePaytmChecksum(JSON.stringify(bodyObj), opts.merchantKey);
  const res = await fetch(`${host}/refund/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ head: { signature: checksum }, body: bodyObj }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    body?: { refundId?: string; resultInfo?: { resultStatus?: string; resultMsg?: string } };
  };
  const st = String(json.body?.resultInfo?.resultStatus ?? "").toUpperCase();
  if (!res.ok || st === "TXN_FAILURE") {
    throw new Error(json.body?.resultInfo?.resultMsg ?? `Paytm refund failed (HTTP ${res.status}).`);
  }
  return {
    id: json.body?.refundId ?? cleanRefId,
    status: st === "TXN_SUCCESS" ? "processed" : "pending",
  };
}

export async function fetchPaytmRefundStatus(opts: {
  mode: GatewayMode;
  mid: string;
  merchantKey: string;
  orderId: string;
  refId: string;
}): Promise<{ status: "pending" | "processed" | "failed" }> {
  const host =
    opts.mode === "test"
      ? "https://securestage.paytmpayments.com"
      : "https://securegw.paytmpayments.com";
  const bodyObj = { mid: opts.mid, orderId: opts.orderId, refId: opts.refId };
  const checksum = await generatePaytmChecksum(JSON.stringify(bodyObj), opts.merchantKey);
  const res = await fetch(`${host}/v2/refund/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ head: { signature: checksum }, body: bodyObj }),
  });
  if (!res.ok) return { status: "pending" };
  const json = (await res.json().catch(() => ({}))) as {
    body?: { resultInfo?: { resultStatus?: string } };
  };
  const st = String(json.body?.resultInfo?.resultStatus ?? "").toUpperCase();
  if (st === "TXN_SUCCESS") return { status: "processed" };
  if (st === "TXN_FAILURE") return { status: "failed" };
  return { status: "pending" };
}
