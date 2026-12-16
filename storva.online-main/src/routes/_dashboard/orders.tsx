import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  PackageCheck,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  panel,
  Stat,
  StatusBadge,
  type Tone,
} from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { ShareKit } from "@/components/share-kit";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Order as BaseOrder } from "@/lib/commerce";
import { createShiprocketShipment, syncShiprocketTracking, updateOrderShipping } from "@/lib/commerce.functions";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import { getStoreSettings } from "@/lib/store.functions";
import {
  listOrders,
  markCodCollected,
  markOrderUpiPaid,
  reconcilePendingPayments,
  refundOrder,
  updateOrderStatus,
} from "@/lib/orders.functions";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { splitInclusiveGst } from "@/lib/invoice-utils";

type UiStatus = "New" | "Confirmed" | "Packed" | "Shipped" | "Delivered" | "Cancelled";
type PayFilter =
  | "All"
  | "Paid"
  | "Pending"
  | "COD"
  | "Refunded"
  | "International Cards"
  | "PayPal"
  | "Failed";
type Payment = "UPI" | "COD" | "Razorpay";

type RefundRecord = {
  id: string;
  amount: number;
  reason: string;
  date: string;
};

const UI_STATUSES: UiStatus[] = [
  "New",
  "Confirmed",
  "Packed",
  "Shipped",
  "Delivered",
  "Cancelled",
];

const uiStatusTone: Record<UiStatus, Tone> = {
  New: "warn",
  Confirmed: "info",
  Packed: "info",
  Shipped: "info",
  Delivered: "good",
  Cancelled: "bad",
};

const payments: Payment[] = ["UPI", "COD", "Razorpay"];
const couriers = ["Delhivery", "BlueDart", "DTDC", "Xpressbees"] as const;

type Order = Omit<BaseOrder, "payment"> & {
  payment: string;
  paymentMethodRaw: string;
  paymentProvider: string | null;
  utrReference: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  codFee: number;
  raw: string;
  payStatus: string;
  refunded: number;
  total: number;
  courier: string | null;
  trackingUrl: string | null;
};

function dbToUiStatus(status: string): UiStatus {
  const s = status.toLowerCase();
  if (s === "confirmed") return "Confirmed";
  if (s === "packed") return "Packed";
  if (s === "shipped") return "Shipped";
  if (s === "delivered") return "Delivered";
  if (s === "cancelled") return "Cancelled";
  return "New";
}

const uiToDbStatus = (status: UiStatus) => status.toLowerCase() as
  "pending" | "confirmed" | "packed" | "shipped" | "delivered" | "cancelled";

type ServerOrder = Awaited<ReturnType<typeof listOrders>>[number];

function formatOrderMethodLabel(method: string, provider: string | null): string {
  const m = method.toLowerCase();
  if (m === "cod") return "COD";
  if (m === "upi") return "UPI";
  if (m === "bank_transfer") return "Bank transfer";
  if (m === "custom") return "Custom method";
  if (m === "paypal") return "PayPal";
  const p = (provider ?? "").toLowerCase();
  if (p === "cashfree") return "Cashfree";
  if (p === "phonepe") return "PhonePe";
  if (p === "paytm") return "Paytm";
  if (p === "paypal") return "PayPal";
  return "Razorpay";
}

