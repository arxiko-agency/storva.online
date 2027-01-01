import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  Search,
  ExternalLink,
  Copy,
  MailCheck,
  MailWarning,
  RefreshCw,
  PackageOpen,
  FileText,
  Truck,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  listOrders,
  markCodCollected,
  markOrderUpiPaid,
  reconcileOrderPayment,
  reconcilePendingPayments,
  refundOrder,
  resendOrderAlert,
  updateOrderStatus,
  updateOrderTrackingStage,
} from "@/lib/orders.functions";
import { getStoreSettings } from "@/lib/store.functions";
import {
  updateOrderShipping,
  createShiprocketShipment,
  syncShiprocketTracking,
  getShippingServicesStatus,
} from "@/lib/commerce.functions";
import { ShareKit } from "@/components/share-kit";
import {
  STATUS_LABELS,
  TRACKING_STAGE_LABELS,
  canOneTapShip,
  formatMoney,
  formatPaymentMethod,
  formatPaymentStatus,
  nextStatuses,
  type OrderStatus,
  type ShippingAddress,
} from "@/lib/order-rules";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import { isGatewayPaymentId } from "@/lib/order-rules";

type Order = Awaited<ReturnType<typeof listOrders>>[number];
type LiveState = "connecting" | "live" | "offline";
type OrderTab = "all" | "pending" | "shipped" | "delivered" | "cancelled";

const ORDER_TABS: { key: OrderTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
  { key: "cancelled", label: "Cancelled" },
];

export function statusVariant(status: string): "default" | "secondary" | "outline" | "destructive" {
  if (status === "pending") return "default";
  if (status === "cancelled") return "destructive";
  if (status === "delivered") return "outline";
  return "secondary";
}

export function paymentBadgeVariant(status: string): "default" | "secondary" | "outline" | "destructive" {
  if (status === "paid") return "default";
  if (status === "failed") return "destructive";
  if (status === "refunded") return "outline";
  return "secondary";
}

function statusPillClass(status: string): string {
  if (status === "delivered") return "sv-pill sv-pill-success";
  if (status === "cancelled") return "sv-pill sv-pill-danger";
  if (status === "pending" || status === "confirmed" || status === "packed") return "sv-pill sv-pill-warn";
  return "sv-pill sv-pill-neutral";
}

function paymentPillClass(status: string): string {
  if (status === "paid") return "sv-pill sv-pill-success";
  if (status === "failed") return "sv-pill sv-pill-danger";
  if (status === "pending") return "sv-pill sv-pill-warn";
  return "sv-pill sv-pill-neutral";
}

function matchesTab(status: string, tab: OrderTab): boolean {
  if (tab === "all") return true;
  if (tab === "pending") return status === "pending" || status === "confirmed" || status === "packed";
  return status === tab;
}

