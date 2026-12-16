import type { PaymentMethodId, PaymentProviderId } from "@/lib/payment-providers";
import { cn } from "@/lib/utils";

/** Official brand logos for the 5 supported STORVA payment gateways. */
export function ProviderLogo({
  provider,
  className,
}: {
  provider: PaymentProviderId;
  className?: string;
}) {
  if (provider === "razorpay") {
    return (
      <div
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#072654] p-1.5",
          className,
        )}
        aria-label="Razorpay"
      >
        <svg viewBox="0 0 24 24" className="size-full" fill="none" aria-hidden="true">
          <path d="M14.5 3L9.8 14.2h4.2L11.2 21l8.3-11.5h-4.7L17.4 3h-2.9z" fill="#3395FF" />
          <path d="M9.1 7.5L5.5 21h3.3l3.1-9.2-2.8-4.3z" fill="#FFFFFF" />
        </svg>
      </div>
    );
  }

  if (provider === "cashfree") {
    return (
      <div
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#6933D3] p-1.5",
          className,
        )}
        aria-label="Cashfree Payments"
      >
        <svg viewBox="0 0 24 24" className="size-full" fill="none" aria-hidden="true">
          <path
            d="M17.5 8.2A6.5 6.5 0 1 0 17.5 15.8"
            stroke="#00E5B4"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="14.5" cy="12" r="2.2" fill="#FFFFFF" />
        </svg>
      </div>
    );
  }

  if (provider === "phonepe") {
    return (
      <div
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#5F259F] p-1.5",
          className,
        )}
        aria-label="PhonePe Payment Gateway"
      >
        <svg viewBox="0 0 24 24" className="size-full" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#5F259F" />
          <path
            d="M7.5 8.2h8.8M13.8 8.2v7.8M9 8.2v3.6c0 1.4 1 2.2 2.4 2.2.9 0 1.7-.4 2.4-1.1"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (provider === "paytm") {
    return (
      <div
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-white px-1",
          className,
        )}
        aria-label="Paytm for Business"
      >
        <svg viewBox="0 0 48 20" className="w-full" fill="none" aria-hidden="true">
          <text
            x="2"
            y="14"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="11"
            fontWeight="800"
            fill="#002970"
          >
            Pay
          </text>
          <text
            x="22"
            y="14"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="11"
            fontWeight="800"
            fill="#00BAF2"
          >
            tm
          </text>
        </svg>
      </div>
    );
  }

  // PayPal official double-P mark
  return (
    <div
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-white p-1.5",
        className,
      )}
      aria-label="PayPal"
    >
      <svg viewBox="0 0 24 24" className="size-full" fill="none" aria-hidden="true">
        <path
          d="M7.4 19.5H4.8a.6.6 0 0 1-.6-.7L6.3 5.2a.8.8 0 0 1 .8-.7h5.2c2.5 0 4.2 1.3 3.7 3.9-.4 2.4-2.1 3.7-4.6 3.7H9.5l-.9 5.5-.1 1.1a.8.8 0 0 1-.8.8H7.4z"
          fill="#003087"
        />
        <path
          d="M17.5 8.5c-.4 2.5-2.2 3.9-4.7 3.9h-1.8l-.9 5.5h2.3a.7.7 0 0 0 .7-.6l.5-3.1h1.5c2.2 0 3.7-1.2 4.1-3.4.3-1.4-.3-2.1-1.7-2.3z"
          fill="#0079C1"
        />
      </svg>
    </div>
  );
}

/** Crisp compact card/method badge matching Shopify payment method pills. */
export function PaymentMethodBadge({
  method,
  className,
}: {
  method: PaymentMethodId;
  className?: string;
}) {
  const base =
    "inline-flex h-6 min-w-10 items-center justify-center rounded border border-[#E3E3E3] bg-white px-1.5 text-[10px] font-bold tracking-tight";

  if (method === "visa") {
    return (
      <span className={cn(base, "text-[#1A1F71] italic", className)} title="Visa">
        VISA
      </span>
    );
  }
  if (method === "mastercard") {
    return (
      <span className={cn(base, className)} title="Mastercard">
        <svg viewBox="0 0 28 16" className="h-3.5 w-6" aria-hidden="true">
          <circle cx="10.5" cy="8" r="5.5" fill="#EB001B" />
          <circle cx="17.5" cy="8" r="5.5" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
      </span>
    );
  }
  if (method === "amex") {
    return (
      <span className={cn(base, "border-[#016FD0] bg-[#016FD0] text-white", className)} title="American Express">
        AMEX
      </span>
    );
  }
  if (method === "rupay") {
    return (
      <span className={cn(base, "text-[#094C93]", className)} title="RuPay">
        <span>RuPay</span>
        <span className="ml-0.5 text-[#F37021]">▸</span>
      </span>
    );
  }
  if (method === "upi") {
    return (
      <span className={cn(base, "text-[#1A1A1A]", className)} title="UPI">
        <span>UPI</span>
        <span className="ml-0.5 text-[#097939]">▸</span>
      </span>
    );
  }
  if (method === "gpay") {
    return (
      <span className={cn(base, "text-[#3C4043]", className)} title="Google Pay">
        <span className="text-[#4285F4]">G</span>Pay
      </span>
    );
  }
  if (method === "phonepe_upi") {
    return (
      <span className={cn(base, "border-[#5F259F]/30 bg-[#5F259F]/10 text-[#5F259F]", className)} title="PhonePe">
        PhonePe
      </span>
    );
  }
  if (method === "paytm_wallet") {
    return (
      <span className={cn(base, className)} title="Paytm">
        <span className="text-[#002970]">Pay</span>
        <span className="text-[#00BAF2]">tm</span>
      </span>
    );
  }
  if (method === "paypal") {
    return (
      <span className={cn(base, "italic", className)} title="PayPal">
        <span className="text-[#003087]">Pay</span>
        <span className="text-[#0079C1]">Pal</span>
      </span>
    );
  }
  if (method === "netbanking") {
    return (
      <span className={cn(base, "font-semibold text-[#303030]", className)} title="Netbanking">
        NetBank
      </span>
    );
  }
  return (
    <span className={cn(base, "font-semibold text-[#303030]", className)} title="Wallets">
      Wallets
    </span>
  );
}
