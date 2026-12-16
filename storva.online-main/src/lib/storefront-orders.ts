import { useCallback, useEffect, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import {
  formatPaymentMethod,
  formatPaymentStatus,
  TRACKING_STAGE_LABELS,
  TRACKING_TIMELINE_STEPS as TIMELINE_STAGES,
  type TrackingStage,
} from "@/lib/order-rules";
import {
  cancelCustomerOrder,
  refreshGuestOrders,
  type CustomerStoreOrder,
} from "@/lib/store.functions";

export type { TrackingStage };

export const TRACKING_TIMELINE_STEPS = TIMELINE_STAGES.map((stage) => ({
  stage,
  label: TRACKING_STAGE_LABELS[stage].label,
  description: TRACKING_STAGE_LABELS[stage].description,
}));

export type StorefrontOrderRecord = {
  id: string;
  orderNumber: string;
  placedAt: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  paymentMethod: string;
  paymentStatus: "Paid" | "Pending" | "COD" | "Failed" | "Refunded";
  paymentStatusLabel: string;
  stage: TrackingStage;
  courier?: string;
  awb?: string;
  trackingUrl?: string;
  trackingToken?: string;
  utrReference?: string;
  cancelReason?: string;
  items: { name: string; variant?: string; qty: number; price: number }[];
  total: number;
};

const METHOD_LABEL: Record<string, string> = {
  cod: "Cash on Delivery",
  upi: "Domestic UPI",
  bank_transfer: "Bank transfer",
  international: "International Cards",
  paypal: "PayPal",
};

export function toStorefrontOrder(o: CustomerStoreOrder, email = ""): StorefrontOrderRecord {
  const d = o.delivery;
  const method = METHOD_LABEL[o.paymentMethod] ?? formatPaymentMethod(o.paymentMethod);
  const ps = (o.paymentStatus ?? "pending").toLowerCase();
  const paymentStatus: StorefrontOrderRecord["paymentStatus"] =
    ps === "paid"
      ? "Paid"
      : ps === "failed"
        ? "Failed"
        : ps === "refunded"
          ? "Refunded"
          : o.paymentMethod === "cod"
            ? "COD"
            : "Pending";
  return {
    id: o.id,
    orderNumber: `#${o.orderNumber}`,
    placedAt: new Date(o.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
    customerName: d?.name ?? "",
    phone: d?.phone ?? "",
    email,
    address: [d?.line1, d?.line2, d?.city, [d?.state, d?.pincode].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", "),
    paymentMethod: method,
    paymentStatus,
    paymentStatusLabel: formatPaymentStatus(o.paymentMethod, o.paymentStatus),
    stage: o.trackingStage,
    ...(o.courier ? { courier: o.courier } : {}),
    ...(o.trackingNumber ? { awb: o.trackingNumber } : {}),
    ...(o.trackingUrl ? { trackingUrl: o.trackingUrl } : {}),
    ...(o.trackingToken ? { trackingToken: o.trackingToken } : {}),
    ...(o.utrReference ? { utrReference: o.utrReference } : {}),
    ...(o.cancelReason ? { cancelReason: o.cancelReason } : {}),
    items: o.items.map((i) => ({ name: i.title, qty: i.quantity, price: i.quantity > 0 ? i.total / i.quantity : i.total })),
    total: o.total,
  };
}

/* Orders placed from this browser: only an id + phone is kept; details are always re-read from the server. */
type GuestRef = { orderId: string; phone: string };
const refsKey = (slug: string) => `storva_guest_order_refs_${slug.toLowerCase()}`;

export function loadGuestRefs(slug: string): GuestRef[] {
  try {
    const raw = localStorage.getItem(refsKey(slug));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as GuestRef[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestRef(slug: string, ref: GuestRef) {
  try {
    const next = [ref, ...loadGuestRefs(slug).filter((r) => r.orderId !== ref.orderId)].slice(0, 10);
    localStorage.setItem(refsKey(slug), JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

/** Live status of the orders placed from this device. */
export function useGuestOrders(slug: string) {
  const [orders, setOrders] = useState<StorefrontOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    const refs = loadGuestRefs(slug);
    if (refs.length === 0) {
      setOrders([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await refreshGuestOrders({ data: { slug, refs } });
      setOrders(rows.map((r) => toStorefrontOrder(r)));
    } catch {
      /* keep what we have */
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { orders, loading, refresh };
}

/** Cancels an order for the signed-in customer. Guests must contact the seller. */
export async function cancelOrderAsCustomer(slug: string, orderId: string, reason: string) {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Sign in with the account you used at checkout to cancel, or contact the seller.");
  await cancelCustomerOrder({ data: { slug, accessToken, orderId, reason } });
}