export function OrdersDashboard() {
  const list = useServerFn(listOrders);
  const settings = useServerFn(getStoreSettings);
  const setStatus = useServerFn(updateOrderStatus);
  const setTrackingStage = useServerFn(updateOrderTrackingStage);
  const resend = useServerFn(resendOrderAlert);
  const collectCod = useServerFn(markCodCollected);
  const verifyUpiPaid = useServerFn(markOrderUpiPaid);
  const issueRefund = useServerFn(refundOrder);
  const reconcileOne = useServerFn(reconcileOrderPayment);
  const reconcileAll = useServerFn(reconcilePendingPayments);
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => list() });
  const store = useQuery({ queryKey: ["store-settings"], queryFn: () => settings() });

  const [live, setLive] = useState<LiveState>("connecting");
  const [filter, setFilter] = useState<OrderTab>("all");
  const [paymentFilter, setPaymentFilter] = useState<
    "all" | "upi" | "international" | "paypal" | "cod" | "pending" | "failed" | "refunded"
  >("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmUpi, setConfirmUpi] = useState<Order | null>(null);
  const [bankChecked, setBankChecked] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  const linked = (useSearch({ strict: false }) as { order?: string }).order;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (linked && opened.current !== linked && orders.data?.some((o) => o.id === linked)) {
      opened.current = linked;
      setSelectedId(linked);
    }
  }, [linked, orders.data]);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled || !data.user) return;
      channel = supabase
        .channel(`orders-${data.user.id}-${Math.random().toString(36).slice(2)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders", filter: `owner_id=eq.${data.user.id}` },
          (payload) => {
            if (payload.eventType === "INSERT") {
              const row = payload.new as { id: string; order_number: number | null; customer_name: string };
              setFresh((prev) => new Set(prev).add(row.id));
              toast.success(`New order${row.order_number ? ` #${row.order_number}` : ""} from ${row.customer_name}`);
            }
            client.invalidateQueries({ queryKey: ["orders"] });
          },
        )
        .subscribe((status) =>
          setLive(
            status === "SUBSCRIBED"
              ? "live"
              : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED"
                ? "offline"
                : "connecting",
          ),
        );
    });
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [client]);

  const data = orders.data ?? [];
  const selected = data.find((o) => o.id === selectedId) ?? null;
  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todays = data.filter((o) => Date.parse(o.created_at) >= today.getTime());
    const collectedToday = todays
      .filter((o) => o.payment_status === "paid" || o.payment_status === "refunded")
      .reduce((sum, o) => sum + Math.max(0, Number(o.total) - Number(o.refunded_amount ?? 0)), 0);
    return {
      today: todays.filter((o) => o.payment_status !== "failed").length,
      revenue: collectedToday,
      pending: data.filter(
        (o) => o.status === "pending" && o.payment_status !== "failed" && !(o.payment_method !== "cod" && o.payment_status === "pending"),
      ).length,
      toShip: data.filter((o) => o.status === "confirmed" || o.status === "packed").length,
      pendingOnline: data.filter((o) => o.payment_method !== "cod" && o.payment_status === "pending").length,
    };
  }, [data]);

  const shown = data.filter((o) => {
    if (!matchesTab(o.status, filter)) return false;
    if (paymentFilter === "upi" && o.payment_method !== "upi") return false;
    if (paymentFilter === "international" && o.payment_method !== "international") return false;
    if (paymentFilter === "paypal" && o.payment_method !== "paypal") return false;
    if (paymentFilter === "cod" && o.payment_method !== "cod") return false;
    if (paymentFilter === "pending" && (o.payment_status !== "pending" || o.status === "cancelled")) return false;
    if (paymentFilter === "failed" && o.payment_status !== "failed") return false;
    if (paymentFilter === "refunded" && o.payment_status !== "refunded" && Number(o.refunded_amount ?? 0) <= 0) return false;
    if (
      search.trim() &&
      !`${o.order_number} ${o.customer_name} ${o.customer_phone ?? ""} ${o.customer_email ?? ""} ${o.razorpay_payment_id ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const shopUrl =
    store.data && typeof window !== "undefined"
      ? resolveStorefrontUrls({ slug: store.data.store_slug ?? "", origin: window.location.origin }).primaryUrl
      : "";

  async function changeStatus(order: Order, status: OrderStatus, reason?: string) {
    setBusy(status);
    try {
      const res = await setStatus({ data: { id: order.id, status, ...(reason ? { reason } : {}) } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["customers"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(
        res.autoRefundNote
          ? `Order #${order.order_number} cancelled. ${res.autoRefundNote}`
          : `Order #${order.order_number} marked ${STATUS_LABELS[status].toLowerCase()}.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update this order.");
    } finally {
      setBusy("");
      setConfirmCancel(false);
      setCancelReason("");
    }
  }

  async function advanceStage(order: Order, stage: "processing" | "out_for_delivery") {
    setBusy(stage);
    try {
      await setTrackingStage({ data: { id: order.id, stage } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      toast.success(`Order #${order.order_number} marked ${TRACKING_STAGE_LABELS[stage].label}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update order stage.");
    } finally {
      setBusy("");
    }
  }

  async function handleCollectCod(order: Order) {
    setBusy("cod");
    try {
      await collectCod({ data: { id: order.id } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`COD payment collected for order #${order.order_number}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not mark COD collected.");
    } finally {
      setBusy("");
    }
  }

  async function handleVerifyDirectUpi(order: Order) {
    setBusy("upi_paid");
    try {
      await verifyUpiPaid({ data: { id: order.id, utr: order.upi_reference ?? "", bankConfirmed: true } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`Order #${order.order_number} marked paid.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not mark UPI paid.");
    } finally {
      setBusy("");
    }
  }

  async function handleReconcile(order: Order) {
    setBusy("reconcile");
    try {
      const res = await reconcileOne({ data: { id: order.id } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`Reconciled with Razorpay (status: ${res.status}).`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reconciliation failed.");
    } finally {
      setBusy("");
    }
  }

  async function handleReconcileAll() {
    setBusy("reconcile_all");
    try {
      const res = await reconcileAll();
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`Checked ${res.checked} UPI order(s); ${res.updated} updated.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reconciliation failed.");
    } finally {
      setBusy("");
    }
  }

  async function handleRefund(order: Order) {
    const remaining = Math.max(0, Math.round((Number(order.total) - Number(order.refunded_amount ?? 0)) * 100) / 100);
    const amt = refundAmount.trim() ? Number(refundAmount) : remaining;
    if (!Number.isFinite(amt) || amt <= 0 || amt > remaining) {
      toast.error(`Enter a valid refund amount up to ${formatMoney(remaining)}.`);
      return;
    }
    setBusy("refund");
    try {
      const res = await issueRefund({
        data: {
          id: order.id,
          amount: amt,
          reason: refundReason.trim() || "Merchant refund",
          idempotencyKey: crypto.randomUUID(),
        },
      });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      setRefundOpen(false);
      setRefundAmount("");
      setRefundReason("");
      toast.success(res.status === "processed" ? "Refund processed." : "Refund initiated with Razorpay.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not process refund.");
    } finally {
      setBusy("");
    }
  }

  async function retryAlert(order: Order) {
    setBusy("alert");
    try {
      await resend({ data: { id: order.id } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      toast.success("Alert email sent.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the alert email.");
      await client.invalidateQueries({ queryKey: ["orders"] });
    } finally {
      setBusy("");
    }
  }

  if (orders.isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading orders">
        <div className="space-y-2">
          <div className="sv-skel h-7 w-40" />
          <div className="sv-skel h-4 w-56" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-stat space-y-2">
              <div className="sv-skel h-3 w-24" />
              <div className="sv-skel h-6 w-16" />
            </div>
          ))}
        </div>
        <div className="sv-card space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="sv-skel h-12 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (orders.error) {
    return (
      <div role="alert" className="sv-card mx-auto max-w-xl p-8 text-center">
        <p className="text-sm font-medium text-[#991B1B]">{orders.error.message}</p>
        <Button className="mt-4" variant="outline" onClick={() => orders.refetch()}>
          <RefreshCw className="size-4" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">Orders</h1>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E3E3] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#616161]"
              aria-live="polite"
            >
              <span
                className={`size-1.5 rounded-full ${
                  live === "live" ? "bg-[#0D6832]" : live === "offline" ? "bg-[#991B1B]" : "bg-[#8A8A8A]"
                }`}
              />
              {live === "live" ? "Live" : live === "offline" ? "Offline" : "Connecting"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {store.data && shopUrl && (
            <>
              <ShareKit shopUrl={shopUrl} storeName={store.data.store_name ?? "My shop"} slug={store.data.store_slug ?? "shop"} />
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] border-[#E3E3E3] bg-white text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[34px]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shopUrl);
                    toast.success("Shop link copied.");
                  } catch {
                    toast.error("Could not copy the link.");
                  }
                }}
              >
                <Copy className="size-3.5" />
                Copy link
              </Button>
              <Button
                size="sm"
                variant="outline"
                asChild
                className="min-h-[40px] border-[#E3E3E3] bg-white text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[34px]"
              >
                <a href={`/shop/${store.data.store_slug}?preview=1`} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" />
                  Open store
                </a>
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Summary Metrics */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Orders today", stats.today],
          ["Collected today", formatMoney(stats.revenue)],
          ["New to confirm", stats.pending],
          ["To pack or ship", stats.toShip],
        ].map(([label, value]) => (
          <div key={label as string} className="sv-stat">
            <p className="text-xs font-medium text-[#616161]">{label}</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-[#1A1A1A] sm:text-2xl">{value}</p>
          </div>
        ))}
      </section>

      {/* Main Orders Card with Underlined Filter Tabs + Search + Table/Cards */}
      <section className="sv-card !p-0 overflow-hidden">
        {/* Underlined Tabs */}
        <div className="sv-tabs-bar px-4 pt-2" role="tablist" aria-label="Filter orders by status">
          {ORDER_TABS.map((t) => {
            const count = data.filter((o) => matchesTab(o.status, t.key)).length;
            const active = filter === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(t.key)}
                className={`sv-tab-btn ${active ? "on" : ""}`}
              >
                <span>{t.label}</span>
                <span className="rounded-full bg-[#F1F2F4] px-1.5 py-0.5 text-[11px] font-medium text-[#616161]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Payment Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E3E3E3] bg-[#FFFFFF] px-4 py-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A8A8A]" />
            <Input
              aria-label="Search orders"
              placeholder="Search by #, name, phone or payment ID"
              className="h-10 border-[#E3E3E3] bg-white pl-9 text-sm text-[#1A1A1A] placeholder:text-[#8A8A8A] sm:h-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by payment"
              className="h-10 rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs font-medium text-[#1A1A1A] sm:h-9"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as typeof paymentFilter)}
            >
              <option value="all">All payments</option>
              <option value="upi">UPI</option>
              <option value="international">International Cards</option>
              <option value="paypal">PayPal</option>
              <option value="cod">Cash on delivery</option>
              <option value="pending">Pending payment</option>
              <option value="failed">Failed payments</option>
              <option value="refunded">Refunded</option>
            </select>

            {stats.pendingOnline > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={handleReconcileAll}
                className="min-h-[40px] border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[36px]"
              >
                {busy === "reconcile_all" ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                Reconcile ({stats.pendingOnline})
              </Button>
            )}
          </div>
        </div>

        {/* Empty / Filtered Empty / Table + Mobile Cards */}
        {!data.length ? (
          <div className="p-8 text-center">
            <div className="sv-empty-icon">
              <PackageOpen className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">No orders yet</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#616161]">
              Share your shop link with customers. Incoming UPI, card, and COD orders appear here.
            </p>
            <div className="mt-4">
              <Button asChild size="sm" className="bg-[#163832] text-white hover:bg-[#235347]">
                <Link to="/products">Add products</Link>
              </Button>
            </div>
          </div>
        ) : !shown.length ? (
          <div className="p-8 text-center">
            <div className="sv-empty-icon">
              <Search className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">No orders match this filter</p>
            <p className="mt-1 text-xs text-[#616161]">Try clearing your search or switching tabs.</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 border-[#E3E3E3] bg-white text-[#1A1A1A]"
              onClick={() => {
                setSearch("");
                setFilter("all");
                setPaymentFilter("all");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-xs font-medium text-[#616161]">
                    <th className="px-4 py-2.5">Order</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Payment</th>
                    <th className="px-4 py-2.5">Fulfillment</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E3E3]">
                  {shown.map((o) => {
                    const canFulfillPayment = o.payment_method === "cod" || o.payment_status === "paid";
                    const openDetails = () => {
                      setSelectedId(o.id);
                      setFresh((prev) => {
                        const n = new Set(prev);
                        n.delete(o.id);
                        return n;
                      });
                    };
                    return (
                      <tr
                        key={o.id}
                        className={`transition-colors hover:bg-[#F6F6F7] ${fresh.has(o.id) ? "bg-[#F6F6F7]" : "bg-white"}`}
                      >
                        <td className="px-4 py-3 font-medium text-[#1A1A1A]">
                          <button
                            type="button"
                            onClick={openDetails}
                            className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                          >
                            #{o.order_number ?? "—"}
                            {o.alert_error && <MailWarning className="size-3.5 text-[#991B1B]" aria-label="Alert email failed" />}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-[#616161]">
                          {new Date(o.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                        </td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={openDetails} className="text-left hover:underline">
                            <span className="block font-medium text-[#1A1A1A]">{o.customer_name}</span>
                            <span className="block text-xs text-[#616161]">
                              {o.quantity} item{o.quantity === 1 ? "" : "s"} · {formatPaymentMethod(o.payment_method)}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span className={paymentPillClass(o.payment_status)}>
                            {formatPaymentStatus(o.payment_method, o.payment_status)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={statusPillClass(o.status)}>
                            {TRACKING_STAGE_LABELS[o.tracking_stage]?.label ?? STATUS_LABELS[o.status as OrderStatus] ?? o.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-[#1A1A1A]">
                          {formatMoney(o.total)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canOneTapShip(o.status) && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={!!busy || !canFulfillPayment}
                                title={!canFulfillPayment ? "Verify payment first before shipping" : "Mark order as Sent / Shipped"}
                                onClick={() => void changeStatus(o, "shipped")}
                                className="h-8 bg-[#163832] px-2.5 text-xs text-white hover:bg-[#235347]"
                              >
                                {busy === "shipped" ? <Loader2 className="size-3.5 animate-spin" /> : <Truck className="size-3.5" />}
                                Mark as Sent
                              </Button>
                            )}
                            {o.status === "shipped" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!!busy}
                                onClick={() => void changeStatus(o, "delivered")}
                                className="h-8 border-[#E3E3E3] bg-white px-2.5 text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
                              >
                                <CheckCircle2 className="size-3.5" />
                                Mark Delivered
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards */}
            <ul className="divide-y divide-[#E3E3E3] md:hidden">
              {shown.map((o) => {
                const canFulfillPayment = o.payment_method === "cod" || o.payment_status === "paid";
                return (
                  <li
                    key={o.id}
                    className={`p-4 transition-colors ${fresh.has(o.id) ? "bg-[#F6F6F7]" : "bg-white"}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(o.id);
                        setFresh((prev) => {
                          const n = new Set(prev);
                          n.delete(o.id);
                          return n;
                        });
                      }}
                      className="block w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1A1A1A]">#{o.order_number ?? "—"}</span>
                        <span className="font-semibold tabular-nums text-[#1A1A1A]">{formatMoney(o.total)}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[#1A1A1A]">{o.customer_name}</p>
                      <p className="mt-0.5 text-xs text-[#616161]">
                        {new Date(o.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {o.quantity} item{o.quantity === 1 ? "" : "s"}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className={statusPillClass(o.status)}>
                          {TRACKING_STAGE_LABELS[o.tracking_stage]?.label ?? STATUS_LABELS[o.status as OrderStatus] ?? o.status}
                        </span>
                        <span className={paymentPillClass(o.payment_status)}>
                          {formatPaymentStatus(o.payment_method, o.payment_status)}
                        </span>
                      </div>
                    </button>
                    {(canOneTapShip(o.status) || o.status === "shipped") && (
                      <div className="mt-3 flex gap-2">
                        {canOneTapShip(o.status) && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!!busy || !canFulfillPayment}
                            onClick={() => void changeStatus(o, "shipped")}
                            className="min-h-[44px] flex-1 bg-[#163832] text-xs text-white hover:bg-[#235347]"
                          >
                            {busy === "shipped" ? <Loader2 className="size-3.5 animate-spin" /> : <Truck className="size-3.5" />}
                            Mark as Sent
                          </Button>
                        )}
                        {o.status === "shipped" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!!busy}
                            onClick={() => void changeStatus(o, "delivered")}
                            className="min-h-[44px] flex-1 border-[#E3E3E3] bg-white text-xs text-[#1A1A1A]"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Mark Delivered
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* Order Details Sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="w-full overflow-y-auto bg-white text-[#1A1A1A] sm:max-w-md">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="text-xl font-semibold text-[#1A1A1A]">Order #{selected.order_number}</SheetTitle>
                <SheetDescription className="text-[#616161]">
                  {new Date(selected.created_at).toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short" })}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className={statusPillClass(selected.status)}>
                  {TRACKING_STAGE_LABELS[selected.tracking_stage]?.label ?? STATUS_LABELS[selected.status as OrderStatus]}
                </span>
                <span className={paymentPillClass(selected.payment_status)}>
                  {formatPaymentMethod(selected.payment_method)} · {formatPaymentStatus(selected.payment_method, selected.payment_status)}
                </span>
              </div>
              {selected.cancel_reason && (
                <p className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  Cancellation reason: {selected.cancel_reason}
                </p>
              )}
              <div className="mt-4 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3 text-xs text-[#1A1A1A]">
                <p className="flex justify-between">
                  <span className="text-[#616161]">Method</span>
                  <span className="font-medium">{formatPaymentMethod(selected.payment_method)}</span>
                </p>
                <p className="mt-1.5 flex justify-between">
                  <span className="text-[#616161]">Payment status</span>
                  <span className="font-medium">{formatPaymentStatus(selected.payment_method, selected.payment_status)}</span>
                </p>
                {selected.paid_at && (
                  <p className="mt-1.5 flex justify-between">
                    <span className="text-[#616161]">Paid / collected at</span>
                    <span>{new Date(selected.paid_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                  </p>
                )}
                {selected.razorpay_order_id && (
                  <p className="mt-1.5 flex justify-between gap-2">
                    <span className="text-[#616161]">Gateway order</span>
                    <span className="truncate font-mono">{selected.razorpay_order_id}</span>
                  </p>
                )}
                {selected.razorpay_payment_id && (
                  <p className="mt-1.5 flex justify-between gap-2">
                    <span className="text-[#616161]">Payment / UTR ID</span>
                    <span className="truncate font-mono">{selected.razorpay_payment_id}</span>
                  </p>
                )}
                {selected.upi_reference && !selected.razorpay_payment_id && (
                  <p className="mt-1.5 flex justify-between gap-2">
                    <span className="text-[#616161]">Customer UTR ref</span>
                    <span className="truncate font-mono">{selected.upi_reference}</span>
                  </p>
                )}
                {Number(selected.refunded_amount ?? 0) > 0 && (
                  <p className="mt-1.5 flex justify-between font-medium text-[#991B1B]">
                    <span>Refunded</span>
                    <span>{formatMoney(selected.refunded_amount)}</span>
                  </p>
                )}
                {selected.payment_error && <p className="mt-2 text-[#991B1B]">Payment error: {selected.payment_error}</p>}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {canOneTapShip(selected.status) && selected.status !== "packed" && (
                  <Button
                    disabled={!!busy || (selected.payment_method !== "cod" && selected.payment_status !== "paid")}
                    onClick={() => void changeStatus(selected, "shipped")}
                  >
                    {busy === "shipped" ? <Loader2 className="animate-spin" /> : <Truck className="size-4" />}
                    Mark as Sent (Shipped)
                  </Button>
                )}
                {selected.status === "confirmed" && selected.tracking_stage === "confirmed" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => void advanceStage(selected, "processing")}>
                    {busy === "processing" && <Loader2 className="animate-spin" />}Mark Processing
                  </Button>
                )}
                {selected.status === "shipped" && selected.tracking_stage === "shipped" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => void advanceStage(selected, "out_for_delivery")}>
                    {busy === "out_for_delivery" && <Loader2 className="animate-spin" />}Mark Out for Delivery
                  </Button>
                )}
                {nextStatuses(selected.status).map((s) =>
                  s === "cancelled" ? (
                    <Button
                      key={s}
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => {
                        setCancelReason("");
                        setConfirmCancel(true);
                      }}
                    >
                      Cancel / Reject order
                    </Button>
                  ) : (
                    <Button
                      key={s}
                      disabled={!!busy || (selected.payment_method !== "cod" && selected.payment_status !== "paid")}
                      onClick={() => changeStatus(selected, s)}
                    >
                      {busy === s && <Loader2 className="animate-spin" />}
                      {s === "confirmed" ? "Confirm order" : `Mark ${STATUS_LABELS[s].toLowerCase()}`}
                    </Button>
                  ),
                )}
                {selected.payment_method === "cod" && selected.payment_status === "pending" && selected.status !== "cancelled" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => handleCollectCod(selected)}>
                    {busy === "cod" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Mark COD collected
                  </Button>
                )}
                {selected.payment_method === "upi" && selected.payment_status === "pending" && selected.status !== "cancelled" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => { setBankChecked(false); setConfirmUpi(selected); }}>
                    {busy === "upi_paid" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Check bank &amp; mark paid
                  </Button>
                )}
                {selected.payment_method !== "cod" && (selected.razorpay_order_id || isGatewayPaymentId(selected.razorpay_payment_id)) && (
                  <Button variant="outline" disabled={!!busy} onClick={() => handleReconcile(selected)}>
                    {busy === "reconcile" ? <Loader2 className="animate-spin" /> : <ShieldCheck />}Reconcile payment
                  </Button>
                )}
                {selected.payment_status === "paid" && (selected.payment_method === "cod" || isGatewayPaymentId(selected.razorpay_payment_id)) && Number(selected.total) - Number(selected.refunded_amount ?? 0) > 0 && (
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => {
                      setRefundAmount(
                        String(Math.max(0, Math.round((Number(selected.total) - Number(selected.refunded_amount ?? 0)) * 100) / 100)),
                      );
                      setRefundReason("");
                      setRefundOpen(true);
                    }}
                  >
                    <RotateCcw />Issue refund
                  </Button>
                )}
              </div>

              {selected.order_refunds && selected.order_refunds.length > 0 && (
                <div className="mt-4 rounded-lg border border-[#E3E3E3] p-3 text-xs">
                  <p className="font-semibold text-[#1A1A1A]">Refund history</p>
                  <ul className="mt-2 divide-y divide-[#E3E3E3]">
                    {selected.order_refunds.map((r) => (
                      <li key={r.id} className="py-1.5">
                        <div className="flex justify-between font-medium">
                          <span>
                            {formatMoney(r.amount)} · {r.status}
                          </span>
                          <span className="text-[#616161]">{r.source}</span>
                        </div>
                        {r.razorpay_refund_id && <p className="font-mono text-[#616161]">{r.razorpay_refund_id}</p>}
                        {r.reason && <p className="text-[#616161]">{r.reason}</p>}
                        {r.error && <p className="text-[#991B1B]">{r.error}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Items</h3>
              <ul className="mt-2 divide-y divide-[#E3E3E3] text-sm">
                {selected.order_items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 py-2">
                    <span>
                      {i.quantity} × {i.title}
                      <span className="block text-xs text-[#616161]">{formatMoney(i.unit_price)} each</span>
                    </span>
                    <span className="font-medium">{formatMoney(i.line_total)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 grid gap-1 border-t border-[#E3E3E3] pt-2 text-sm">
                <p className="flex justify-between">
                  <span className="text-[#616161]">Items</span>
                  <span>{formatMoney(selected.subtotal)}</span>
                </p>
                {selected.gst_applied && Number(selected.tax_total) > 0 && (
                  <p className="flex justify-between text-[#616161]">
                    <span>
                      {selected.prices_include_gst ? "Includes GST" : "GST"}{" "}
                      {Number(selected.igst) > 0 ? "(IGST)" : "(CGST + SGST)"}
                    </span>
                    <span>{formatMoney(selected.tax_total)}</span>
                  </p>
                )}
                <p className="flex justify-between">
                  <span className="text-[#616161]">Delivery</span>
                  <span>{Number(selected.shipping_fee) > 0 ? formatMoney(selected.shipping_fee) : "Free"}</span>
                </p>
                {Number(selected.cod_fee) > 0 && (
                  <p className="flex justify-between">
                    <span className="text-[#616161]">COD fee</span>
                    <span>{formatMoney(selected.cod_fee)}</span>
                  </p>
                )}
                <p className="flex justify-between font-semibold">
                  <span>Total</span>
                  <span>{formatMoney(selected.total)}</span>
                </p>
              </div>
              <div className="mt-4">
                {selected.invoice_number ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/invoice/$orderId" params={{ orderId: selected.id }}>
                      <FileText />Invoice {selected.invoice_number}
                    </Link>
                  </Button>
                ) : (
                  <p className="text-xs text-[#616161]">An invoice number is issued when you confirm the order.</p>
                )}
              </div>
              {selected.status !== "cancelled" && (
                <TrackingForm key={selected.id} order={selected} onSaved={() => client.invalidateQueries({ queryKey: ["orders"] })} />
              )}
              <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Customer</h3>
              <p className="mt-2 text-sm">
                {selected.customer_name}
                <br />
                {selected.customer_phone && (
                  <a className="text-[#1A1A1A] underline-offset-4 hover:underline" href={`tel:+91${selected.customer_phone}`}>
                    +91 {selected.customer_phone}
                  </a>
                )}
                {selected.customer_email && (
                  <>
                    <br />
                    <a className="text-[#1A1A1A] underline-offset-4 hover:underline" href={`mailto:${selected.customer_email}`}>
                      {selected.customer_email}
                    </a>
                  </>
                )}
              </p>
              {selected.shipping_address && <AddressBlock value={selected.shipping_address} />}
              {selected.notes && (
                <>
                  <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Notes from customer</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-[#616161]">{selected.notes}</p>
                </>
              )}
              <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Email alert</h3>
              {selected.alert_sent_at ? (
                <p className="mt-2 flex items-center gap-2 text-sm text-[#616161]">
                  <MailCheck className="size-4 text-[#0D6832]" />
                  Sent {new Date(selected.alert_sent_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </p>
              ) : (
                <div className="mt-2 text-sm">
                  <p className="flex items-start gap-2 text-[#616161]">
                    <MailWarning className="mt-0.5 size-4 shrink-0 text-[#991B1B]" />
                    {selected.alert_error ?? "Not sent (alerts may be switched off)."}
                  </p>
                  <Button className="mt-2" size="sm" variant="outline" disabled={!!busy} onClick={() => retryAlert(selected)}>
                    {busy === "alert" ? <Loader2 className="animate-spin" /> : <RefreshCw />}Send alert now
                  </Button>
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!confirmUpi} onOpenChange={(open) => !open && setConfirmUpi(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Did the money reach your bank?</AlertDialogTitle>
            <AlertDialogDescription>
              Open your bank or UPI app and find a credit of {formatMoney(confirmUpi?.total ?? 0)} for order #{confirmUpi?.order_number}.
              A UTR number or screenshot from the customer is not proof. Do not dispatch until you see the money.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={bankChecked} onChange={(e) => setBankChecked(e.target.checked)} />
            <span>I checked my own account and received this amount.</span>
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction
              disabled={!bankChecked || !!busy}
              onClick={() => {
                const order = confirmUpi;
                setConfirmUpi(null);
                if (order) void handleVerifyDirectUpi(order);
              }}
            >
              Mark as paid
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel order #{selected?.order_number}?</AlertDialogTitle>
            <AlertDialogDescription>
              The items go back into stock.
              {selected && selected.payment_method !== "cod" && selected.payment_status === "paid"
                ? isGatewayPaymentId(selected.razorpay_payment_id)
                  ? " A full Razorpay refund will also be requested."
                  : " No automatic refund happens. Refund the customer from your bank or UPI app."
                : ""}{" "}
              This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="grid gap-1.5 text-sm">
            <span>Cancellation reason (visible to customer)</span>
            <Input
              maxLength={200}
              placeholder="e.g. Out of stock / Customer requested cancellation"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Keep order</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                if (selected) changeStatus(selected, "cancelled", cancelReason.trim() || "Cancelled by seller");
              }}
            >
              {busy === "cancelled" && <Loader2 className="animate-spin" />}Cancel order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={refundOpen} onOpenChange={setRefundOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Refund order #{selected?.order_number}</AlertDialogTitle>
            <AlertDialogDescription>
              {selected?.payment_method === "upi"
                ? "This issues a real Razorpay refund back to the customer's UPI account."
                : "Record a refund issued for this collected COD order."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-3 py-2">
            <label className="grid gap-1 text-sm">
              Amount (₹)
              <Input type="number" step="0.01" min="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Reason
              <Input
                maxLength={200}
                placeholder="e.g. Returned item or out of stock"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Close</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                if (selected) void handleRefund(selected);
              }}
            >
              {busy === "refund" && <Loader2 className="animate-spin" />}Confirm refund
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TrackingForm({ order, onSaved }: { order: Order; onSaved: () => void }) {
  const save = useServerFn(updateOrderShipping);
  const shiprocket = useServerFn(createShiprocketShipment);
  const syncShiprocket = useServerFn(syncShiprocketTracking);
  const getStatus = useServerFn(getShippingServicesStatus);
  const { data: shippingServices } = useQuery({ queryKey: ["shipping-services"], queryFn: () => getStatus() });
  const [courier, setCourier] = useState(order.courier ?? "");
  const [number, setNumber] = useState(order.tracking_number ?? "");
  const [url, setUrl] = useState(order.tracking_url ?? "");
  const [busy, setBusy] = useState(false);
  const [shipBusy, setShipBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    setCourier(order.courier ?? "");
    setNumber(order.tracking_number ?? "");
    setUrl(order.tracking_url ?? "");
  }, [order]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await save({ data: { id: order.id, courier, trackingNumber: number, trackingUrl: url } });
      onSaved();
      toast.success("Tracking saved. It's included in the 'shipped' message to the customer.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save tracking.");
    } finally {
      setBusy(false);
    }
  }

  async function handleShiprocketShip() {
    setShipBusy(true);
    try {
      const res = await shiprocket({ data: { orderId: order.id } });
      setCourier(res.courier);
      setNumber(res.trackingNumber);
      setUrl(res.trackingUrl);
      onSaved();
      toast.success(`Shipment created with ${res.courier}. AWB: ${res.trackingNumber}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Shiprocket shipment creation failed.");
    } finally {
      setShipBusy(false);
    }
  }

  async function handleSyncTracking() {
    if (!order.tracking_number) return;
    setSyncBusy(true);
    try {
      const res = await syncShiprocket({ data: { orderId: order.id } });
      onSaved();
      toast.success(`Status: ${res.currentStatus}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sync tracking status.");
    } finally {
      setSyncBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 grid gap-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1A1A1A]">
          <Truck className="size-4" />
          Courier &amp; tracking
        </h3>
        {shippingServices?.shiprocketConfigured && (
          <span className="text-[11px] font-medium text-[#0D6832]">Shiprocket connected</span>
        )}
      </div>

      {shippingServices?.shiprocketConfigured && (
        <div className="flex flex-wrap gap-2 py-1">
          <Button type="button" size="sm" variant="outline" disabled={shipBusy || syncBusy} onClick={handleShiprocketShip}>
            {shipBusy ? <Loader2 className="animate-spin" /> : <Truck className="size-3.5" />}
            Auto-ship with Shiprocket
          </Button>
          {number && (
            <Button type="button" size="sm" variant="outline" disabled={syncBusy || shipBusy} onClick={handleSyncTracking}>
              {syncBusy ? <Loader2 className="animate-spin" /> : <RefreshCw className="size-3.5" />}
              Sync tracking
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Input
          aria-label="Courier"
          placeholder="Courier (e.g. India Post, BlueDart)"
          maxLength={60}
          value={courier}
          onChange={(e) => setCourier(e.target.value)}
        />
        <Input
          aria-label="Tracking number"
          placeholder="Tracking / AWB number"
          maxLength={60}
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
      </div>
      <Input
        aria-label="Tracking link"
        placeholder="https://… (optional)"
        maxLength={300}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <Button type="submit" size="sm" variant="outline" disabled={busy} className="justify-self-start">
        {busy && <Loader2 className="animate-spin" />}Save tracking
      </Button>
    </form>
  );
}

export function AddressBlock({ value }: { value: unknown }) {
  const a = (value ?? {}) as ShippingAddress;
  return (
    <>
      <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Deliver to</h3>
      <p className="mt-2 text-sm text-[#616161]">
        {a.line1}
        {a.line2 ? (
          <>
            <br />
            {a.line2}
          </>
        ) : null}
        <br />
        {a.city}, {a.state} {a.pincode}
      </p>
    </>
  );
}
