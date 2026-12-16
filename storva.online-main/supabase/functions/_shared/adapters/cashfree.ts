import { hmacSha256Base64, sha256Hex, timingSafeEqualStr } from "../crypto.ts";
import {
  readHeader,
  type CreateGatewayOrderInput,
  type CreateGatewayOrderResult,
  type GatewayCredentials,
  type GatewayMode,
  type GatewayStatusResult,
  type PaymentProviderAdapter,
  type VerifyGatewayPaymentInput,
  type WebhookVerificationResult,
} from "./types.ts";

const CASHFREE_API_VERSION = "2025-01-01";

function baseUrl(mode: GatewayMode): string {
  return mode === "test" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
}

function authHeaders(creds: GatewayCredentials): Record<string, string> {
  return {
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": creds.keyId.trim(),
    "x-client-secret": creds.secret.trim(),
  };
}

export const cashfreeAdapter: PaymentProviderAdapter = {
  provider: "cashfree",

  async testConnection(creds: GatewayCredentials, mode: GatewayMode) {
    const clientId = creds.keyId.trim();
    const clientSecret = creds.secret.trim();
    if (!clientId || !clientSecret) {
      return { ok: false, message: "Enter both Cashfree Client ID and Client Secret." };
    }
    const res = await fetch(`${baseUrl(mode)}/orders/__storva_conn_check__`, {
      method: "GET",
      headers: authHeaders(creds),
    });
    if (res.status === 200 || res.status === 404) {
      return { ok: true, message: `Cashfree (${mode}) connection verified.` };
    }
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    return {
      ok: false,
      message: err.message ?? `Cashfree authentication failed (HTTP ${res.status}).`,
    };
  },

  async createOrder(input: CreateGatewayOrderInput): Promise<CreateGatewayOrderResult> {
    const currency = (input.currency || "INR").toUpperCase();
    const res = await fetch(`${baseUrl(input.mode)}/orders`, {
      method: "POST",
      headers: {
        ...authHeaders(input.creds),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        order_id: input.receipt,
        order_amount: Number(input.amountInr.toFixed(2)),
        order_currency: currency,
        customer_details: {
          customer_id: input.customer.id,
          customer_name: input.customer.name,
          customer_phone: input.customer.phone,
          ...(input.customer.email ? { customer_email: input.customer.email } : {}),
        },
        order_meta: { return_url: input.returnUrl },
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      order_id?: string;
      cf_order_id?: string;
      payment_session_id?: string;
      message?: string;
    };
    if (!res.ok || !json.payment_session_id) {
      throw new Error(json.message ?? "Could not create Cashfree order.");
    }
    const gatewayOrderId = json.order_id ?? input.receipt;
    return {
      gatewayOrderId,
      paymentSessionId: json.payment_session_id,
      checkoutPayload: {
        provider: "cashfree",
        gatewayOrderId,
        cfOrderId: json.cf_order_id ?? gatewayOrderId,
        cashfreeSessionId: json.payment_session_id,
        cashfreeMode: input.mode,
      },
    };
  },

  async fetchStatus(
    gatewayOrderId: string,
    creds: GatewayCredentials,
    mode: GatewayMode,
  ): Promise<GatewayStatusResult> {
    const base = baseUrl(mode);
    const headers = authHeaders(creds);
    const res = await fetch(`${base}/orders/${encodeURIComponent(gatewayOrderId)}`, { headers });
    if (!res.ok) {
      return { verified: false, status: "pending", gatewayOrderId };
    }
    const json = (await res.json().catch(() => ({}))) as {
      order_status?: string;
      order_amount?: number;
      order_currency?: string;
    };

    const s = String(json.order_status ?? "").toUpperCase();
    const amountPaise =
      typeof json.order_amount === "number" ? Math.round(json.order_amount * 100) : undefined;
    const currency = (json.order_currency ?? "INR").toUpperCase();

    if (s === "PAID") {
      const payRes = await fetch(
        `${base}/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
        { headers },
      );
      const pays = (await payRes.json().catch(() => [])) as Array<{
        cf_payment_id?: string | number;
        payment_status?: string;
        payment_amount?: number;
      }>;
      const success = Array.isArray(pays)
        ? pays.find((p) => p.payment_status === "SUCCESS")
        : undefined;
      return {
        verified: true,
        status: "paid",
        gatewayOrderId,
        ...(success?.cf_payment_id ? { gatewayPaymentId: String(success.cf_payment_id) } : {}),
        ...(typeof amountPaise === "number" ? { amountPaise } : {}),
        currency,
      };
    }

    if (s === "EXPIRED" || s === "TERMINATED" || s === "CANCELLED") {
      return {
        verified: true,
        status: "failed",
        gatewayOrderId,
        failureReason: `Cashfree order ${s.toLowerCase()}.`,
      };
    }

    return {
      verified: true,
      status: "pending",
      gatewayOrderId,
      ...(typeof amountPaise === "number" ? { amountPaise } : {}),
      currency,
    };
  },

  async verifyPayment(input: VerifyGatewayPaymentInput): Promise<GatewayStatusResult> {
    // Cashfree checkout verification always queries Cashfree server API directly
    return this.fetchStatus(input.gatewayOrderId, input.creds, input.mode);
  },

  async verifyWebhook(rawBody, headers, creds): Promise<WebhookVerificationResult> {
    const secret = creds.secret.trim();
    const timestamp = readHeader(headers, "x-webhook-timestamp").trim();
    const signature = readHeader(headers, "x-webhook-signature").trim();
    if (!secret || !timestamp || !signature) {
      return { valid: false, eventKey: "", eventType: "" };
    }

    const expected = await hmacSha256Base64(secret, `${timestamp}${rawBody}`);
    if (!timingSafeEqualStr(expected, signature)) {
      return { valid: false, eventKey: "", eventType: "" };
    }

    const parsed = JSON.parse(rawBody || "{}") as {
      type?: string;
      data?: {
        order?: { order_id?: string };
        payment?: {
          cf_payment_id?: string | number;
          payment_status?: string;
          payment_message?: string;
        };
      };
    };

    const eventType = String(parsed.type ?? "unknown");
    const gatewayOrderId = parsed.data?.order?.order_id;
    const cfPaymentId = parsed.data?.payment?.cf_payment_id;
    const gatewayPaymentId = cfPaymentId ? String(cfPaymentId) : undefined;
    const eventKey = `cf:${eventType}:${await sha256Hex(`${timestamp}.${rawBody}`)}`;

    const statusHint =
      eventType === "PAYMENT_SUCCESS_WEBHOOK"
        ? "paid"
        : eventType === "PAYMENT_FAILED_WEBHOOK" || eventType === "PAYMENT_USER_DROPPED_WEBHOOK"
          ? "failed"
          : eventType === "REFUND_STATUS_WEBHOOK"
            ? "refunded"
            : "pending";

    return {
      valid: true,
      eventKey,
      eventType,
      ...(gatewayOrderId ? { gatewayOrderId } : {}),
      ...(gatewayPaymentId ? { gatewayPaymentId } : {}),
      statusHint,
      ...(parsed.data?.payment?.payment_message
        ? { failureReason: parsed.data.payment.payment_message }
        : {}),
    };
  },
};
