export const PAYMENT_PROVIDERS = [
  "razorpay",
  "cashfree",
  "phonepe",
  "paytm",
  "paypal",
] as const;

export type PaymentProviderId = (typeof PAYMENT_PROVIDERS)[number];
export type GatewayMode = "test" | "live";
export type ProviderTestStatus = "untested" | "passed" | "failed";

export const PAYMENT_METHOD_CATALOG = [
  {
    id: "upi",
    label: "UPI",
    category: "UPI",
    description: "Pay via any UPI app or QR code",
    supportsDirectUpi: true,
  },
  {
    id: "visa",
    label: "Visa",
    category: "Credit & debit card",
    description: "Domestic and international Visa cards",
    supportsDirectUpi: false,
  },
  {
    id: "mastercard",
    label: "Mastercard",
    category: "Credit & debit card",
    description: "Domestic and international Mastercard",
    supportsDirectUpi: false,
  },
  {
    id: "rupay",
    label: "RuPay",
    category: "Credit & debit card",
    description: "Indian RuPay debit and credit cards",
    supportsDirectUpi: false,
  },
  {
    id: "amex",
    label: "American Express",
    category: "Credit card",
    description: "American Express credit cards",
    supportsDirectUpi: false,
  },
  {
    id: "gpay",
    label: "Google Pay",
    category: "UPI app",
    description: "Instant checkout with Google Pay",
    supportsDirectUpi: true,
  },
  {
    id: "phonepe_upi",
    label: "PhonePe",
    category: "UPI app",
    description: "Instant checkout with PhonePe UPI",
    supportsDirectUpi: true,
  },
  {
    id: "paytm_wallet",
    label: "Paytm",
    category: "Wallet & UPI",
    description: "Paytm UPI, Wallet, and Postpaid",
    supportsDirectUpi: true,
  },
  {
    id: "netbanking",
    label: "Netbanking",
    category: "Bank transfer",
    description: "50+ Indian retail & corporate banks",
    supportsDirectUpi: false,
  },
  {
    id: "wallets",
    label: "Wallets",
    category: "Digital wallet",
    description: "Supported Indian mobile wallets",
    supportsDirectUpi: false,
  },
  {
    id: "paypal",
    label: "PayPal",
    category: "International",
    description: "International payments in USD / EUR",
    supportsDirectUpi: false,
  },
  {
    id: "paylater",
    label: "Pay Later",
    category: "Pay Later / BNPL",
    description: "Pay later options supported by your gateway",
    supportsDirectUpi: false,
  },
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHOD_CATALOG)[number]["id"];

export type CredentialFieldSpec = {
  key: string;
  label: string;
  placeholder: string;
  secret: boolean;
  optional?: boolean;
  helpText?: string;
  defaultValue?: string;
};

export type PaymentProviderMeta = {
  id: PaymentProviderId;
  name: string;
  badge?: string;
  description: string;
  methodsSummary: string;
  supportedMethods: PaymentMethodId[];
  defaultMethods: PaymentMethodId[];
  feeNote: string;
  dashboardUrl: string;
  docsUrl: string;
  fields: CredentialFieldSpec[];
  setupSteps: string[];
};

