/**
 * STORVA subscription plans — the canonical source for the public pricing UI and comparison table.
 * Free (25 products), Growth ₹249/mo (100 products, 500 AI credits), Premium (id: "pro", ₹899/mo, Unlimited AI & Advanced Analytics), Enterprise (₹2,499/mo).
 */
export type Plan = {
  id: "free" | "starter" | "growth" | "pro" | "enterprise";
  name: string;
  price: string;
  yearlyPrice: string;
  priceNumber: number;
  productLimit: number;
  billingInterval?: string;
  summary: string;
  orderLimitText: string;
  storageText: string;
  aiCreditsText: string;
  features: { text: string; included: boolean; highlight?: boolean }[];
  cta: { label: string; href: string };
  recommended?: boolean;
  trialDays?: number;
};

export const SIGNUP_HREF = "/login";

export const plans: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    yearlyPrice: "₹0",
    priceNumber: 0,
    productLimit: 25,
    summary: "Basic store creation and storefront for starting out.",
    orderLimitText: "50 orders / month",
    storageText: "100 MB media storage",
    aiCreditsText: "AI Studio locked",
    features: [
      { text: "Up to 25 Products", included: true, highlight: true },
      { text: "50 Orders / month · 100 MB storage", included: true },
      { text: "Basic storefront & domain slug", included: true },
      { text: "Basic order management & COD checkout", included: true },
      { text: "Basic dashboard overview", included: true },
      { text: "AI Studio & AI product listings (Growth+)", included: false },
      { text: "Unlimited AI & Advanced Analytics (Premium)", included: false },
      { text: "Premium store customization (Premium)", included: false },
    ],
    cta: { label: "Start for Free", href: SIGNUP_HREF },
  },
  {
    id: "growth",
    name: "Growth",
    price: "₹249",
    yearlyPrice: "₹2,490",
    priceNumber: 249,
    productLimit: 100,
    billingInterval: "month",
    summary: "Built for growing stores with 500 monthly AI Studio credits.",
    orderLimitText: "500 orders / month",
    storageText: "1 GB media storage",
    aiCreditsText: "500 AI credits / month",
    trialDays: 14,
    features: [
      { text: "Up to 100 Products · 500 Orders / mo", included: true, highlight: true },
      { text: "1 GB Media Storage", included: true },
      { text: "500 AI credits / month across AI Studio", included: true, highlight: true },
      { text: "AI Titles, Descriptions, SEO & Categories", included: true },
      { text: "AI Marketing Copy & Social Captions", included: true },
      { text: "AI Photo-to-Product Detail Extraction", included: true },
      { text: "Everything in Free + Online UPI & Invoices", included: true },
      { text: "Unlimited AI, Advanced Analytics & Premium Design", included: false },
    ],
    cta: { label: "Choose Growth · ₹249", href: SIGNUP_HREF },
  },
  {
    id: "pro",
    name: "Premium",
    price: "₹899",
    yearlyPrice: "₹8,990",
    priceNumber: 899,
    productLimit: 1000,
    billingInterval: "month",
    summary: "Unlimited AI Studio, advanced analytics, and full customization.",
    orderLimitText: "5,000 orders / month",
    storageText: "10 GB media storage",
    aiCreditsText: "Unlimited AI Studio",
    trialDays: 14,
    recommended: true,
    features: [
      { text: "Up to 1,000 Products · 5,000 Orders / mo", included: true, highlight: true },
      { text: "10 GB Media Storage", included: true },
      { text: "Unlimited AI Studio usage (All AI tools)", included: true, highlight: true },
      { text: "Unlimited AI Titles, Descriptions, SEO & Photos", included: true },
      { text: "Unlimited AI Marketing & Social Captions", included: true },
      { text: "Advanced Analytics, Funnel & CSV/GST Exports", included: true, highlight: true },
      { text: "Premium Store Customization & Animations", included: true, highlight: true },
      { text: "All Growth features & Premium Business Tools", included: true },
    ],
    cta: { label: "Upgrade to Premium · ₹899", href: SIGNUP_HREF },
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "₹2,499",
    yearlyPrice: "₹24,990",
    priceNumber: 2499,
    productLimit: 10000,
    billingInterval: "month",
    summary: "Everything in Premium with high-volume scale and 50 GB storage.",
    orderLimitText: "Unlimited orders",
    storageText: "50 GB media storage",
    aiCreditsText: "Unlimited AI Studio",
    features: [
      { text: "Unlimited Products & Orders", included: true, highlight: true },
      { text: "50 GB Media Storage", included: true },
      { text: "Unlimited AI Studio usage", included: true },
      { text: "Everything in Premium", included: true },
    ],
    cta: { label: "Choose Enterprise", href: SIGNUP_HREF },
  },
];
