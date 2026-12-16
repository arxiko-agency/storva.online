import { supabase } from "@/integrations/supabase/client";
import type { Order, Product } from "@/lib/commerce";

const hasSupabaseEnv = Boolean(
  import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
);

export const DEMO_PRODUCTS: Product[] = [
  { id: "11111111-1111-4111-8111-111111111101", name: "Block-print Dohar", price: 2499, stock: 14, category: "Textiles", gst: "12", active: true, tone: "bg-forest-soft" },
  { id: "11111111-1111-4111-8111-111111111102", name: "Brass Diya Set", price: 899, stock: 8, category: "Brassware", gst: "12", active: true, tone: "bg-warning-soft" },
  { id: "11111111-1111-4111-8111-111111111103", name: "Mango Wood Tray", price: 1299, stock: 19, category: "Woodwork", gst: "12", active: true, tone: "bg-secondary" },
  { id: "11111111-1111-4111-8111-111111111104", name: "Sandalwood Candle", price: 549, stock: 4, category: "Home scent", gst: "18", active: true, tone: "bg-accent" },
  { id: "11111111-1111-4111-8111-111111111105", name: "Terracotta Planter", price: 749, stock: 6, category: "Pottery", gst: "12", active: true, tone: "bg-muted" },
  { id: "11111111-1111-4111-8111-111111111106", name: "Brass Urli Bowl", price: 1899, stock: 11, category: "Brassware", gst: "12", active: true, tone: "bg-warning-soft" },
  { id: "11111111-1111-4111-8111-111111111107", name: "Handloom Cushion Cover", price: 699, stock: 22, category: "Textiles", gst: "5", active: true, tone: "bg-forest-soft" },
  { id: "11111111-1111-4111-8111-111111111108", name: "Cedar & Vetiver Mist", price: 799, stock: 0, category: "Home scent", gst: "18", active: false, tone: "bg-secondary" },
];

export const DEMO_ORDERS: Order[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    number: "#1048",
    customer: "Ananya Iyer",
    phone: "+91 98450 12345",
    address: "14, 3rd Cross, Indiranagar",
    city: "Bengaluru, Karnataka 560038",
    items: [
      { name: "Block-print Dohar", qty: 1, price: 2499 },
      { name: "Brass Diya Set", qty: 1, price: 899 },
    ],
    payment: "UPI",
    status: "Paid",
    date: "11 Dec, 2:14 pm",
    awb: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    number: "#1047",
    customer: "Rohan Mehta",
    phone: "+91 98200 55512",
    address: "204 Sea Breeze, Bandra West",
    city: "Mumbai, Maharashtra 400050",
    items: [{ name: "Mango Wood Tray", qty: 1, price: 1299 }],
    payment: "COD",
    status: "Pending",
    date: "11 Dec, 11:40 am",
    awb: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    number: "#1046",
    customer: "Fatima Sheikh",
    phone: "+91 99000 31876",
    address: "8-2-293, Jubilee Hills",
    city: "Hyderabad, Telangana 500033",
    items: [{ name: "Sandalwood Candle", qty: 2, price: 549 }],
    payment: "Razorpay",
    status: "Shipped",
    date: "10 Dec, 6:22 pm",
    awb: "SR492817",
  },
  {
    id: "22222222-2222-4222-8222-222222222204",
    number: "#1045",
    customer: "Karthik Reddy",
    phone: "+91 90030 44190",
    address: "22 Cathedral Road, Gopalapuram",
    city: "Chennai, Tamil Nadu 600086",
    items: [{ name: "Terracotta Planter", qty: 1, price: 749 }],
    payment: "UPI",
    status: "Delivered",
    date: "08 Dec, 4:05 pm",
    awb: "SR481904",
  },
  {
    id: "22222222-2222-4222-8222-222222222205",
    number: "#1044",
    customer: "Vikram Joshi",
    phone: "+91 98140 77231",
    address: "19 MI Road, C-Scheme",
    city: "Jaipur, Rajasthan 302001",
    items: [{ name: "Brass Urli Bowl", qty: 1, price: 1899 }],
    payment: "COD",
    status: "Cancelled",
    date: "06 Dec, 1:18 pm",
    awb: null,
  },
];

export const DEMO_PROFILE = {
  display_name: "Field & Hearth",
  avatar_url: "",
};

export async function hasAuthSession(): Promise<boolean> {
  if (typeof window === "undefined" || !hasSupabaseEnv) return false;
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}

export async function loadProductsWithFallback(fetcher: () => Promise<Product[]>): Promise<Product[]> {
  if (!(await hasAuthSession())) return DEMO_PRODUCTS;
  try {
    return await fetcher();
  } catch {
    return DEMO_PRODUCTS;
  }
}

export async function loadOrdersWithFallback(fetcher: () => Promise<Order[]>): Promise<Order[]> {
  if (!(await hasAuthSession())) return DEMO_ORDERS;
  try {
    return await fetcher();
  } catch {
    return DEMO_ORDERS;
  }
}

export async function loadProfileWithFallback(
  fetcher: () => Promise<{ display_name: string; avatar_url: string }>,
): Promise<{ display_name: string; avatar_url: string }> {
  if (!(await hasAuthSession())) return DEMO_PROFILE;
  try {
    return await fetcher();
  } catch {
    return DEMO_PROFILE;
  }
}
