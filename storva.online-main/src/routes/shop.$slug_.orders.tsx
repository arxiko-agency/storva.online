import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bell, Loader2, Package, RefreshCw, Store } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cancelCustomerOrder, getCustomerNotifications, getCustomerStoreOrders, getStorefront, type CustomerStoreOrder } from '@/lib/store.functions';
import { OrderTrackingCard } from '@/components/customer-order-tracking';
import { StorefrontCustomerPortal, type CustomerUserSummary, type GuestOrderSnapshot } from '@/components/storefront-customer-portal';
import { Button } from '@/components/ui/button';

const storeQuery = (slug: string) =>
  queryOptions({
    queryKey: ['storefront', slug.toLowerCase()],
    queryFn: () => getStorefront({ data: { slug } }),
  });

export const Route = createFileRoute('/shop/$slug_/orders')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(storeQuery(params.slug)),
  head: ({ loaderData }) => ({
    meta: [{ title: `My Orders · ${loaderData?.store_name ?? 'Store'} | STORVA` }],
  }),
  component: CustomerOrdersPage,
});

function CustomerOrdersPage() {
  const { slug } = Route.useParams();
  const { data: store } = useSuspenseQuery(storeQuery(slug));
  const fetchOrders = useServerFn(getCustomerStoreOrders);
  const fetchNotifs = useServerFn(getCustomerNotifications);
  const cancelFn = useServerFn(cancelCustomerOrder);

  const [customer, setCustomer] = useState<CustomerUserSummary | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [orders, setOrders] = useState<CustomerStoreOrder[]>([]);
  const [notifications, setNotifications] = useState<{ id: string; orderId: string; orderNumber: string; stage: string; label: string; title: string; body: string; trackingUrl: string | null; createdAt: string }[]>([]);
  const [guestOrders, setGuestOrders] = useState<GuestOrderSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [portalOpen, setPortalOpen] = useState(false);

  const guestKey = `storva-guest-orders-${slug.toLowerCase()}`;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(guestKey) ?? '[]');
      if (Array.isArray(saved)) setGuestOrders(saved as GuestOrderSnapshot[]);
    } catch { /* ignore */ }
  }, [guestKey]);

  const loadOrders = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [rows, notifs] = await Promise.all([
        fetchOrders({ data: { slug, accessToken: token } }),
        fetchNotifs({ data: { slug, accessToken: token } }).catch(() => []),
      ]);
      setOrders(rows);
      setNotifications(notifs);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your orders.');
    } finally {
      setLoading(false);
    }
  }, [fetchOrders, fetchNotifs, slug]);

  useEffect(() => {
    let active = true;
    const apply = (u: { id: string; email?: string; phone?: string; user_metadata?: Record<string, unknown> } | null) => {
      if (!active) return;
      if (!u) {
        setCustomer(null);
        setAuthReady(true);
        return;
      }
      setCustomer({
        id: u.id,
        email: u.email ?? '',
        phone: u.phone ?? '',
        fullName: typeof u.user_metadata?.['full_name'] === 'string' ? u.user_metadata['full_name'] : '',
      });
      setAuthReady(true);
    };

    void supabase.auth.getUser().then(({ data }) => apply(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => apply(session?.user ?? null));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!customer) return;
    void loadOrders();
    const poll = window.setInterval(() => {
      void loadOrders();
    }, 8000);
    return () => window.clearInterval(poll);
  }, [customer, loadOrders]);

  async function handleCancelOrder(orderId: string, reason: string) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      toast.error('Sign in to cancel your order.');
      return;
    }
    setCancellingId(orderId);
    try {
      await cancelFn({ data: { slug, accessToken: token, orderId, reason } });
      toast.success('Order cancelled.');
      await loadOrders();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not cancel this order.');
    } finally {
      setCancellingId(null);
    }
  }

  if (!store) {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <Store className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 font-display text-2xl font-semibold">Shop not found</h1>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7FCF8] text-[#051F20]">
      <header className="border-b border-[#163832]/12 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-5">
          <Link to="/shop/$slug" params={{ slug }} className="inline-flex items-center gap-2 text-sm font-semibold text-[#163832] hover:underline">
            <ArrowLeft className="size-4" />
            Back to {store.store_name}
          </Link>
          <div className="flex items-center gap-2">
            {customer && (
              <Button size="sm" variant="outline" onClick={() => void loadOrders()} disabled={loading}>
                <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh status
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setPortalOpen(true)}>
              {customer ? 'Account' : 'Sign in'}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#235347]">{store.store_name}</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-[#051F20]">My Orders &amp; Tracking</h1>
            <p className="mt-1 text-sm text-[#235347]">Live status updates refresh automatically whenever the seller updates your order.</p>
          </div>
        </div>

        {!authReady ? (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-[#163832]" />
          </div>
        ) : !customer ? (
          <section className="rounded-2xl border border-[#8EB69B]/40 bg-white p-6 text-center shadow-xs sm:p-8">
            <Package className="mx-auto size-10 text-[#163832]" />
            <h2 className="mt-3 text-lg font-semibold text-[#051F20]">Sign in to track your orders live</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#235347]">
              Log in with Google, your email, or mobile OTP to see live 8-step order progress, delivery details, and cancellation options at {store.store_name}.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button onClick={() => setPortalOpen(true)}>Sign in / Register</Button>
              <Button variant="outline" asChild>
                <Link to="/shop/$slug" params={{ slug }}>Return to store</Link>
              </Button>
            </div>
            {guestOrders.length > 0 && (
              <div className="mt-8 border-t border-border pt-6 text-left">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#235347]">Recent guest orders on this device</p>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {guestOrders.map((o) => (
                    <li key={o.orderId} className="rounded-xl border border-border bg-[#F7FCF8] p-3.5 text-xs">
                      <p className="font-semibold text-[#051F20]">Order #{o.orderNumber} · {o.delivery.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">ID: {o.orderId}</p>
                      <p className="mt-1 text-muted-foreground">{new Date(o.createdAt).toLocaleString('en-IN')}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-destructive/30 bg-white p-6 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => void loadOrders()}>Try again</Button>
          </div>
        ) : loading && orders.length === 0 ? (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-[#163832]" />
          </div>
        ) : orders.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-[#8EB69B]/50 bg-white p-8 text-center">
            <Package className="mx-auto size-10 text-[#235347]/70" />
            <h2 className="mt-3 text-lg font-semibold text-[#051F20]">No orders yet at {store.store_name}</h2>
            <p className="mt-1 text-sm text-[#235347]">
              Orders placed with {customer.email || customer.phone} will appear here immediately with live tracking.
            </p>
            <Button className="mt-5" asChild>
              <Link to="/shop/$slug" params={{ slug }}>Browse products</Link>
            </Button>
          </section>
        ) : (
          <div className="grid gap-4">
            {notifications.length > 0 && (
              <section className="rounded-2xl border border-[#8EB69B]/40 bg-white p-4 shadow-xs">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#235347]">
                  <Bell className="size-3.5 text-[#163832]" />
                  Order Updates &amp; Notifications
                </div>
                <ul className="space-y-2">
                  {notifications.slice(0, 6).map((n) => (
                    <li key={n.id} className="rounded-xl border border-border/70 bg-[#F7FCF8] px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#051F20]">{n.title}</span>
                        <span className="text-[11px] text-muted-foreground">{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                      </div>
                      <p className="mt-0.5 text-[#235347]">{n.body}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {orders.map((order) => (
              <OrderTrackingCard
                key={order.id}
                order={order}
                storeName={store.store_name}
                sellerContact={store.sellerContact}
                cancellingId={cancellingId}
                onCancel={handleCancelOrder}
              />
            ))}
          </div>
        )}
      </main>

      <StorefrontCustomerPortal
        slug={slug}
        storeName={store.store_name}
        sellerContact={store.sellerContact}
        open={portalOpen}
        onOpenChange={setPortalOpen}
        customer={customer}
        guestOrders={guestOrders}
        onAuthChange={setCustomer}
      />
    </div>
  );
}
