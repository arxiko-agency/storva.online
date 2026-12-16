import { hmacSha256Hex, sha256Hex, timingSafeEqualStr } from "../crypto.ts";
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

function basicAuthHeader(creds: GatewayCredentials): string {
  return `Basic ${btoa(`${creds.keyId.trim()}:${creds.secret.trim()}`)}`;
}

export const razorpayAdapter: PaymentProviderAdapter = {
  provider: "razorpay",

  async testConnection(creds: GatewayCredentials, mode: GatewayMode) {
    const keyId = creds.keyId.trim();
    const secret = creds.secret.trim();
    if (!keyId || !secret) {
      return { ok: false, message: "Enter both Razorpay Key ID and Key Secret." };
    }
    const detected = keyId.startsWith("rzp_test_")
      ? "test"
      : keyId.startsWith("rzp_live_")
        ? "live"
        : null;
    if (!detected) {
      return {
        ok: false,
        message: "Key ID must start with rzp_test_ (Test) or rzp_live_ (Live).",
      };
    }
    if (detected !== mode) {
      return {
        ok: false,
        message: `Key ID is for ${detected} mode, but ${mode} mode is selected.`,
      };
    }

    const res = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      method: "GET",
      headers: { Authorization: basicAuthHeader(creds) },
    });
    if (res.ok) {
      return { ok: true, message: `Razorpay (${mode}) connection verified.` };
    }
    const err = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
    return {
      ok: false,
      message: err.error?.description ?? `Razorpay authentication failed (HTTP ${res.status}).`,
    };
  },

  async createOrder(input: CreateGatewayOrderInput): Promise<CreateGatewayOrderResult> {
    const amountPaise = Math.round(input.amountInr * 100);
    const currency = (input.currency || "INR").toUpperCase();
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: basicAuthHeader(input.creds),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: input.receipt.slice(0, 40),
        notes: {
          order_id: input.internalOrderId,
          order_number: String(input.orderNumber),
          ...(input.notes ?? {}),
        },
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    };
    if (!res.ok || !json.id) {
      throw new Error(json.error?.description ?? "Could not create Razorpay order.");
    }
    return {
      gatewayOrderId: json.id,
      checkoutPayload: {
        provider: "razorpay",
        keyId: input.creds.keyId.trim(),
        razorpayOrderId: json.id,
        amountPaise: typeof json.amount === "number" ? json.amount : amountPaise,
        currency: (json.currency ?? currency).toUpperCase(),
      },
    };
  },

  async fetchStatus(
    gatewayOrderId: string,
    creds: GatewayCredentials,
    _mode: GatewayMode,
  ): Promise<GatewayStatusResult> {
    const auth = basicAuthHeader(creds);
    const [orderRes, paysRes] = await Promise.all([
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(gatewayOrderId)}`, {
        headers: { Authorization: auth },
      }),
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(gatewayOrderId)}/payments`, {
        headers: { Authorization: auth },
      }),
    ]);

    if (!orderRes.ok) {
      return { verified: false, status: "pending", gatewayOrderId };
    }

    const orderJson = (await orderRes.json().catch(() => ({}))) as {
      amount?: number;
      currency?: string;
      status?: string;
    };
    const paysJson = (await paysRes.json().catch(() => ({}))) as {
      items?: Array<{
        id?: string;
        status?: string;
        amount?: number;
        currency?: string;
        error_description?: string;
      }>;
    };
    const items = Array.isArray(paysJson.items) ? paysJson.items : [];
    const captured = items.find((p) => p.status === "captured");
    const authorized = items.find((p) => p.status === "authorized");
    const failed = items.find((p) => p.status === "failed");

    const amountPaise =
      typeof captured?.amount === "number"
        ? captured.amount
        : typeof orderJson.amount === "number"
          ? orderJson.amount
          : undefined;
    const currency = (captured?.currency ?? orderJson.currency ?? "INR").toUpperCase();

    if (orderJson.status === "paid" || captured) {
      return {
        verified: true,
        status: "paid",
        gatewayOrderId,
        ...(captured?.id ? { gatewayPaymentId: captured.id } : {}),
        ...(typeof amountPaise === "number" ? { amountPaise } : {}),
        currency,
      };
    }

    if (authorized) {
      return {
        verified: true,
        status: "pending",
        gatewayOrderId,
        ...(authorized.id ? { gatewayPaymentId: authorized.id } : {}),
        ...(typeof amountPaise === "number" ? { amountPaise } : {}),
        currency,
      };
    }

    if (failed && items.every((p) => p.status === "failed")) {
      return {
        verified: true,
        status: "failed",
        gatewayOrderId,
        ...(failed.id ? { gatewayPaymentId: failed.id } : {}),
        failureReason: failed.error_description ?? "Payment failed at Razorpay.",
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
    const paymentId = (input.gatewayPaymentId ?? "").trim();
    const signature = (input.gatewaySignature ?? "").trim();
    if (!paymentId || !signature || !input.creds.secret.trim()) {
      return {
        verified: false,
        status: "failed",
        gatewayOrderId: input.gatewayOrderId,
        failureReason: "Missing Razorpay signature parameters.",
      };
    }

    const expected = await hmacSha256Hex(
      input.creds.secret.trim(),
      `${input.gatewayOrderId}|${paymentId}`,
    );
    if (!timingSafeEqualStr(expected, signature)) {
      return {
        verified: false,
        status: "failed",
        gatewayOrderId: input.gatewayOrderId,
        gatewayPaymentId: paymentId,
        failureReason: "Invalid Razorpay payment signature.",
      };
    }

    // Re-query Razorpay Orders & Payments API for authoritative amount, currency, and capture status
    const remote = await this.fetchStatus(input.gatewayOrderId, input.creds, input.mode);
    return {
      ...remote,
      gatewayPaymentId: remote.gatewayPaymentId ?? paymentId,
    };
  },

  async verifyWebhook(rawBody, headers, creds): Promise<WebhookVerificationResult> {
    const secret = (creds.webhookSecret ?? "").trim();
    const signature = readHeader(headers, "x-razorpay-signature").trim();
    if (!secret || !signature) {
      return { valid: false, eventKey: "", eventType: "" };
    }

    const expected = await hmacSha256Hex(secret, rawBody);
    if (!timingSafeEqualStr(expected, signature)) {
      return { valid: false, eventKey: "", eventType: "" };
    }

    const parsed = JSON.parse(rawBody || "{}") as {
      event?: string;
      payload?: {
        payment?: {
          entity?: { id?: string; order_id?: string; error_description?: string };
        };
        order?: { entity?: { id?: string } };
      };
    };

    const eventType = String(parsed.event ?? "unknown");
    const paymentEntity = parsed.payload?.payment?.entity;
    const orderEntity = parsed.payload?.order?.entity;
    const gatewayOrderId = paymentEntity?.order_id ?? orderEntity?.id;
    const gatewayPaymentId = paymentEntity?.id;
    const headerEventId = readHeader(headers, "x-razorpay-event-id").trim();
    const eventKey =
      headerEventId || `rzp:${eventType}:${await sha256Hex(rawBody)}`;

    const statusHint =
      eventType === "order.paid" || eventType === "payment.captured"
        ? "paid"
        : eventType === "payment.failed"
          ? "failed"
          : eventType === "refund.processed" || eventType === "payment.refunded"
            ? "refunded"
            : "pending";

    return {
      valid: true,
      eventKey,
      eventType,
      ...(gatewayOrderId ? { gatewayOrderId } : {}),
      ...(gatewayPaymentId ? { gatewayPaymentId } : {}),
      statusHint,
      ...(paymentEntity?.error_description ? { failureReason: paymentEntity.error_description } : {}),
    };
  },
};