function toUiOrder(o: ServerOrder): Order {
  const addr = (o.shipping_address && typeof o.shipping_address === "object" ? o.shipping_address : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const method = String(o.payment_method ?? "cod").toLowerCase();
  const raw = String(o.status ?? "pending").toLowerCase();
  const provider = typeof o.payment_provider === "string" && o.payment_provider ? o.payment_provider : null;
  return {
    id: o.id,
    number: o.order_number != null ? `#${o.order_number}` : `#${o.id.slice(0, 6)}`,
    customer: o.customer_name,
    phone: o.customer_phone ?? "",
    address: [str(addr.line1) || str(addr.address), str(addr.line2) || str(addr.landmark)].filter(Boolean).join(", "),
    city: [str(addr.city), str(addr.state), str(addr.pincode)].filter(Boolean).join(", "),
    items: o.order_items.map((i) => ({ name: i.title, qty: i.quantity, price: Number(i.unit_price) })),
    payment: formatOrderMethodLabel(method, provider),
    paymentMethodRaw: method,
    paymentProvider: provider,
    utrReference: o.utr_reference ?? o.upi_reference ?? null,
    gatewayOrderId: o.razorpay_order_id ?? null,
    gatewayPaymentId: o.razorpay_payment_id ?? null,
    codFee: Number(o.cod_fee ?? 0),
    status: raw === "pending" ? "Pending" : raw === "shipped" ? "Shipped" : raw === "delivered" ? "Delivered" : raw === "cancelled" ? "Cancelled" : "Paid",
    date: new Date(o.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    awb: o.tracking_number ?? null,
    raw,
    payStatus: String(o.payment_status ?? "pending").toLowerCase(),
    refunded: Number(o.refunded_amount ?? 0),
    total: Number(o.total ?? 0),
    courier: o.courier ?? null,
    trackingUrl: o.tracking_url ?? null,
  };
}

const ordersOptions = queryOptions({
  queryKey: ["orders"],
  queryFn: async () => (await listOrders()).map(toUiOrder),
});
const orderTotal = (o: Order) => o.total;

function OrdersError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <ErrorState
      title="Unable to load orders"
      description={error instanceof Error ? error.message : "Please try again."}
      onRetry={() => router.invalidate()}
    />
  );
}

type OrderExtraMeta = {
  uiStatus?: UiStatus;
  paymentState?: "Paid" | "Pending" | "COD" | "Refunded" | "Failed";
  stageNote?: "Processing" | "Out for Delivery";
  courier?: string;
  manualAwb?: string | undefined;
  trackingUrl?: string | undefined;
  emailAlert?: "Sent" | "Failed";
  notes?: string;
  utr?: string;
  customerUtr?: string;
  gatewayId?: string;
  cancelReason?: string;
  refunds?: RefundRecord[];
};

export const Route = createFileRoute("/_dashboard/orders")({
  head: () =>
    pageHead("Order management", "Track, ship and update your store orders: UPI, COD and Razorpay."),
  loader: ({ context }) => context.queryClient.ensureQueryData(ordersOptions),
  errorComponent: OrdersError,
  notFoundComponent: () => <p>Orders not found.</p>,
  component: Orders,
});

