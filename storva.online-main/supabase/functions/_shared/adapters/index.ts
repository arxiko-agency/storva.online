import { cashfreeAdapter } from "./cashfree.ts";
import { razorpayAdapter } from "./razorpay.ts";
import type { GatewayProviderId, PaymentProviderAdapter } from "./types.ts";

const ADAPTER_REGISTRY: Partial<Record<GatewayProviderId, PaymentProviderAdapter>> = {
  razorpay: razorpayAdapter,
  cashfree: cashfreeAdapter,
};

/** Returns the provider adapter for checkout, webhooks, and status polling (ready for future PhonePe drop-in). */
export function getGatewayAdapter(provider: string): PaymentProviderAdapter {
  const clean = provider.trim().toLowerCase() as GatewayProviderId;
  const adapter = ADAPTER_REGISTRY[clean];
  if (!adapter) {
    throw new Error(`Payment provider "${provider}" is not registered in the gateway adapter layer.`);
  }
  return adapter;
}

export * from "./types.ts";
