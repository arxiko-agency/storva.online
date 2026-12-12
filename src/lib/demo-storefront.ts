export type StorefrontProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  tone: string;
  description: string;
  variants: string[];
};

export type TrackingStage =
  | "placed"
  | "confirmed"
  | "processing"
  | "packed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export const TRACKING_TIMELINE_STEPS: {
  stage: Exclude<TrackingStage, "cancelled">;
  label: string;
  description: string;
}[] = [
  { stage: "placed", label: "Order placed", description: "We received your order." },
  { stage: "confirmed", label: "Confirmed", description: "Merchant confirmed your items." },
  { stage: "processing", label: "Processing", description: "Quality check in progress." },
  { stage: "packed", label: "Packed", description: "Wrapped and ready for pickup." },
  { stage: "shipped", label: "Shipped", description: "Handed over to courier partner." },
  { stage: "out_for_delivery", label: "Out for delivery", description: "Arriving today." },
  { stage: "delivered", label: "Delivered", description: "Order delivered safely." },
];

export type StorefrontOrderRecord = {
  id: string;
  orderNumber: string;
  placedAt: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  paymentMethod: "Domestic UPI" | "International Cards" | "PayPal" | "Cash on Delivery";
  paymentStatus: "Paid" | "Pending" | "COD";
  stage: TrackingStage;
  courier?: string;
  awb?: string;
  cancelReason?: string;
  items: { name: string; variant?: string; qty: number; price: number }[];
  total: number;
};

export const DEMO_STORE_META: Record<
  string,
  { name: string; category: string; tagline: string; phone: string; email: string; address: string; upiId: string }
> = {
  fieldandhearth: {
    name: "Field & Hearth",
    category: "Home & Living",
    tagline: "Slow goods for quiet homes. Handwoven textiles, brassware & warm scents.",
    phone: "+91 98450 67890",
    email: "hello@fieldandhearth.in",
    address: "14, 3rd Cross, Indiranagar, Bengaluru, Karnataka 560038",
    upiId: "fieldandhearth@okaxis",
  },
  quietstudio: {
    name: "Quiet Studio",
    category: "Art & Ceramics",
    tagline: "Small-batch stoneware and objects crafted in Bengaluru.",
    phone: "+91 98450 11223",
    email: "studio@quietstudio.in",
    address: "28, Lavelle Road, Bengaluru, Karnataka 560001",
    upiId: "quietstudio@okicici",
  },
};

export const STOREFRONT_PRODUCTS: StorefrontProduct[] = [
  {
    id: "p1",
    name: "Block-print Dohar",
    category: "Textiles",
    price: 2499,
    compareAtPrice: 2999,
    stock: 14,
    tone: "bg-forest-soft",
    description:
      "Three-layer hand-block-printed mulmul cotton dohar made by artisans in Jaipur. Soft, breathable and reversible.",
    variants: ["Single", "Queen", "King"],
  },
  {
    id: "p2",
    name: "Brass Diya Set",
    category: "Brassware",
    price: 899,
    compareAtPrice: 1199,
    stock: 8,
    tone: "bg-warning-soft",
    description: "Pair of solid hand-cast brass diyas with warm antique matte finish.",
    variants: ["Pair of 2", "Set of 4"],
  },
  {
    id: "p3",
    name: "Mango Wood Tray",
    category: "Woodwork",
    price: 1299,
    stock: 19,
    tone: "bg-secondary",
    description: "Seasoned mango wood serving tray sealed with food-safe beeswax.",
    variants: ["Medium (12\")", "Large (16\")"],
  },
  {
    id: "p4",
    name: "Sandalwood Candle",
    category: "Home scent",
    price: 549,
    compareAtPrice: 699,
    stock: 4,
    tone: "bg-accent",
    description: "Soy & beeswax candle infused with Mysore sandalwood and cardamom oil.",
    variants: ["180g Jar", "320g Twin Wick"],
  },
  {
    id: "p5",
    name: "Terracotta Planter",
    category: "Pottery",
    price: 749,
    stock: 12,
    tone: "bg-muted",
    description: "Wheel-thrown matte terracotta pot with matching drainage saucer.",
    variants: ["6 inch", "8 inch", "10 inch"],
  },
  {
    id: "p6",
    name: "Handloom Table Runner",
    category: "Textiles",
    price: 999,
    stock: 0,
    tone: "bg-forest-soft",
    description: "Unbleached organic cotton table runner with woven selvedge border.",
    variants: ["72 inch", "90 inch"],
  },
];

export const INITIAL_STOREFRONT_ORDERS: StorefrontOrderRecord[] = [
  {
    id: "ord-1048",
    orderNumber: "#1048",
    placedAt: "11 Dec 2026, 7:10 PM",
    customerName: "Ananya Iyer",
    phone: "9845012345",
    email: "ananya.iyer@gmail.com",
    address: "42, 12th Main, Indiranagar, Bengaluru, Karnataka 560038",
    paymentMethod: "Domestic UPI",
    paymentStatus: "Paid",
    stage: "confirmed",
    courier: "Delhivery",
    awb: "DLV98412031",
    items: [{ name: "Block-print Dohar", variant: "Queen", qty: 1, price: 2499 }],
    total: 2499,
  },
  {
    id: "ord-1047",
    orderNumber: "#1047",
    placedAt: "11 Dec 2026, 5:42 PM",
    customerName: "Rohan Mehta",
    phone: "9820055512",
    email: "rohan.mehta@outlook.com",
    address: "18, Pali Hill, Bandra West, Mumbai, Maharashtra 400050",
    paymentMethod: "Cash on Delivery",
    paymentStatus: "COD",
    stage: "shipped",
    courier: "BlueDart",
    awb: "BD77120984",
    items: [{ name: "Mango Wood Tray", variant: "Medium (12\")", qty: 1, price: 1299 }],
    total: 1348,
  },
];

export function saveGuestOrder(slug: string, order: StorefrontOrderRecord) {
  try {
    const key = `storva_guest_orders_${slug}`;
    const existing = loadGuestOrders(slug);
    localStorage.setItem(key, JSON.stringify([order, ...existing].slice(0, 10)));
  } catch {
    /* ignore storage errors */
  }
}

export function loadGuestOrders(slug: string): StorefrontOrderRecord[] {
  try {
    const raw = localStorage.getItem(`storva_guest_orders_${slug}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StorefrontOrderRecord[]) : [];
  } catch {
    return [];
  }
}
