import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, ExternalLink, Copy, MailCheck, MailWarning, RefreshCw, Radio, PackageOpen, FileText, Truck, CheckCircle2, RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { listOrders, markCodCollected, reconcileOrderPayment, reconcilePendingPayments, refundOrder, resendOrderAlert, updateOrderStatus, updateOrderTrackingStage } from "@/lib/orders.functions";
import { getStoreSettings } from "@/lib/store.functions";
import { updateOrderShipping, createShiprocketShipment, syncShiprocketTracking, getShippingServicesStatus } from "@/lib/commerce.functions";
import { ShareKit } from "@/components/share-kit";
import { ORDER_STATUSES, STATUS_LABELS, TRACKING_STAGE_LABELS, formatMoney, formatPaymentMethod, formatPaymentStatus, nextStatuses, type OrderStatus, type ShippingAddress } from "@/lib/order-rules";
import { resolveStorefrontUrls } from "@/lib/domain-rules";

type Order = Awaited<ReturnType<typeof listOrders>>[number];
type LiveState = "connecting" | "live" | "offline";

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

export function OrdersDashboard() {
  const list = useServerFn(listOrders), settings = useServerFn(getStoreSettings), setStatus = useServerFn(updateOrderStatus), setTrackingStage = useServerFn(updateOrderTrackingStage), resend = useServerFn(resendOrderAlert);
  const collectCod = useServerFn(markCodCollected), issueRefund = useServerFn(refundOrder), reconcileOne = useServerFn(reconcileOrderPayment), reconcileAll = useServerFn(reconcilePendingPayments);
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => list() });
  const store = useQuery({ queryKey: ["store-settings"], queryFn: () => settings() });
  const [live, setLive] = useState<LiveState>("connecting");
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [paymentFilter, setPaymentFilter] = useState<"all" | "upi" | "international" | "paypal" | "cod" | "pending" | "failed" | "refunded">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  // Direct link from the alert email: /orders?order=<id> opens that order's details once the list has loaded.
  const linked = (useSearch({ strict: false }) as { order?: string }).order;
  const opened = useRef<string | null>(null);
  useEffect(() => { if (linked && opened.current !== linked && orders.data?.some(o => o.id === linked)) { opened.current = linked; setSelectedId(linked); } }, [linked, orders.data]);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled || !data.user) return;
      channel = supabase
        .channel(`orders-${data.user.id}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `owner_id=eq.${data.user.id}` }, payload => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as { id: string; order_number: number | null; customer_name: string };
            setFresh(prev => new Set(prev).add(row.id));
            toast.success(`New order${row.order_number ? ` #${row.order_number}` : ""} from ${row.customer_name}`);
          }
          client.invalidateQueries({ queryKey: ["orders"] });
        })
        .subscribe(status => setLive(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" ? "offline" : "connecting"));
    });
    return () => { cancelled = true; if (channel) supabase.removeChannel(channel); };
  }, [client]);

  const data = orders.data ?? [];
  const selected = data.find(o => o.id === selectedId) ?? null;
  const stats = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todays = data.filter(o => Date.parse(o.created_at) >= today.getTime());
    const collectedToday = todays
      .filter(o => o.payment_status === "paid" || o.payment_status === "refunded")
      .reduce((sum, o) => sum + Math.max(0, Number(o.total) - Number(o.refunded_amount ?? 0)), 0);
    return {
      today: todays.filter(o => o.payment_status !== "failed").length,
      revenue: collectedToday,
      pending: data.filter(o => o.status === "pending" && o.payment_status !== "failed" && !(o.payment_method !== "cod" && o.payment_status === "pending")).length,
      toShip: data.filter(o => o.status === "confirmed" || o.status === "packed").length,
      pendingOnline: data.filter(o => o.payment_method !== "cod" && o.payment_status === "pending").length,
    };
  }, [data]);
  const shown = data.filter(o => {
    if (filter !== "all" && o.status !== filter) return false;
    if (paymentFilter === "upi" && o.payment_method !== "upi") return false;
    if (paymentFilter === "international" && o.payment_method !== "international") return false;
    if (paymentFilter === "paypal" && o.payment_method !== "paypal") return false;
    if (paymentFilter === "cod" && o.payment_method !== "cod") return false;
    if (paymentFilter === "pending" && (o.payment_status !== "pending" || o.status === "cancelled")) return false;
    if (paymentFilter === "failed" && o.payment_status !== "failed") return false;
    if (paymentFilter === "refunded" && o.payment_status !== "refunded" && Number(o.refunded_amount ?? 0) <= 0) return false;
    if (search.trim() && !`${o.order_number} ${o.customer_name} ${o.customer_phone ?? ""} ${o.customer_email ?? ""} ${o.razorpay_payment_id ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });
  const shopUrl = store.data && typeof window !== "undefined"
    ? resolveStorefrontUrls({ slug: store.data.store_slug ?? "", origin: window.location.origin }).primaryUrl
    : "";

  async function changeStatus(order: Order, status: OrderStatus, reason?: string) {
    setBusy(status);
    try {
      const res = await setStatus({ data: { id: order.id, status, ...(reason ? { reason } : {}) } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["customers"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(res.autoRefundNote ? `Order #${order.order_number} cancelled. ${res.autoRefundNote}` : `Order #${order.order_number} marked ${STATUS_LABELS[status].toLowerCase()}.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not update this order."); }
    finally { setBusy(""); setConfirmCancel(false); setCancelReason(""); }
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
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not mark COD collected."); }
    finally { setBusy(""); }
  }
  async function handleReconcile(order: Order) {
    setBusy("reconcile");
    try {
      const res = await reconcileOne({ data: { id: order.id } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`Reconciled with Razorpay (status: ${res.status}).`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Reconciliation failed."); }
    finally { setBusy(""); }
  }
  async function handleReconcileAll() {
    setBusy("reconcile_all");
    try {
      const res = await reconcileAll();
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      toast.success(`Checked ${res.checked} UPI order(s); ${res.updated} updated.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Reconciliation failed."); }
    finally { setBusy(""); }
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
      const res = await issueRefund({ data: { id: order.id, amount: amt, reason: refundReason.trim() || "Merchant refund", idempotencyKey: crypto.randomUUID() } });
      await client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["analytics"] });
      setRefundOpen(false); setRefundAmount(""); setRefundReason("");
      toast.success(res.status === "processed" ? "Refund processed." : "Refund initiated with Razorpay.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not process refund."); }
    finally { setBusy(""); }
  }
  async function retryAlert(order: Order) {
    setBusy("alert");
    try { await resend({ data: { id: order.id } }); await client.invalidateQueries({ queryKey: ["orders"] }); toast.success("Alert email sent."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the alert email."); await client.invalidateQueries({ queryKey: ["orders"] }); }
    finally { setBusy(""); }
  }

  if (orders.isPending) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8" aria-busy="true" aria-label="Loading orders">
        <div className="space-y-2">
          <div className="sv-skel h-4 w-24" />
          <div className="sv-skel h-8 w-56" />
        </div>
        <div className="sv-skel mt-6 h-16 w-full rounded-2xl" />
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-card space-y-2.5">
              <div className="sv-skel h-3 w-28" />
              <div className="sv-skel h-7 w-20" />
            </div>
          ))}
        </div>
        <div className="mt-6 space-y-2.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="sv-skel h-16 w-full rounded-2xl" />
          ))}
        </div>
      </main>
    );
  }
  if (orders.error) return <div role="alert" className="mx-auto max-w-xl p-10 text-center"><p className="text-red-300">{orders.error.message}</p><Button className="mt-4" variant="outline" onClick={() => orders.refetch()}><RefreshCw />Try again</Button></div>;

  return <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold tracking-widest text-[#8EB69B]">ORDERS</p><h1 className="font-display text-3xl font-semibold text-white">Order management</h1></div>
      <span className="inline-flex items-center gap-2 rounded-full border border-[#8EB69B]/20 bg-[#0B2B26]/70 px-3 py-1 text-xs text-[#DAF1DE]" aria-live="polite"><Radio className={`size-3.5 ${live === "live" ? "text-[#8EB69B]" : live === "offline" ? "text-red-300" : "text-[#8EB69B]/60"}`} />{live === "live" ? "Live — new orders appear instantly" : live === "offline" ? "Live updates disconnected" : "Connecting…"}</span>
    </div>

    {store.data && <section className="sv-card mt-6 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><p className="text-xs text-[#8EB69B]">Your shop page</p><p className="truncate font-medium text-white">{shopUrl}</p></div>
      <div className="flex flex-wrap gap-2">{shopUrl && <ShareKit shopUrl={shopUrl} storeName={store.data.store_name ?? "My shop"} slug={store.data.store_slug ?? "shop"} />}<Button variant="outline" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(shopUrl); toast.success("Shop link copied."); } catch { toast.error("Could not copy the link."); } }}><Copy />Copy</Button><Button size="sm" asChild><a href={`/shop/${store.data.store_slug}`} target="_blank" rel="noreferrer"><ExternalLink />Open shop</a></Button></div>
    </section>}

    <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{[["Orders today", stats.today], ["Collected revenue today", formatMoney(stats.revenue)], ["New — need confirming", stats.pending], ["To pack or ship", stats.toShip]].map(([label, value]) => <div key={label as string} className="sv-card transition-transform hover:-translate-y-0.5"><p className="text-xs text-[#8EB69B]">{label}</p><p className="mt-1.5 text-2xl font-bold text-white">{value}</p></div>)}</section>

    <div className="mt-8 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8EB69B]" /><Input aria-label="Search orders" placeholder="Search by #, name, phone or payment ID" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">{(["all", ...ORDER_STATUSES] as const).map(s => <Button key={s} size="sm" variant={filter === s ? "default" : "ghost"} onClick={() => setFilter(s)}>{s === "all" ? "All" : STATUS_LABELS[s]}<span className="text-xs opacity-70">{s === "all" ? data.length : data.filter(o => o.status === s).length}</span></Button>)}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <select aria-label="Filter by payment" className="h-8 rounded-lg border border-[#8EB69B]/25 bg-[#0B2B26] px-2.5 text-xs text-white" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value as typeof paymentFilter)}>
          <option value="all">All payments</option>
          <option value="upi">UPI</option>
          <option value="international">International Cards</option>
          <option value="paypal">PayPal</option>
          <option value="cod">Cash on delivery</option>
          <option value="pending">Pending payment</option>
          <option value="failed">Failed payments</option>
          <option value="refunded">Refunded</option>
        </select>
        {stats.pendingOnline > 0 && <Button size="sm" variant="outline" disabled={!!busy} onClick={handleReconcileAll}>{busy === "reconcile_all" ? <Loader2 className="animate-spin" /> : <RefreshCw />}Reconcile {stats.pendingOnline} pending online</Button>}
      </div>
    </div>

    {!data.length ? (
      <div className="sv-empty-box mt-6">
        <div className="sv-empty-icon">
          <PackageOpen className="size-6" />
        </div>
        <p className="text-base font-semibold text-white">No orders yet</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#8EB69B]">
          Share your shop link with customers. Incoming UPI, card, and COD orders appear here live in real time.
        </p>
        <div className="mt-5 flex justify-center">
          <Button variant="outline" asChild><Link to="/products">Add products</Link></Button>
        </div>
      </div>
    )
      : !shown.length ? (
        <div className="sv-empty-box mt-6 py-8">
          <div className="sv-empty-icon !size-11">
            <Search className="size-5" />
          </div>
          <p className="text-sm font-semibold text-white">No orders match this filter</p>
          <p className="mt-1 text-xs text-[#8EB69B]">Try clearing your search query or switching order status.</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => { setSearch(""); setFilter("all"); setPaymentFilter("all"); }}>Reset filters</Button>
        </div>
      )
      : <ul className="mt-4 divide-y divide-[#8EB69B]/15 overflow-hidden rounded-2xl border border-[#8EB69B]/20 bg-gradient-to-br from-[#163832]/55 to-[#0B2B26]/80 backdrop-blur-md">{shown.map(o => <li key={o.id}><button type="button" onClick={() => { setSelectedId(o.id); setFresh(prev => { const n = new Set(prev); n.delete(o.id); return n; }); }} className={`flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left transition-all hover:bg-[#235347]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8EB69B] ${fresh.has(o.id) ? "bg-[#235347]/55" : ""}`}>
          <span className="w-12 font-display font-semibold text-[#DAF1DE] sm:w-16">#{o.order_number ?? "—"}</span>
          <span className="min-w-[10rem] flex-1"><span className="block truncate font-medium text-white">{o.customer_name}</span><span className="block text-xs text-[#8EB69B]">{new Date(o.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {o.quantity} item{o.quantity === 1 ? "" : "s"} · {formatPaymentMethod(o.payment_method)}</span></span>
          <span className="font-semibold text-white">{formatMoney(o.total)}</span>
          <Badge variant={paymentBadgeVariant(o.payment_status)}>{formatPaymentStatus(o.payment_method, o.payment_status)}</Badge>
          <Badge variant={statusVariant(o.status)}>{TRACKING_STAGE_LABELS[o.tracking_stage]?.label ?? STATUS_LABELS[o.status as OrderStatus] ?? o.status}</Badge>
          {o.alert_error && <MailWarning className="size-4 text-red-300" aria-label="Alert email failed" />}
        </button></li>)}</ul>}

    <Sheet open={!!selected} onOpenChange={open => !open && setSelectedId(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {selected && <>
          <SheetHeader><SheetTitle className="font-display text-2xl">Order #{selected.order_number}</SheetTitle><SheetDescription>{new Date(selected.created_at).toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short" })}</SheetDescription></SheetHeader>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge variant={statusVariant(selected.status)}>{TRACKING_STAGE_LABELS[selected.tracking_stage]?.label ?? STATUS_LABELS[selected.status as OrderStatus]}</Badge>
            <Badge variant={paymentBadgeVariant(selected.payment_status)}>{formatPaymentMethod(selected.payment_method)} · {formatPaymentStatus(selected.payment_method, selected.payment_status)}</Badge>
          </div>
          {selected.cancel_reason && (
            <p className="mt-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Cancellation reason: {selected.cancel_reason}
            </p>
          )}
          <div className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-xs">
            <p className="flex justify-between"><span>Method</span><span className="font-medium">{formatPaymentMethod(selected.payment_method)}</span></p>
            <p className="mt-1 flex justify-between"><span>Payment status</span><span className="font-medium">{formatPaymentStatus(selected.payment_method, selected.payment_status)}</span></p>
            {selected.paid_at && <p className="mt-1 flex justify-between"><span>Paid / collected at</span><span>{new Date(selected.paid_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span></p>}
            {selected.razorpay_order_id && <p className="mt-1 flex justify-between gap-2"><span>Gateway order</span><span className="truncate font-mono">{selected.razorpay_order_id}</span></p>}
            {selected.razorpay_payment_id && <p className="mt-1 flex justify-between gap-2"><span>Payment ID</span><span className="truncate font-mono">{selected.razorpay_payment_id}</span></p>}
            {Number(selected.refunded_amount ?? 0) > 0 && <p className="mt-1 flex justify-between font-medium text-destructive"><span>Refunded</span><span>{formatMoney(selected.refunded_amount)}</span></p>}
            {selected.payment_error && <p className="mt-2 text-destructive">Payment error: {selected.payment_error}</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {selected.status === "confirmed" && selected.tracking_stage === "confirmed" && (
              <Button variant="secondary" disabled={!!busy} onClick={() => void advanceStage(selected, "processing")}>
                {busy === "processing" && <Loader2 className="animate-spin" />}Mark Processing
              </Button>
            )}
            {selected.status === "shipped" && selected.tracking_stage === "shipped" && (
              <Button variant="secondary" disabled={!!busy} onClick={() => void advanceStage(selected, "out_for_delivery")}>
                {busy === "out_for_delivery" && <Loader2 className="animate-spin" />}Mark Out for Delivery
              </Button>
            )}
            {nextStatuses(selected.status).map(s => s === "cancelled"
              ? <Button key={s} variant="outline" disabled={!!busy} onClick={() => { setCancelReason(""); setConfirmCancel(true); }}>Cancel / Reject order</Button>
              : <Button key={s} disabled={!!busy || (selected.payment_method !== "cod" && selected.payment_status !== "paid")} onClick={() => changeStatus(selected, s)}>{busy === s && <Loader2 className="animate-spin" />}{s === "confirmed" ? "Confirm order" : `Mark ${STATUS_LABELS[s].toLowerCase()}`}</Button>)}
            {selected.payment_method === "cod" && selected.payment_status === "pending" && selected.status !== "cancelled" && (
              <Button variant="secondary" disabled={!!busy} onClick={() => handleCollectCod(selected)}>
                {busy === "cod" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Mark COD collected
              </Button>
            )}
            {selected.payment_method !== "cod" && (selected.razorpay_order_id || selected.razorpay_payment_id) && (
              <Button variant="outline" disabled={!!busy} onClick={() => handleReconcile(selected)}>
                {busy === "reconcile" ? <Loader2 className="animate-spin" /> : <ShieldCheck />}Reconcile payment
              </Button>
            )}
            {selected.payment_status === "paid" && Number(selected.total) - Number(selected.refunded_amount ?? 0) > 0 && (
              <Button variant="outline" disabled={!!busy} onClick={() => { setRefundAmount(String(Math.max(0, Math.round((Number(selected.total) - Number(selected.refunded_amount ?? 0)) * 100) / 100))); setRefundReason(""); setRefundOpen(true); }}>
                <RotateCcw />Issue refund
              </Button>
            )}
          </div>
          {selected.order_refunds && selected.order_refunds.length > 0 && (
            <div className="mt-4 rounded-md border border-border p-3 text-xs">
              <p className="font-semibold">Refund history</p>
              <ul className="mt-2 divide-y divide-border">{selected.order_refunds.map(r => (
                <li key={r.id} className="py-1.5">
                  <div className="flex justify-between font-medium"><span>{formatMoney(r.amount)} · {r.status}</span><span className="text-muted-foreground">{r.source}</span></div>
                  {r.razorpay_refund_id && <p className="font-mono text-muted-foreground">{r.razorpay_refund_id}</p>}
                  {r.reason && <p className="text-muted-foreground">{r.reason}</p>}
                  {r.error && <p className="text-destructive">{r.error}</p>}
                </li>
              ))}</ul>
            </div>
          )}
          <h3 className="mt-6 text-sm font-semibold">Items</h3>
          <ul className="mt-2 divide-y divide-border text-sm">{selected.order_items.map(i => <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.quantity} × {i.title}<span className="block text-xs text-muted-foreground">{formatMoney(i.unit_price)} each</span></span><span>{formatMoney(i.line_total)}</span></li>)}</ul>
          <div className="mt-2 grid gap-1 border-t border-border pt-2 text-sm">
            <p className="flex justify-between"><span>Items</span><span>{formatMoney(selected.subtotal)}</span></p>
            {selected.gst_applied && Number(selected.tax_total) > 0 && <p className="flex justify-between text-muted-foreground"><span>{selected.prices_include_gst ? "Includes GST" : "GST"} {Number(selected.igst) > 0 ? "(IGST)" : "(CGST + SGST)"}</span><span>{formatMoney(selected.tax_total)}</span></p>}
            <p className="flex justify-between"><span>Delivery</span><span>{Number(selected.shipping_fee) > 0 ? formatMoney(selected.shipping_fee) : "Free"}</span></p>
            {Number(selected.cod_fee) > 0 && <p className="flex justify-between"><span>COD fee</span><span>{formatMoney(selected.cod_fee)}</span></p>}
            <p className="flex justify-between font-semibold"><span>Total</span><span>{formatMoney(selected.total)}</span></p>
          </div>
          <div className="mt-4">{selected.invoice_number ? <Button variant="outline" size="sm" asChild><Link to="/invoice/$orderId" params={{ orderId: selected.id }}><FileText />Invoice {selected.invoice_number}</Link></Button> : <p className="text-xs text-muted-foreground">An invoice number is issued when you confirm the order.</p>}</div>
          {selected.status !== "cancelled" && <TrackingForm key={selected.id} order={selected} onSaved={() => client.invalidateQueries({ queryKey: ["orders"] })} />}
          <h3 className="mt-6 text-sm font-semibold">Customer</h3>
          <p className="mt-2 text-sm">{selected.customer_name}<br />{selected.customer_phone && <a className="text-primary underline-offset-4 hover:underline" href={`tel:+91${selected.customer_phone}`}>+91 {selected.customer_phone}</a>}{selected.customer_email && <><br /><a className="text-primary underline-offset-4 hover:underline" href={`mailto:${selected.customer_email}`}>{selected.customer_email}</a></>}</p>
          {selected.shipping_address && <AddressBlock value={selected.shipping_address} />}
          {selected.notes && <><h3 className="mt-6 text-sm font-semibold">Notes from customer</h3><p className="mt-2 whitespace-pre-wrap text-sm">{selected.notes}</p></>}
          <h3 className="mt-6 text-sm font-semibold">Email alert</h3>
          {selected.alert_sent_at ? <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><MailCheck className="size-4 text-primary" />Sent {new Date(selected.alert_sent_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
            : <div className="mt-2 text-sm"><p className="flex items-start gap-2 text-muted-foreground"><MailWarning className="mt-0.5 size-4 shrink-0 text-destructive" />{selected.alert_error ?? "Not sent (alerts may be switched off)."}</p><Button className="mt-2" size="sm" variant="outline" disabled={!!busy} onClick={() => retryAlert(selected)}>{busy === "alert" ? <Loader2 className="animate-spin" /> : <RefreshCw />}Send alert now</Button></div>}
        </>}
      </SheetContent>
    </Sheet>
    <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel order #{selected?.order_number}?</AlertDialogTitle>
          <AlertDialogDescription>The items go back into stock.{selected?.payment_method === "upi" && selected?.payment_status === "paid" ? " A full Razorpay refund will also be initiated for the paid UPI amount." : ""} This can't be undone.</AlertDialogDescription>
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
        <AlertDialogFooter><AlertDialogCancel disabled={!!busy}>Keep order</AlertDialogCancel><AlertDialogAction disabled={!!busy} onClick={e => { e.preventDefault(); if (selected) changeStatus(selected, "cancelled", cancelReason.trim() || "Cancelled by seller"); }}>{busy === "cancelled" && <Loader2 className="animate-spin" />}Cancel order</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={refundOpen} onOpenChange={setRefundOpen}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Refund order #{selected?.order_number}</AlertDialogTitle><AlertDialogDescription>{selected?.payment_method === "upi" ? "This issues a real Razorpay refund back to the customer's UPI account." : "Record a refund issued for this collected COD order."}</AlertDialogDescription></AlertDialogHeader>
        <div className="grid gap-3 py-2">
          <label className="grid gap-1 text-sm">Amount (₹)<Input type="number" step="0.01" min="0.01" value={refundAmount} onChange={e => setRefundAmount(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">Reason<Input maxLength={200} placeholder="e.g. Returned item or out of stock" value={refundReason} onChange={e => setRefundReason(e.target.value)} /></label>
        </div>
        <AlertDialogFooter><AlertDialogCancel disabled={!!busy}>Close</AlertDialogCancel><AlertDialogAction disabled={!!busy} onClick={e => { e.preventDefault(); if (selected) void handleRefund(selected); }}>{busy === "refund" && <Loader2 className="animate-spin" />}Confirm refund</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>;
}

function TrackingForm({ order, onSaved }: { order: Order; onSaved: () => void }) {
  const save = useServerFn(updateOrderShipping);
  const shiprocket = useServerFn(createShiprocketShipment);
  const syncShiprocket = useServerFn(syncShiprocketTracking);
  const getStatus = useServerFn(getShippingServicesStatus);
  const { data: shippingServices } = useQuery({ queryKey: ["shipping-services"], queryFn: () => getStatus() });
  const [courier, setCourier] = useState(order.courier ?? ""), [number, setNumber] = useState(order.tracking_number ?? ""), [url, setUrl] = useState(order.tracking_url ?? "");
  const [busy, setBusy] = useState(false);
  const [shipBusy, setShipBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    setCourier(order.courier ?? "");
    setNumber(order.tracking_number ?? "");
    setUrl(order.tracking_url ?? "");
  }, [order]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { await save({ data: { id: order.id, courier, trackingNumber: number, trackingUrl: url } }); onSaved(); toast.success("Tracking saved. It's included in the 'shipped' message to the customer."); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Could not save tracking."); }
    finally { setBusy(false); }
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

  return <form onSubmit={submit} className="mt-6 grid gap-2">
    <div className="flex items-center justify-between">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Truck className="size-4" />Courier & tracking</h3>
      {shippingServices?.shiprocketConfigured && (
        <span className="text-[11px] font-medium text-primary">Shiprocket connected</span>
      )}
    </div>

    {shippingServices?.shiprocketConfigured && (
      <div className="flex flex-wrap gap-2 py-1">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={shipBusy || syncBusy}
          onClick={handleShiprocketShip}
        >
          {shipBusy ? <Loader2 className="animate-spin" /> : <Truck className="size-3.5" />}
          Auto-ship with Shiprocket
        </Button>
        {number && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={syncBusy || shipBusy}
            onClick={handleSyncTracking}
          >
            {syncBusy ? <Loader2 className="animate-spin" /> : <RefreshCw className="size-3.5" />}
            Sync tracking
          </Button>
        )}
      </div>
    )}

    <div className="grid grid-cols-2 gap-2">
      <Input aria-label="Courier" placeholder="Courier (e.g. India Post, BlueDart)" maxLength={60} value={courier} onChange={e => setCourier(e.target.value)} />
      <Input aria-label="Tracking number" placeholder="Tracking / AWB number" maxLength={60} value={number} onChange={e => setNumber(e.target.value)} />
    </div>
    <Input aria-label="Tracking link" placeholder="https://… (optional)" maxLength={300} value={url} onChange={e => setUrl(e.target.value)} />
    <Button type="submit" size="sm" variant="outline" disabled={busy} className="justify-self-start">
      {busy && <Loader2 className="animate-spin" />}Save tracking
    </Button>
  </form>;
}

export function AddressBlock({ value }: { value: unknown }) {
  const a = (value ?? {}) as ShippingAddress;
  return <><h3 className="mt-6 text-sm font-semibold">Deliver to</h3><p className="mt-2 text-sm">{a.line1}{a.line2 ? <><br />{a.line2}</> : null}<br />{a.city}, {a.state} {a.pincode}</p></>;
}
