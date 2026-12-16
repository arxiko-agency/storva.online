import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, RefreshCw, Search, ShoppingBag, User } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { OrderTrackingCard } from "@/components/customer-order-tracking";
import { EmptyState, panel } from "@/components/dash";
import { StorefrontCustomerPortal } from "@/components/storefront-customer-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getStorefront, lookupStorefrontOrder } from "@/lib/store.functions";
import {
  cancelOrderAsCustomer,
  toStorefrontOrder,
  useGuestOrders,
  type StorefrontOrderRecord,
} from "@/lib/storefront-orders";
import { pageHead } from "@/lib/head";

const storeQuery = (slug: string) =>
  queryOptions({
    queryKey: ["storefront", slug.toLowerCase()],
    queryFn: () => getStorefront({ data: { slug } }),
  });

export const Route = createFileRoute("/shop/$slug_/orders")({
  validateSearch: (search: Record<string, unknown>): { t?: string } => ({
    ...(typeof search["t"] === "string" && search["t"].trim() ? { t: search["t"].trim() } : {}),
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(storeQuery(params.slug)),
  head: () => pageHead("Track order", "Track your order status and delivery updates on STORVA."),
  component: StorefrontOrdersPage,
});

function StorefrontOrdersPage() {
  const { slug } = Route.useParams();
  const { t: privateToken } = Route.useSearch();
  const { data: store } = useSuspenseQuery(storeQuery(slug));
  const meta = {
    name: store?.store_name ?? slug,
    phone: store?.sellerContact.phoneDisplay || store?.sellerContact.phoneE164 || "",
    email: store?.sellerContact.email ?? "",
    refundPolicy: store?.refundPolicy ?? "",
  };

  const { orders, loading, refresh } = useGuestOrders(slug);
  const [orderQuery, setOrderQuery] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [matched, setMatched] = useState<StorefrontOrderRecord | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [portalOpen, setPortalOpen] = useState(false);

  useEffect(() => {
    if (!privateToken || privateToken.length < 24) return;
    let active = true;
    lookupStorefrontOrder({ data: { slug, trackingToken: privateToken } })
      .then((row) => {
        if (!active) return;
        setLookupError("");
        setMatched(toStorefrontOrder(row));
      })
      .catch((err) => {
        if (!active) return;
        setMatched(null);
        setLookupError(err instanceof Error ? err.message : "Tracking link not found.");
      });
    return () => {
      active = false;
    };
  }, [slug, privateToken]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const row = await lookupStorefrontOrder({
        data: { slug, orderRef: orderQuery.trim().replace("#", ""), contact: contactQuery.trim() },
      });
      setLookupError("");
      setMatched(toStorefrontOrder(row, contactQuery.includes("@") ? contactQuery.trim() : ""));
    } catch (err) {
      setMatched(null);
      setLookupError(err instanceof Error ? err.message : "Order not found.");
    }
  };

  const handleCancelOrder = async (orderId: string, reason: string) => {
    try {
      await cancelOrderAsCustomer(slug, orderId, reason);
      toast.success("Order cancelled");
      setMatched((m) => (m?.id === orderId ? { ...m, stage: "cancelled", cancelReason: reason } : m));
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel this order.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-surface px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm">
            <Link to="/shop/$slug" params={{ slug }}>
              <ArrowLeft className="size-4" /> Back to {meta.name}
            </Link>
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={async () => {
                await refresh();
                toast.success("Order statuses refreshed");
              }}
            >
              <RefreshCw className="size-3.5" /> Refresh status
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-forest text-primary-foreground"
              onClick={() => setPortalOpen(true)}
            >
              <User className="size-3.5" /> Account / Sign in
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <section className={`${panel} p-6`}>
          <h1 className="text-xl font-semibold">Track your order</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter your order number and phone or email to view live status .
          </p>
          <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={handleTrack}>
            <Input
              aria-label="Order number or ID"
              placeholder="Order # or Order ID"
              value={orderQuery}
              onChange={(e) => setOrderQuery(e.target.value)}
            />
            <Input
              aria-label="Phone or email"
              placeholder="Phone or email"
              value={contactQuery}
              onChange={(e) => setContactQuery(e.target.value)}
            />
            <Button type="submit" className="bg-forest text-primary-foreground">
              <Search className="size-4" /> Track Order
            </Button>
          </form>
          {lookupError ? (
            <p role="alert" className="mt-3 text-xs text-danger">
              {lookupError}
            </p>
          ) : null}
        </section>

        {matched ? (
          <OrderTrackingCard
            order={matched}
            slug={slug}
            sellerPhone={meta.phone}
            sellerEmail={meta.email}
            refundPolicy={meta.refundPolicy}
            storeName={meta.name}
            onCancel={handleCancelOrder}
          />
        ) : null}

        <section className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Recent orders on this device
          </h2>
          {orders.length === 0 ? (
            <section className={panel}>
              <EmptyState
                icon={ShoppingBag}
                title="No orders yet"
                description="Orders placed from this browser appear here automatically."
              >
                <Button asChild className="bg-forest text-primary-foreground">
                  <Link to="/shop/$slug" params={{ slug }}>
                    Browse products
                  </Link>
                </Button>
              </EmptyState>
            </section>
          ) : (
            orders.map((order) => (
              <OrderTrackingCard
                key={order.id}
                order={order}
                slug={slug}
                sellerPhone={meta.phone}
                sellerEmail={meta.email}
                refundPolicy={meta.refundPolicy}
                storeName={meta.name}
                onCancel={handleCancelOrder}
              />
            ))
          )}
        </section>
      </main>

      <StorefrontCustomerPortal
        open={portalOpen}
        onOpenChange={setPortalOpen}
        slug={slug}
        storeName={meta.name}
        sellerPhone={meta.phone}
        orders={orders}
        onCancelOrder={handleCancelOrder}
      />
    </div>
  );
}
