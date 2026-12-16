export type GatewayMode = "test" | "live";
export type GatewayProviderId = "razorpay" | "cashfree" | "phonepe";

export type GatewayCredentials = {
  keyId: string;
  secret: string;
  webhookSecret?: string;
};

export type CreateGatewayOrderInput = {
  creds: GatewayCredentials;
  mode: GatewayMode;
  internalOrderId: string;
  orderNumber: number;
  amountInr: number;
  currency: string;
  receipt: string;
  customer: {
    id: string;
    name: string;
    phone: string;
    email?: string;
  };
  returnUrl: string;
  notes?: Record<string, string>;
};

export type CreateGatewayOrderResult = {
  gatewayOrderId: string;
  paymentSessionId?: string;
  checkoutPayload: Record<string, unknown>;
};

export type VerifyGatewayPaymentInput = {
  creds: GatewayCredentials;
  mode: GatewayMode;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  gatewaySignature?: string;
};

export type GatewayStatusResult = {
  verified: boolean;
  status: "paid" | "failed" | "pending";
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  amountPaise?: number;
  currency?: string;
  failureReason?: string;
};

export type WebhookVerificationResult = {
  valid: boolean;
  eventKey: string;
  eventType: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  statusHint?: "paid" | "failed" | "refunded" | "pending";
  failureReason?: string;
};

export interface PaymentProviderAdapter {
  readonly provider: GatewayProviderId;
  testConnection(
    creds: GatewayCredentials,
    mode: GatewayMode,
  ): Promise<{ ok: boolean; message: string }>;
  createOrder(input: CreateGatewayOrderInput): Promise<CreateGatewayOrderResult>;
  verifyPayment(input: VerifyGatewayPaymentInput): Promise<GatewayStatusResult>;
  verifyWebhook(
    rawBody: string,
    headers: Headers | Record<string, string | undefined>,
    creds: GatewayCredentials,
  ): Promise<WebhookVerificationResult>;
  fetchStatus(
    gatewayOrderId: string,
    creds: GatewayCredentials,
    mode: GatewayMode,
  ): Promise<GatewayStatusResult>;
}

export function readHeader(
  headers: Headers | Record<string, string | undefined>,
  name: string,
): string {
  const lower = name.toLowerCase();
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.get(lower) ?? headers.get(name) ?? "";
  }
  const map = headers as Record<string, string | undefined>;
  for (const [k, v] of Object.entries(map)) {
    if (k.toLowerCase() === lower && typeof v === "string") return v;
  }
  return "";
}
