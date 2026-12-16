import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  Phone,
  Truck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { StatusBadge, type Tone } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr } from "@/lib/format";
import {
  TRACKING_TIMELINE_STEPS,
  type StorefrontOrderRecord,
  type TrackingStage,
} from "@/lib/storefront-orders";
import { cn } from "@/lib/utils";

const STAGE_LABEL: Record<TrackingStage, { label: string; tone: Tone }> = {
  placed: { label: "Placed", tone: "warn" },
  confirmed: { label: "Confirmed", tone: "info" },
  processing: { label: "Processing", tone: "info" },
  packed: { label: "Packed", tone: "info" },
  shipped: { label: "Shipped", tone: "info" },
  out_for_delivery: { label: "Out for delivery", tone: "info" },
  delivered: { label: "Delivered", tone: "good" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export function OrderTrackingCard({
  order,
  slug,
  sellerPhone,
  sellerEmail,
  refundPolicy,
  storeName,
  onCancel,
}: {
  order: StorefrontOrderRecord;
  slug?: string;
  sellerPhone: string;
  sellerEmail?: string;
  refundPolicy?: string;
  storeName: string;
  onCancel?: (orderId: string, reason: string) => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const privateLink =
    slug && order.trackingToken && typeof window !== "undefined"
      ? `${window.location.origin}/shop/${slug}/orders?t=${encodeURIComponent(order.trackingToken)}`
      : slug && order.trackingToken
        ? `/shop/${slug}/orders?t=${encodeURIComponent(order.trackingToken)}`
        : "";

  const currentIdx =
    order.stage === "cancelled"
      ? -1
      : TRACKING_TIMELINE_STEPS.findIndex((s) => s.stage === order.stage);

  const canCancel =
    order.stage !== "shipped" &&
    order.stage !== "out_for_delivery" &&
    order.stage !== "delivered" &&
    order.stage !== "cancelled";

  const badge = STAGE_LABEL[order.stage];

  return (
    <article className="space-y-4 rounded-xl border bg-surface p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">Order {order.orderNumber}</h3>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {order.id} · Placed {order.placedAt}
          </p>
        </div>
        <div className="text-right">
          <p className="text-base font-semibold">{inr(order.total)}</p>
          <p className="text-xs text-muted-foreground">
            {order.paymentMethod} · {order.paymentStatusLabel}
          </p>
          {order.utrReference ? (
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              Ref/UTR: {order.utrReference}
            </p>
          ) : null}
        </div>
      </div>

      {order.stage === "cancelled" ? (
        <div className="rounded-lg border border-danger/30 bg-danger-soft p-3.5 text-xs text-danger">
          <p className="flex items-center gap-1.5 font-semibold">
            <XCircle className="size-4" /> Order Cancelled
          </p>
          {order.cancelReason ? <p className="mt-1">Reason: {order.cancelReason}</p> : null}
        </div>
      ) : (
        <ol className="space-y-2.5" aria-label="Order tracking timeline">
          {TRACKING_TIMELINE_STEPS.map((step, i) => {
            const reached = i <= currentIdx;
            const current = i === currentIdx;
            return (
              <li key={step.stage} className="flex items-start gap-3">
                {reached ? (
                  <CheckCircle2
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      current ? "text-forest" : "text-forest/70",
                    )}
                  />
                ) : (
                  <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
                )}
                <div className="min-w-0 flex-1">
                  <p className={cn("text-xs font-medium", !reached && "text-muted-foreground")}>
                    {step.label}
                    {current ? <span className="ml-1.5 text-forest">(Current)</span> : null}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{step.description}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="rounded-lg bg-secondary/60 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Truck className="size-3.5 text-forest" />
            {order.awb
              ? `${order.courier ?? "Courier"} · AWB ${order.awb}`
              : "Awaiting courier dispatch"}
          </span>
          {order.awb && order.trackingUrl ? (
            <button
              type="button"
              onClick={() => {
                if (order.trackingUrl?.startsWith("https://")) window.open(order.trackingUrl, "_blank", "noopener,noreferrer");
              }}
              className="inline-flex items-center gap-1 text-forest hover:underline"
            >
              Track shipment <ExternalLink className="size-3" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 border-t pt-4 text-xs sm:grid-cols-2">
        <div>
          <p className="font-medium uppercase tracking-wider text-muted-foreground">Items</p>
          <ul className="mt-2 space-y-1">
            {order.items.map((item, idx) => (
              <li key={idx} className="flex justify-between">
                <span>
                  {item.name}
                  {item.variant ? ` (${item.variant})` : ""} × {item.qty}
                </span>
                <span className="font-medium">{inr(item.price * item.qty)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-medium uppercase tracking-wider text-muted-foreground">
            Delivery address
          </p>
          <p className="mt-2 font-medium">{order.customerName}</p>
          <p className="text-muted-foreground">{order.address}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div className="flex flex-wrap gap-2">
          {sellerPhone ? (
            <Button asChild size="sm" variant="outline">
              <a href={`tel:${sellerPhone.replace(/\s+/g, "")}`}>
                <Phone className="size-3.5" /> Call seller
              </a>
            </Button>
          ) : null}
          {sellerPhone ? (
            <Button asChild size="sm" variant="outline">
              <a
                href={`https://wa.me/${sellerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                  `Hi ${storeName}, checking on order ${order.orderNumber}`,
                )}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-3.5" /> WhatsApp seller
              </a>
            </Button>
          ) : null}
          {sellerEmail ? (
            <Button asChild size="sm" variant="outline">
              <a href={`mailto:${sellerEmail}`}>
                <Mail className="size-3.5" /> Email seller
              </a>
            </Button>
          ) : null}
          {privateLink ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard?.writeText(privateLink).catch(() => {});
                setCopiedLink(true);
                toast.success("Private tracking link copied");
                setTimeout(() => setCopiedLink(false), 1800);
              }}
            >
              {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy tracking link
            </Button>
          ) : null}
        </div>

        {onCancel ? (
          canCancel ? (
            cancelling ? (
              <div className="flex w-full flex-wrap items-center gap-2 pt-2">
                <Input
                  value={reason}
                  maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional reason for cancelling…"
                  className="h-8 flex-1 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCancelling(false)}
                >
                  Keep order
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    onCancel(order.id, reason.trim() || "Cancelled by customer");
                    setCancelling(false);
                  }}
                >
                  Confirm cancellation
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setCancelling(true)}
              >
                Cancel order
              </Button>
            )
          ) : (
            <span className="text-xs text-muted-foreground">
              {order.stage === "cancelled"
                ? "Order cancelled"
                : "Already dispatched — contact seller to modify"}
            </span>
          )
        ) : null}
      </div>

      {refundPolicy ? (
        <div className="rounded-lg border bg-surface-subtle p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Refund &amp; cancellation policy</p>
          <p className="mt-0.5 whitespace-pre-line">{refundPolicy}</p>
        </div>
      ) : null}
    </article>
  );
}
