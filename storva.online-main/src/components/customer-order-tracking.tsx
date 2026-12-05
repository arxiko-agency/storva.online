import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  TRACKING_STAGE_LABELS,
  TRACKING_TIMELINE_STEPS,
  formatMoney,
  formatPaymentMethod,
  formatPaymentStatus,
} from '@/lib/order-rules';
import type { CustomerStoreOrder, SellerContactInfo } from '@/lib/store.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function buildWhatsappSellerHref(digits: string, storeName: string, orderNumber?: number): string {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '#';
  const msg = orderNumber
    ? `Hi ${storeName}, I have a question regarding my Order #${orderNumber}.`
    : `Hi ${storeName}, I have a question about your store.`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}

export function OrderTrackingCard({
  order,
  storeName,
  sellerContact,
  onCancel,
  cancellingId,
}: {
  order: CustomerStoreOrder;
  storeName: string;
  sellerContact?: SellerContactInfo | undefined;
  onCancel?: (orderId: string, reason: string) => Promise<void> | void;
  cancellingId?: string | null;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const isCancelled = order.trackingStage === 'cancelled';
  const activeIndex = order.trackingStage === 'cancelled' ? -1 : TRACKING_TIMELINE_STEPS.indexOf(order.trackingStage);
  const isCancelling = cancellingId === order.id;

  async function handleCancel() {
    if (!onCancel) return;
    await onCancel(order.id, reason.trim());
    setConfirmOpen(false);
    setReason('');
  }

  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-foreground">Order #{order.orderNumber}</h3>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isCancelled
                  ? 'border-destructive/35 bg-destructive/10 text-destructive'
                  : 'border-[#163832]/25 bg-[#DAF1DE] text-[#051F20]'
              }`}
            >
              {TRACKING_STAGE_LABELS[order.trackingStage].label}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">Order ID: {order.id}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Placed on {new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <div className="text-right">
          <p className="text-base font-bold text-foreground">{formatMoney(order.total)}</p>
          <p className="text-xs text-muted-foreground">
            {formatPaymentMethod(order.paymentMethod)} · {formatPaymentStatus(order.paymentMethod, order.paymentStatus)}
          </p>
        </div>
      </div>

      {/* 8-status visual order tracking timeline */}
      {isCancelled ? (
        <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/8 p-3.5 text-xs">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <XCircle className="size-4 shrink-0" />
            Order Cancelled
            {order.cancelledAt && (
              <span className="font-normal text-muted-foreground">
                · {new Date(order.cancelledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            )}
          </p>
          <p className="mt-1 text-muted-foreground">
            {order.cancelReason ? `Reason: ${order.cancelReason}` : 'This order was cancelled and inventory has been released.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-border bg-muted/25 p-3.5">
          <p className="mb-3 text-xs font-semibold text-foreground">Live order tracking</p>
          <ol className="grid gap-2.5" aria-label="Order tracking timeline">
            {TRACKING_TIMELINE_STEPS.map((stage, idx) => {
              const reached = idx <= activeIndex;
              const current = idx === activeIndex;
              const meta = TRACKING_STAGE_LABELS[stage];
              return (
                <li key={stage} className="flex items-start gap-2.5 text-xs">
                  <span
                    className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition ${
                      reached
                        ? 'border-[#163832] bg-[#163832] text-white'
                        : 'border-border bg-background text-muted-foreground'
                    }`}
                  >
                    {reached ? <CheckCircle2 className="size-3" /> : <Clock className="size-3" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${reached ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {meta.label}
                      {current && <span className="ml-2 text-[10px] font-medium text-[#163832]">(Current)</span>}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{meta.description}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Shipping / Courier Tracking (never fake) */}
      {!isCancelled && (
        <div className="mt-3 rounded-xl border border-border bg-muted/35 p-3 text-xs">
          {order.courier || order.trackingNumber || order.trackingUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="size-4 text-primary" />
                <div>
                  <p className="font-semibold text-foreground">
                    {order.courier || 'Shipping courier'}
                    {order.trackingNumber ? ` · AWB ${order.trackingNumber}` : ''}
                  </p>
                  {order.shippedAt && (
                    <p className="text-[11px] text-muted-foreground">
                      Dispatched {new Date(order.shippedAt).toLocaleDateString('en-IN')}
                    </p>
                  )}
                </div>
              </div>
              {order.trackingUrl && (
                <a
                  href={order.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  Track shipment <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Package className="size-3.5 shrink-0" />
              Courier tracking details will appear here once the seller dispatches your order.
            </p>
          )}
        </div>
      )}

      {/* Items & Delivery Address */}
      <div className="mt-3 grid gap-3 border-t border-border pt-3 text-xs sm:grid-cols-2">
        <div>
          <p className="mb-1.5 font-semibold text-foreground">Items</p>
          <ul className="space-y-1 text-muted-foreground">
            {order.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="truncate">{item.title} × {item.quantity}</span>
                <span className="font-medium text-foreground">{formatMoney(item.total)}</span>
              </li>
            ))}
          </ul>
        </div>
        {order.delivery && (
          <div>
            <p className="mb-1.5 flex items-center gap-1 font-semibold text-foreground">
              <MapPin className="size-3.5" /> Delivery address
            </p>
            <p className="text-muted-foreground">
              {order.delivery.name}
              {order.delivery.phone ? ` · ${order.delivery.phone}` : ''}
            </p>
            <p className="text-muted-foreground">
              {order.delivery.line1}
              {order.delivery.line2 ? `, ${order.delivery.line2}` : ''}
            </p>
            <p className="text-muted-foreground">
              {order.delivery.city}, {order.delivery.state} - {order.delivery.pincode}
            </p>
          </div>
        )}
      </div>

      {/* Contact seller + policy-enforced cancellation */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap gap-2">
          {sellerContact?.phoneE164 && (
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
              <a href={`tel:${sellerContact.phoneE164}`}>
                <Phone className="size-3.5" />
                Call seller
              </a>
            </Button>
          )}
          {sellerContact?.whatsappDigits && (
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
              <a
                href={buildWhatsappSellerHref(sellerContact.whatsappDigits, storeName, order.orderNumber)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-3.5" />
                WhatsApp seller
              </a>
            </Button>
          )}
        </div>

        {onCancel && order.canCancel ? (
          confirmOpen ? (
            <div className="flex w-full flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 sm:mt-1">
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                maxLength={200}
                className="h-8 bg-background text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmOpen(false)} disabled={isCancelling}>
                  Keep order
                </Button>
                <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => void handleCancel()} disabled={isCancelling}>
                  {isCancelling && <Loader2 className="animate-spin" />}
                  Confirm cancellation
                </Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive hover:text-destructive" onClick={() => setConfirmOpen(true)}>
              Cancel order
            </Button>
          )
        ) : (
          !isCancelled && order.cancelPolicyMessage && (
            <p className="text-[11px] text-muted-foreground">{order.cancelPolicyMessage}</p>
          )
        )}
      </div>
    </article>
  );
}