export const PAYMENT_PROVIDER_LIST: PaymentProviderMeta[] = [
  {
    id: "razorpay",
    name: "Razorpay",
    badge: "Recommended for India",
    description: "Accept UPI, RuPay, cards, netbanking, and wallets directly in your Razorpay account.",
    methodsSummary: "UPI, cards, RuPay, netbanking, wallets",
    supportedMethods: [
      "upi",
      "visa",
      "mastercard",
      "rupay",
      "amex",
      "netbanking",
      "wallets",
      "paylater",
      "gpay",
      "phonepe_upi",
      "paytm_wallet",
    ],
    defaultMethods: ["upi", "visa", "mastercard", "rupay", "netbanking", "wallets"],
    feeNote: "Standard gateway fee applies (~2%) · ₹0 STORVA fee",
    dashboardUrl: "https://dashboard.razorpay.com/app/website-app-settings/api-keys",
    docsUrl: "https://razorpay.com/docs/api/authentication/",
    fields: [
      {
        key: "keyId",
        label: "Key ID",
        placeholder: "rzp_test_... or rzp_live_...",
        secret: false,
        helpText: "Must start with rzp_test_ in Test mode or rzp_live_ in Live mode.",
      },
      {
        key: "keySecret",
        label: "Key Secret",
        placeholder: "Enter Razorpay Key Secret",
        secret: true,
      },
      {
        key: "webhookSecret",
        label: "Webhook Secret",
        placeholder: "Webhook signing secret from Razorpay Dashboard",
        secret: true,
        optional: true,
        helpText: "Used to verify incoming X-Razorpay-Signature webhooks.",
      },
    ],
    setupSteps: [
      "Open Razorpay Dashboard and switch to Test or Live mode.",
      "Go to Account & Settings → API Keys and copy your Key ID & Key Secret.",
      "Under Account & Settings → Webhooks, add the webhook URL below and copy the Webhook Secret.",
    ],
  },
  {
    id: "cashfree",
    name: "Cashfree Payments",
    description: "Accept UPI, Visa, Mastercard, RuPay cards, and netbanking with direct settlement.",
    methodsSummary: "UPI, cards, netbanking",
    supportedMethods: ["upi", "visa", "mastercard", "rupay", "netbanking", "wallets", "paylater", "gpay", "phonepe_upi"],
    defaultMethods: ["upi", "visa", "mastercard", "rupay", "netbanking"],
    feeNote: "Cashfree processing fees apply · ₹0 STORVA fee",
    dashboardUrl: "https://merchant.cashfree.com/merchants/pg/developers/api-keys",
    docsUrl: "https://www.cashfree.com/docs/api-reference/payments/latest/overview",
    fields: [
      {
        key: "clientId",
        label: "Client ID (App ID)",
        placeholder: "Enter Cashfree Client ID",
        secret: false,
      },
      {
        key: "clientSecret",
        label: "Client Secret",
        placeholder: "Enter Cashfree Client Secret",
        secret: true,
        helpText: "Used for API requests (v2025-01-01) and webhook HMAC verification.",
      },
    ],
    setupSteps: [
      "Sign in to Cashfree Merchant Dashboard and choose Test or Production.",
      "Go to Developers → API Keys and copy your Client ID and Client Secret.",
      "Under Developers → Webhooks, add the webhook URL below using API version 2025-01-01.",
    ],
  },
  {
    id: "phonepe",
    name: "PhonePe Payment Gateway",
    description: "PhonePe Standard Checkout v2 for UPI apps and Visa, Mastercard, and RuPay cards.",
    methodsSummary: "UPI, cards",
    supportedMethods: ["upi", "visa", "mastercard", "rupay", "phonepe_upi", "gpay"],
    defaultMethods: ["upi", "visa", "mastercard", "rupay", "phonepe_upi"],
    feeNote: "PhonePe PG processing fees apply · ₹0 STORVA fee",
    dashboardUrl: "https://business.phonepe.com/",
    docsUrl: "https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/authorization",
    fields: [
      {
        key: "clientId",
        label: "Client ID",
        placeholder: "Enter PhonePe Client ID",
        secret: false,
      },
      {
        key: "clientSecret",
        label: "Client Secret",
        placeholder: "Enter PhonePe Client Secret",
        secret: true,
      },
      {
        key: "clientVersion",
        label: "Client Version",
        placeholder: "1",
        defaultValue: "1",
        secret: false,
        helpText: "Numeric client version shown in PhonePe Developer Settings (usually 1).",
      },
      {
        key: "webhookUsername",
        label: "Webhook Username",
        placeholder: "Optional callback username",
        secret: false,
        optional: true,
      },
      {
        key: "webhookPassword",
        label: "Webhook Password",
        placeholder: "Optional callback password",
        secret: true,
        optional: true,
        helpText: "Used to verify SHA-256 Authorization headers on S2S callbacks.",
      },
    ],
    setupSteps: [
      "Open PhonePe Business Dashboard → Developer Settings.",
      "Copy your Standard Checkout v2 Client ID, Client Secret, and Client Version.",
      "Register the webhook URL below with your callback username and password.",
    ],
  },
  {
    id: "paytm",
    name: "Paytm for Business",
    description: "Accept UPI, Paytm Wallet, debit & credit cards, and RuPay with direct payouts.",
    methodsSummary: "UPI, cards, wallets",
    supportedMethods: ["upi", "visa", "mastercard", "rupay", "wallets", "paytm_wallet"],
    defaultMethods: ["upi", "visa", "mastercard", "rupay", "paytm_wallet", "wallets"],
    feeNote: "Paytm processing fees apply · ₹0 STORVA fee",
    dashboardUrl: "https://dashboard.paytmpayments.com/next/apikeys",
    docsUrl: "https://www.paytmpayments.com/docs/api/initiate-transaction-api/",
    fields: [
      {
        key: "mid",
        label: "Merchant ID (MID)",
        placeholder: "Enter Paytm MID",
        secret: false,
      },
      {
        key: "merchantKey",
        label: "Merchant Key",
        placeholder: "16 or 32-character Merchant Key",
        secret: true,
      },
      {
        key: "website",
        label: "Website Name",
        placeholder: "WEBSTAGING (Test) or DEFAULT (Live)",
        defaultValue: "DEFAULT",
        secret: false,
        helpText: "Use WEBSTAGING for Test mode or DEFAULT (or your Paytm website label) in Live mode.",
      },
    ],
    setupSteps: [
      "Sign in to Paytm for Business Dashboard → Developer Settings → API Keys.",
      "Copy your Staging or Production MID, Merchant Key, and Website name.",
      "Add the webhook URL below in your Paytm Payment Notification settings.",
    ],
  },
  {
    id: "paypal",
    name: "PayPal",
    description: "Accept international card and PayPal wallet payments in USD, EUR, and global currencies.",
    methodsSummary: "International payments in USD/EUR",
    supportedMethods: ["paypal", "visa", "mastercard", "amex"],
    defaultMethods: ["paypal"],
    feeNote: "PayPal international rates apply · ₹0 STORVA fee",
    dashboardUrl: "https://developer.paypal.com/dashboard/applications/sandbox",
    docsUrl: "https://developer.paypal.com/api/rest/authentication/",
    fields: [
      {
        key: "clientId",
        label: "Client ID",
        placeholder: "Enter PayPal REST Client ID",
        secret: false,
      },
      {
        key: "clientSecret",
        label: "Client Secret",
        placeholder: "Enter PayPal REST Client Secret",
        secret: true,
      },
      {
        key: "webhookId",
        label: "Webhook ID",
        placeholder: "WH-...",
        secret: false,
        optional: true,
        helpText: "Required for live PayPal webhook signature verification.",
      },
    ],
    setupSteps: [
      "Sign in to developer.paypal.com → Apps & Credentials and select Sandbox or Live.",
      "Open or create a REST App and copy Client ID and Client Secret.",
      "Register the webhook URL below on your PayPal App and paste the Webhook ID.",
    ],
  },
];