function Orders() {
  const { data: orders, isFetching } = useSuspenseQuery(ordersOptions);
  const storeQuery = useQuery({ queryKey: ["store-settings"], queryFn: () => getStoreSettings(), retry: false });
  const cache = useQueryClient();
  const changeStatus = useServerFn(updateOrderStatus);
  const saveShipping = useServerFn(updateOrderShipping);
  const shipWithShiprocket = useServerFn(createShiprocketShipment);
  const syncTracking = useServerFn(syncShiprocketTracking);
  const refund = useServerFn(refundOrder);
  const reconcile = useServerFn(reconcilePendingPayments);
  const collectCod = useServerFn(markCodCollected);
  const markUpiPaid = useServerFn(markOrderUpiPaid);

  const [saving, setSaving] = useState(false);
  const [statusTab, setStatusTab] = useState<"All" | UiStatus>("All");
  const [paymentFilter, setPaymentFilter] = useState<PayFilter>("All");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const [metaByOrder, setMetaByOrder] = useState<Record<string, OrderExtraMeta>>({});
  const [sheetStatus, setSheetStatus] = useState<UiStatus>("New");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [realtimeOnline, setRealtimeOnline] = useState(true);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [trackingForm, setTrackingForm] = useState({ courier: "Delhivery", awb: "", url: "" });

  const getUiStatus = (o: Order): UiStatus => metaByOrder[o.id]?.uiStatus ?? dbToUiStatus(o.raw);
  const getPayState = (o: Order): "Paid" | "Pending" | "COD" | "Refunded" | "Failed" => {
    const override = metaByOrder[o.id]?.paymentState;
    if (override) return override;
    if (o.payStatus.includes("refund") || o.refunded > 0) return "Refunded";
    if (o.payStatus === "failed") return "Failed";
    if (o.payStatus === "paid") return "Paid";
    if (o.payment === "COD") return "COD";
    return "Pending";
  };

  const q = query.trim().toLowerCase();
  const rows = orders.filter((o) => {
    const uiStatus = getUiStatus(o);
    const payState = getPayState(o);
    if (statusTab !== "All" && uiStatus !== statusTab) return false;
    if (paymentFilter === "International Cards") {
      if (o.paymentMethodRaw !== "international") return false;
    } else if (paymentFilter === "PayPal") {
      if (o.paymentMethodRaw !== "paypal" && o.paymentProvider !== "paypal") return false;
    } else if (paymentFilter !== "All" && payState !== paymentFilter) {
      return false;
    }
    if (
      q &&
      !o.customer.toLowerCase().includes(q) &&
      !o.number.toLowerCase().includes(q) &&
      !o.items.some((i) => i.name.toLowerCase().includes(q))
    ) {
      return false;
    }
    return true;
  });

  const open = orders.find((o) => o.id === openId) ?? null;
  const openMeta = open ? metaByOrder[open.id] ?? {} : {};

  const resetFilters = () => {
    setStatusTab("All");
    setPaymentFilter("All");
    setQuery("");
  };

  const patchOrderMeta = (id: string, patch: OrderExtraMeta) =>
    setMetaByOrder((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const run = async (label: string, fn: () => Promise<unknown>, success: string) => {
    if (saving) return false;
    setSaving(true);
    try {
      await fn();
      await cache.invalidateQueries({ queryKey: ["orders"] });
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : label);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (order: Order, nextUi: UiStatus, reason?: string) => {
    const ok = await run(
      "Unable to update order",
      () => changeStatus({ data: { id: order.id, status: uiToDbStatus(nextUi), ...(reason ? { reason } : {}) } }),
      `Order ${order.number} updated to ${nextUi}`,
    );
    if (ok) patchOrderMeta(order.id, { uiStatus: undefined });
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.info(`${label}: ${value}`);
    }
  };

  const statusCounts = UI_STATUSES.reduce<Record<UiStatus, number>>(
    (acc, s) => {
      acc[s] = orders.filter((o) => getUiStatus(o) === s).length;
      return acc;
    },
    { New: 0, Confirmed: 0, Packed: 0, Shipped: 0, Delivered: 0, Cancelled: 0 },
  );

  const columns: Column<Order>[] = [
    {
      header: "Order",
      cell: (o) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">
            {o.number} · {o.customer}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {o.items.map((i) => `${i.name} × ${i.qty}`).join(", ")}
          </span>
        </span>
      ),
    },
    { header: "Date", cell: (o) => <span className="text-muted-foreground">{o.date}</span> },
    {
      header: "Payment",
      cell: (o) => {
        const payState = getPayState(o);
        return (
          <StatusBadge
            tone={
              payState === "Paid"
                ? "good"
                : payState === "Refunded"
                  ? "bad"
                  : payState === "Pending"
                    ? "warn"
                    : "neutral"
            }
          >
            {o.payment} · {payState === "Pending" && ["upi", "bank_transfer", "custom"].includes(o.paymentMethodRaw) ? "Payment pending verification" : payState}
          </StatusBadge>
        );
      },
    },
    {
      header: "Status",
      cell: (o) => {
        const s = getUiStatus(o);
        return <StatusBadge tone={uiStatusTone[s]}>{s}</StatusBadge>;
      },
    },
    {
      header: "Total",
      align: "right",
      cell: (o) => (
        <span className="inline-flex items-center gap-2 font-medium">
          {inr(orderTotal(o))}
          <ChevronRight className="size-4 text-muted-foreground" />
        </span>
      ),
    },
  ];

  const exportCsv = () => {
    const csv = [
      ["Order", "Date", "Customer", "Payment", "Status", "Total"],
      ...rows.map((o) => [
        o.number,
        o.date,
        o.customer,
        o.payment,
        getUiStatus(o),
        String(orderTotal(o)),
      ]),
    ]
      .map((row) =>
        row
          .map(
            (cell) =>
              '"' + (/^[=+@-]/.test(cell) ? "'" : "") + cell.replaceAll('"', '""') + '"',
          )
          .join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "orders.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const collectedRevenue = orders
    .filter((o) => getPayState(o) === "Paid")
    .reduce((sum, o) => sum + orderTotal(o), 0);
  const toPackOrShip = statusCounts.Confirmed + statusCounts.Packed;
  const pendingOnlineOrders = orders.filter(
    (o) => getPayState(o) === "Pending" && o.payment !== "COD",
  );

  const reconcilePendingOnline = async () => {
    setReconciling(true);
    try {
      const res = await reconcile();
      await cache.invalidateQueries({ queryKey: ["orders"] });
      toast.success(
        res.updated > 0
          ? `Reconciled ${res.updated} of ${res.checked} online payment(s)`
          : "All online payments are already in sync",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to reconcile payments");
    } finally {
      setReconciling(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Order management"
        description={`${orders.length} orders · ${statusCounts.New} new waiting confirmation`}
      >
        <button
          type="button"
          onClick={() => setRealtimeOnline((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border bg-surface px-3 py-1.5 text-xs font-medium"
        >
          <Radio className={realtimeOnline ? "size-3.5 text-forest" : "size-3.5 text-muted-foreground"} />
          {realtimeOnline ? "Live updates on" : "Paused"}
        </button>
        <Button variant="outline" disabled={reconciling} onClick={reconcilePendingOnline}>
          <RefreshCw className={reconciling ? "size-4 animate-spin" : "size-4"} />
          Reconcile pending online
        </Button>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="size-4" /> Export
        </Button>
      </PageHeader>

      {storeQuery.data?.store_slug ? (
        <ShareKit
          shopUrl={resolveStorefrontUrls({
            slug: storeQuery.data.store_slug,
            origin: typeof window !== "undefined" ? window.location.origin : "",
          }).primaryUrl}
          storeName={storeQuery.data.store_name || "My Store"}
          slug={storeQuery.data.store_slug}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Orders today"
          value={String(orders.length)}
          note="Across UPI, COD & Razorpay"
        />
        <Stat
          label="Collected revenue today"
          value={inr(collectedRevenue)}
          note="Verified & settled"
        />
        <Stat
          label="New — need confirming"
          value={String(statusCounts.New)}
          note="Review & confirm stock"
        />
        <Stat
          label="To pack or ship"
          value={String(toPackOrShip)}
          note="Confirmed + Packed queue"
        />
      </div>

      <Tabs
        value={statusTab}
        onValueChange={(v) => setStatusTab(v as "All" | UiStatus)}
        className="min-w-0"
      >
        <div className="no-scrollbar overflow-x-auto">
          <TabsList className="w-max">
            <TabsTrigger value="All">All ({orders.length})</TabsTrigger>
            {UI_STATUSES.map((s) => (
              <TabsTrigger key={s} value={s}>
                {s} ({statusCounts[s]})
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </Tabs>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-9 w-full min-w-0 items-center gap-2.5 rounded-lg border border-input bg-surface px-3 transition-colors focus-within:ring-2 focus-within:ring-ring/30 sm:flex-1 sm:basis-56">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search orders"
            placeholder="Search order #, customer, item…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
          />
        </div>
        <Select
          value={statusTab}
          onValueChange={(v) => setStatusTab(v as "All" | UiStatus)}
        >
          <SelectTrigger aria-label="Status" className="w-full bg-surface sm:w-40">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All statuses</SelectItem>
            {UI_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={paymentFilter}
          onValueChange={(v) => setPaymentFilter(v as PayFilter)}
        >
          <SelectTrigger aria-label="Payment" className="w-48 bg-surface">
            <SelectValue placeholder="Payment" />
          </SelectTrigger>
          <SelectContent>
            {(
              [
                "All",
                "Paid",
                "Pending",
                "COD",
                "Refunded",
                "International Cards",
                "PayPal",
                "Failed",
              ] as const
            ).map((p) => (
              <SelectItem key={p} value={p}>
                {p === "All" ? "All payments" : p === "Failed" ? "Failed payments" : p}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(statusTab !== "All" || paymentFilter !== "All" || query !== "") && (
          <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
            Reset filters
          </Button>
        )}
      </div>

      {isFetching && orders.length === 0 ? (
        <div className={`${panel} space-y-3 p-5`}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <section className={panel}>
          <EmptyState
            icon={ShoppingBag}
            title="No orders yet"
            description="Orders placed on your storefront or created manually appear here."
          >
            <Button asChild className="bg-forest text-primary-foreground">
              <Link to="/products/new">Add products</Link>
            </Button>
          </EmptyState>
        </section>
      ) : (
        <section className={`${panel} overflow-hidden`}>
          <DataList
            rows={rows}
            columns={columns}
            rowKey={(o) => o.id}
            rowLabel={(o) => `Open order ${o.number} from ${o.customer}`}
            onRowClick={(o) => {
              setOpenId(o.id);
              setSheetStatus(getUiStatus(o));
              const meta = metaByOrder[o.id];
              setTrackingForm({
                courier: meta?.courier ?? o.courier ?? "Delhivery",
                awb: meta?.manualAwb ?? o.awb ?? "",
                url: meta?.trackingUrl ?? o.trackingUrl ?? "",
              });
              setRefundAmount(String(orderTotal(o)));
              setRefundReason("");
            }}
            loading={isFetching}
            empty={
              <EmptyState
                icon={ShoppingBag}
                title="No orders match"
                description="Try another status, payment filter, or search term."
              >
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={resetFilters}>
                    Reset filters
                  </Button>
                  <Button asChild>
                    <Link to="/products/new">Add products</Link>
                  </Button>
                </div>
              </EmptyState>
            }
          />
        </section>
      )}

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open ? (
            (() => {
              const itemsSum = orderTotal(open);
              const codFee = open.payment === "COD" ? 49 : 0;
              const shippingFee = itemsSum >= 999 ? 0 : 79;
              const grandTotal = itemsSum + codFee + shippingFee;
              const intrastate =
                open.city.toLowerCase().includes("bengaluru") ||
                open.city.toLowerCase().includes("bangalore");
              const gst = splitInclusiveGst(itemsSum, 12, intrastate);
              const payState = getPayState(open);
              const uiStatus = getUiStatus(open);
              const emailStatus = openMeta.emailAlert ?? "Sent";
              const courier = openMeta.courier ?? open.courier ?? "Delhivery";

              return (
                <>
                  <SheetHeader className="border-b pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
                      <div>
                        <SheetTitle className="flex items-center gap-2">
                          Order {open.number}
                          <StatusBadge tone={uiStatusTone[uiStatus]}>{uiStatus}</StatusBadge>
                        </SheetTitle>
                        <SheetDescription>{open.date}</SheetDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={sheetStatus}
                          onValueChange={(v) => setSheetStatus(v as UiStatus)}
                        >
                          <SelectTrigger aria-label="Order status" className="w-36 max-w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {UI_STATUSES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          disabled={saving}
                          onClick={() => updateStatus(open, sheetStatus)}
                          className="bg-forest text-primary-foreground"
                        >
                          {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                          Update status
                        </Button>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={openMeta.stageNote === "Processing" ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => {
                          patchOrderMeta(open.id, { stageNote: "Processing" });
                          toast.success(`Order ${open.number} marked Processing`);
                        }}
                      >
                        <PackageCheck className="size-3.5" /> Mark Processing
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={openMeta.stageNote === "Out for Delivery" ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => {
                          patchOrderMeta(open.id, { stageNote: "Out for Delivery" });
                          toast.success(`Order ${open.number} marked Out for Delivery`);
                        }}
                      >
                        <Truck className="size-3.5" /> Mark Out for Delivery
                      </Button>
                      {openMeta.stageNote ? (
                        <StatusBadge tone="info">{openMeta.stageNote}</StatusBadge>
                      ) : null}
                    </div>
                  </SheetHeader>

                  <div className="space-y-5 py-5 text-sm">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border p-4">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Customer
                        </p>
                        <p className="mt-2 font-medium">{open.customer}</p>
                        <p className="text-xs text-muted-foreground">{open.phone || "No phone"}</p>
                        <p className="text-xs text-muted-foreground">{open.email || "No email"}</p>
                        {open.phone ? (
                          <Button asChild size="sm" variant="outline" className="mt-3">
                            <a
                              href={`https://wa.me/${open.phone.replace(/\D/g, "").length === 10 ? `91${open.phone.replace(/\D/g, "")}` : open.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${open.customer}, regarding your order ${open.number}`)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <MessageCircle className="size-3.5" /> WhatsApp
                            </a>
                          </Button>
                        ) : null}
                      </div>

                      <div className="rounded-xl border p-4">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            Deliver to
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-forest"
                            onClick={() =>
                              copyText(
                                `${open.address || "14 Indiranagar"}, ${open.city || "Bengaluru"}`,
                                "Address",
                              )
                            }
                          >
                            <Copy className="size-3" /> Copy
                          </Button>
                        </div>
                        <p className="mt-2 text-sm">
                          {open.address || "14, 3rd Cross, Indiranagar"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {open.city || "Bengaluru, Karnataka 560038"}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border">
                      <table className="w-full text-xs">
                        <thead className="border-b bg-secondary/50 text-left text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2.5 font-medium">Item</th>
                            <th className="px-3 py-2.5 font-medium">Qty</th>
                            <th className="px-3 py-2.5 font-medium">GST</th>
                            <th className="px-3 py-2.5 text-right font-medium">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {open.items.map((item) => (
                            <tr key={item.name}>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  <span className="size-8 shrink-0 rounded bg-forest-soft" />
                                  <span className="font-medium">{item.name}</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5">{item.qty}</td>
                              <td className="px-3 py-2.5 text-muted-foreground">12%</td>
                              <td className="px-3 py-2.5 text-right font-medium">
                                {inr(item.qty * item.price)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="space-y-1.5 border-t bg-secondary/20 px-4 py-3 text-xs">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Subtotal (taxable)</span>
                          <span>{inr(gst.taxable)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Shipping</span>
                          <span>{shippingFee ? inr(shippingFee) : "Free"}</span>
                        </div>
                        {codFee > 0 ? (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">COD fee</span>
                            <span>{inr(codFee)}</span>
                          </div>
                        ) : null}
                        {intrastate ? (
                          <>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">CGST (6%)</span>
                              <span>{inr(gst.cgst)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">SGST (6%)</span>
                              <span>{inr(gst.sgst)}</span>
                            </div>
                          </>
                        ) : (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">IGST (12%)</span>
                            <span>{inr(gst.igst)}</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t pt-2 text-sm font-semibold">
                          <span>Grand total</span>
                          <span>{inr(grandTotal)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border p-4">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Notes from customer
                      </p>
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {openMeta.notes ?? "Please gift-wrap and call before delivery."}
                      </p>
                    </div>

                    <div className="rounded-xl border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Payment
                        </p>
                        <StatusBadge
                          tone={
                            payState === "Paid"
                              ? "good"
                              : payState === "Refunded"
                                ? "bad"
                                : "warn"
                          }
                        >
                          {payState === "Pending" && ["upi", "bank_transfer", "custom"].includes(open.paymentMethodRaw) ? "Payment pending verification" : payState}
                        </StatusBadge>
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <dt className="text-muted-foreground">Method</dt>
                          <dd className="font-medium">{open.payment}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Payment ID</dt>
                          <dd className="font-mono">{openMeta.utr ?? open.gatewayPaymentId ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Customer UTR / transaction ref</dt>
                          <dd className="font-mono">{openMeta.customerUtr ?? open.utrReference ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Gateway order ID</dt>
                          <dd className="font-mono">{openMeta.gatewayId ?? open.gatewayOrderId ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Paid / collected at</dt>
                          <dd>{payState === "Paid" ? open.date : "Awaiting verification / collection"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">COD fee</dt>
                          <dd>{open.codFee > 0 ? inr(open.codFee) : codFee ? inr(codFee) : "—"}</dd>
                        </div>
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {["upi", "bank_transfer", "custom"].includes(open.paymentMethodRaw) &&
                        payState !== "Paid" &&
                        open.status !== "Cancelled" ? (
                          <Button
                            type="button"
                            size="sm"
                            className="bg-forest text-primary-foreground"
                            disabled={saving}
                            onClick={() =>
                              run("Unable to mark paid", () => markUpiPaid({ data: { id: open.id } }), `${open.payment} payment verified and marked paid`)
                            }
                          >
                            <CheckCircle2 className="size-3.5" /> Verify bank receipt &amp; mark paid
                          </Button>
                        ) : null}
                        {open.payment === "COD" && payState !== "Paid" ? (
                          <Button
                            type="button"
                            size="sm"
                            className="bg-forest text-primary-foreground"
                            disabled={saving}
                            onClick={() =>
                              run("Unable to mark collected", () => collectCod({ data: { id: open.id } }), "COD cash collected")
                            }
                          >
                            <CheckCircle2 className="size-3.5" /> Mark COD collected
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRefundAmount(String(grandTotal));
                            setRefundReason("");
                            setRefundOpen(true);
                          }}
                        >
                          <RotateCcw className="size-3.5" /> Refund
                        </Button>
                      </div>
                      {(openMeta.refunds?.length ?? 0) > 0 ? (
                        <div className="mt-4 border-t pt-3">
                          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Refund history
                          </p>
                          <ul className="mt-2 space-y-1.5 text-xs">
                            {openMeta.refunds?.map((r) => (
                              <li
                                key={r.id}
                                className="flex items-center justify-between rounded-lg bg-secondary/40 px-2.5 py-1.5"
                              >
                                <span>
                                  {inr(r.amount)} · {r.reason || "Merchant refund"}
                                </span>
                                <span className="text-muted-foreground">{r.date}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-xl border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          <Truck className="size-3.5" /> Shipping
                        </p>
                        <StatusBadge tone="good">Shiprocket connected</StatusBadge>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Select
                          value={trackingForm.courier || courier}
                          onValueChange={(v) =>
                            setTrackingForm((prev) => ({ ...prev, courier: v }))
                          }
                        >
                          <SelectTrigger aria-label="Courier" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {couriers.map((c) => (
                              <SelectItem key={c} value={c}>
                                {c}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                          <span className="truncate font-mono">
                            {openMeta.manualAwb ?? open.awb ?? "No AWB yet"}
                          </span>
                          {(openMeta.manualAwb ?? open.awb) ? (
                            <button
                              type="button"
                              aria-label="Copy AWB"
                              onClick={() =>
                                copyText(openMeta.manualAwb ?? open.awb ?? "", "Tracking number")
                              }
                              className="text-forest"
                            >
                              <Copy className="size-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <Input
                          aria-label="Manual AWB"
                          placeholder="AWB / Tracking number"
                          value={trackingForm.awb}
                          onChange={(e) =>
                            setTrackingForm((prev) => ({ ...prev, awb: e.target.value }))
                          }
                          className="h-8 text-xs font-mono"
                        />
                        <Input
                          aria-label="Tracking link"
                          placeholder="https://track.courier.in/..."
                          value={trackingForm.url}
                          onChange={(e) =>
                            setTrackingForm((prev) => ({ ...prev, url: e.target.value }))
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() =>
                            run(
                              "Unable to save tracking",
                              () =>
                                saveShipping({
                                  data: {
                                    id: open.id,
                                    courier: trackingForm.courier,
                                    trackingNumber: trackingForm.awb.trim(),
                                    trackingUrl: trackingForm.url.trim(),
                                  },
                                }),
                              "Courier & tracking saved",
                            )
                          }
                        >
                          Save tracking
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() =>
                            run(
                              "Unable to create shipment",
                              () => shipWithShiprocket({ data: { orderId: open.id } }),
                              "Shiprocket shipment created",
                            )
                          }
                        >
                          Auto-ship with Shiprocket (Create shipment)
                        </Button>
                        {(openMeta.manualAwb ?? open.awb) ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={saving}
                              onClick={() =>
                                run(
                                  "Unable to sync tracking",
                                  () => syncTracking({ data: { orderId: open.id } }),
                                  "Tracking synced",
                                )
                              }
                            >
                              <RefreshCw className="size-3.5" /> Sync tracking
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                const href = trackingForm.url || open.trackingUrl;
                                if (href && href.startsWith("https://")) window.open(href, "_blank", "noopener,noreferrer");
                                else toast.error("Add a tracking link first");
                              }}
                            >
                              Track link <ExternalLink className="size-3.5" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                      <div className="flex items-center gap-2">
                        <Mail className="size-4 text-muted-foreground" />
                        <span className="text-xs font-medium">Email alert</span>
                        <StatusBadge tone={emailStatus === "Sent" ? "good" : "bad"}>
                          {emailStatus}
                        </StatusBadge>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/notifications">View delivery log</Link>
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                      <Button asChild variant="outline">
                        <Link
                          to="/invoice/$orderId"
                          params={{ orderId: open.id }}
                        >
                          <FileText className="size-4" /> Invoice
                        </Link>
                      </Button>
                      {uiStatus !== "Cancelled" && uiStatus !== "Delivered" ? (
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => {
                            setCancelOpen(true);
                          }}
                        >
                          Cancel / Reject order
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </>
              );
            })()
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDestructiveDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel order ${open?.number ?? ""}?`}
        description="Share a short reason for your records before cancelling this order."
        confirmLabel="Confirm cancel"
        showReason
        reasonLabel="Cancellation reason"
        reasonPlaceholder="e.g. Customer requested cancellation via WhatsApp"
        loading={saving}
        onConfirm={async (reason) => {
          if (!open) return;
          await updateStatus(open, "Cancelled", reason?.trim() || undefined);
          setCancelOpen(false);
        }}
      />

      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue refund</DialogTitle>
            <DialogDescription>
              Process a full or partial refund for order {open?.number ?? ""}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field id="refund-amt" label="Refund amount (₹)">
              <Input
                id="refund-amt"
                type="number"
                min="1"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
              />
            </Field>
            <Field id="refund-reason" label="Reason" hint="Recorded in payment history">
              <Input
                id="refund-reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Returned item received / damaged in transit"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRefundOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={async () => {
                if (!open) return;
                const amt = Number(refundAmount);
                if (!amt || amt <= 0) {
                  toast.error("Enter a valid refund amount");
                  return;
                }
                const ok = await run(
                  "Unable to issue refund",
                  () =>
                    refund({
                      data: {
                        id: open.id,
                        amount: amt,
                        reason: refundReason.trim(),
                        idempotencyKey: crypto.randomUUID(),
                      },
                    }),
                  `Refund of ${inr(amt)} processed`,
                );
                if (ok) {
                  setRefundOpen(false);
                  setRefundAmount("");
                  setRefundReason("");
                }
              }}
            >
              Confirm refund
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