export const PAYMENT_PROVIDER_MAP: Record<PaymentProviderId, PaymentProviderMeta> =
  Object.fromEntries(PAYMENT_PROVIDER_LIST.map((p) => [p.id, p])) as Record<
    PaymentProviderId,
    PaymentProviderMeta
  >;

export type MerchantProviderStatusView = {
  provider: PaymentProviderId;
  mode: GatewayMode;
  connected: boolean;
  isEnabled: boolean;
  testStatus: ProviderTestStatus;
  lastTestedAt: string | null;
  lastTestMessage: string;
  enabledMethods: PaymentMethodId[];
  credentialsHint: Record<string, string | boolean>;
};

export function getProviderWebhookUrl(
  origin: string,
  provider: PaymentProviderId,
  storeSlug: string | null,
): string {
  const cleanOrigin = (origin || "https://storva.online").replace(/\/+$/, "");
  const query = storeSlug ? `?store=${encodeURIComponent(storeSlug)}` : "";
  return `${cleanOrigin}/api/public/payment-webhook/${provider}${query}`;
}

export function getEdgeFunctionWebhookUrl(
  supabaseUrl: string,
  provider: PaymentProviderId,
  storeSlug: string | null,
): string {
  const cleanBase = supabaseUrl.trim().replace(/\/+$/, "");
  const params = new URLSearchParams({ provider });
  if (storeSlug) params.set("store", storeSlug);
  return `${cleanBase}/functions/v1/payment-webhook?${params.toString()}`;
}
