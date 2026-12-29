import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Bell, ExternalLink, Loader2, LogOut, Package, RefreshCw, Search, ShoppingBag, User } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { GOOGLE_MODE, SUPABASE_CONFIGURED } from '@/lib/auth-config';
import { AUTH_MESSAGES, friendlyAuthError } from '@/lib/auth-errors';
import { cancelCustomerOrder, getCustomerNotifications, getCustomerStoreOrders, lookupStorefrontOrder, refreshGuestOrders, type CustomerStoreOrder, type SellerContactInfo } from '@/lib/store.functions';
import { formatMoney, formatPaymentMethod } from '@/lib/order-rules';
import { AuthField, AuthNotice, PasswordField, Spinner } from '@/components/auth-shell';
import { MobileOtpAuth } from '@/components/mobile-otp-auth';
import { OrderTrackingCard } from '@/components/customer-order-tracking';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { toast } from 'sonner';

export type CustomerUserSummary = {
  id: string;
  email: string;
  phone: string;
  fullName: string;
};

export type GuestOrderSnapshot = {
  orderId: string;
  orderNumber: number;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  createdAt: string;
  items: { title: string; quantity: number; price: number }[];
  delivery: {
    name: string;
    phone: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

export function StorefrontCustomerPortal({
  slug,
  storeName,
  sellerContact,
  open,
  onOpenChange,
  customer,
  guestOrders,
  onContinueGuest,
  onAuthChange,
}: {
  slug: string;
  storeName: string;
  sellerContact?: SellerContactInfo | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: CustomerUserSummary | null;
  guestOrders: GuestOrderSnapshot[];
  onContinueGuest?: () => void;
  onAuthChange: (next: CustomerUserSummary | null) => void;
}) {
  const fetchOrders = useServerFn(getCustomerStoreOrders);
  const fetchNotifs = useServerFn(getCustomerNotifications);
  const lookupOrderFn = useServerFn(lookupStorefrontOrder);
  const refreshGuestFn = useServerFn(refreshGuestOrders);
  const cancelOrderFn = useServerFn(cancelCustomerOrder);
  const [tab, setTab] = useState<'orders' | 'account'>(() => (customer || guestOrders.length > 0 ? 'orders' : 'account'));
  const [guestOrdersLive, setGuestOrdersLive] = useState<CustomerStoreOrder[]>([]);
  const [trackRef, setTrackRef] = useState('');
  const [trackContact, setTrackContact] = useState('');
  const [lookupResult, setLookupResult] = useState<CustomerStoreOrder | null>(null);
  const [lookupErr, setLookupErr] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [authMethod, setAuthMethod] = useState<'email' | 'mobile'>('email');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [orders, setOrders] = useState<CustomerStoreOrder[]>([]);
  const [notifications, setNotifications] = useState<{ id: string; orderId: string; orderNumber: string; stage: string; label: string; title: string; body: string; trackingUrl: string | null; createdAt: string }[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersErr, setOrdersErr] = useState('');

  const loadOrders = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setOrders([]);
      setNotifications([]);
      return;
    }
    setOrdersLoading(true);
    setOrdersErr('');
    try {
      const [list, notifs] = await Promise.all([
        fetchOrders({ data: { slug, accessToken: token } }),
        fetchNotifs({ data: { slug, accessToken: token } }).catch(() => []),
      ]);
      setOrders(list);
      setNotifications(notifs);
    } catch (e) {
      setOrdersErr(e instanceof Error ? e.message : 'Could not load your orders.');
    } finally {
      setOrdersLoading(false);
    }
  }, [fetchOrders, fetchNotifs, slug]);

  useEffect(() => {
    if (customer) {
      setTab('orders');
      if (open) {
        void loadOrders();
        const timer = window.setInterval(() => {
          void loadOrders();
        }, 8000);
        return () => window.clearInterval(timer);
      }
      return undefined;
    } else {
      if (guestOrders.length > 0) {
        setTab('orders');
        if (open) {
          const refs = guestOrders
            .filter((g) => g.orderId && g.delivery?.phone)
            .slice(0, 10)
            .map((g) => ({ orderId: g.orderId, phone: g.delivery.phone }));
          if (refs.length > 0) {
            void refreshGuestFn({ data: { slug, refs } }).then(setGuestOrdersLive).catch(() => {});
          }
        }
      } else {
        setTab('account');
      }
      setOrders([]);
      setNotifications([]);
      return undefined;
    }
  }, [customer, guestOrders, open, loadOrders, refreshGuestFn, slug]);

  async function handleGuestLookup(e: FormEvent) {
    e.preventDefault();
    if (!trackRef.trim() || !trackContact.trim()) {
      setLookupErr('Enter your Order # / ID and phone or email.');
      return;
    }
    setLookupLoading(true);
    setLookupErr('');
    try {
      const found = await lookupOrderFn({
        data: { slug, orderRef: trackRef.trim(), contact: trackContact.trim() },
      });
      setLookupResult(found);
    } catch (err) {
      setLookupResult(null);
      setLookupErr(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleCancelOrder(orderId: string, reason: string) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      toast.error('Please sign in again to cancel this order.');
      return;
    }
    setCancellingId(orderId);
    try {
      await cancelOrderFn({ data: { slug, accessToken: token, orderId, reason } });
      toast.success('Order cancelled.');
      await loadOrders();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not cancel this order.');
    } finally {
      setCancellingId(null);
    }
  }

  async function syncUserFromSession() {
    const { data } = await supabase.auth.getUser();
    const u = data.user;
    if (!u) {
      onAuthChange(null);
      return;
    }
    const metaName = typeof u.user_metadata?.['full_name'] === 'string' ? u.user_metadata['full_name'] : '';
    onAuthChange({
      id: u.id,
      email: u.email ?? '',
      phone: u.phone ?? '',
      fullName: metaName,
    });
    setNotice(null);
    setTab('orders');
    await loadOrders();
  }

  async function handleGoogle() {
    if (googleBusy || busy) return;
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
      return;
    }
    setGoogleBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.href, queryParams: { prompt: 'select_account' } },
      });
      if (error) {
        setNotice({ tone: 'error', text: friendlyAuthError(error, 'oauth') });
        setGoogleBusy(false);
      }
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err, 'oauth') });
      setGoogleBusy(false);
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
      return;
    }
    const addr = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      setNotice({ tone: 'error', text: 'Enter a valid email address.' });
      return;
    }
    if (password.length < (emailMode === 'signup' ? 8 : 1)) {
      setNotice({
        tone: 'error',
        text: emailMode === 'signup' ? 'Choose a password with at least 8 characters.' : 'Enter your password.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (emailMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: addr, password });
        if (error) {
          setNotice({ tone: 'error', text: friendlyAuthError(error) });
          return;
        }
        await syncUserFromSession();
      } else {
        if (fullName.trim().length < 2) {
          setNotice({ tone: 'error', text: 'Enter your full name.' });
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: addr,
          password,
          options: {
            emailRedirectTo: window.location.href,
            data: { full_name: fullName.trim() },
          },
        });
        if (error) {
          setNotice({ tone: 'error', text: friendlyAuthError(error) });
          return;
        }
        if (data.session) {
          await syncUserFromSession();
        } else {
          setNotice({
            tone: 'success',
            text: `Verification link sent to ${addr}. Confirm your email, then log in to track your orders.`,
          });
        }
      }
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    onAuthChange(null);
    setOrders([]);
    setNotifications([]);
    setTab('account');
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl">
            {customer ? 'My account & orders' : `Welcome to ${storeName}`}
          </SheetTitle>
          <SheetDescription>
            {customer
              ? `Signed in as ${customer.email || customer.phone}. Track orders from ${storeName} below.`
              : 'Sign in with Google, email, or mobile OTP to save addresses & track orders — or continue as a guest.'}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-5 px-4 pb-8">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/60 p-1">
            <button
              type="button"
              onClick={() => setTab('account')}
              className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'account' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {customer ? 'Account profile' : 'Customer login'}
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'orders' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              My orders ({customer ? orders.length : guestOrders.length})
            </button>
          </div>

          {tab === 'account' && customer && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/35 p-4 text-sm">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <User className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{customer.fullName || 'Valued Customer'}</p>
                    <p className="truncate text-xs text-muted-foreground">{customer.email || customer.phone}</p>
                  </div>
                </div>
              </div>
              <Button variant="outline" className="w-full" onClick={() => setTab('orders')}>
                <ShoppingBag className="size-4" />
                View order history
              </Button>
              <Button variant="ghost" className="w-full text-destructive" onClick={() => void signOut()}>
                <LogOut className="size-4" />
                Sign out
              </Button>
            </div>
          )}

          {tab === 'account' && !customer && (
            <div className="space-y-4">
              {onContinueGuest && (
                <div className="rounded-xl border border-[#8EB69B]/40 bg-[#DAF1DE]/45 p-3.5 text-xs text-[#051F20]">
                  <p className="font-semibold">Checkout is open without signing in</p>
                  <p className="mt-1 text-[#235347]">
                    Create a free customer account to save delivery addresses and track future orders.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2.5 h-8 bg-white text-[#051F20]"
                    onClick={() => {
                      onContinueGuest();
                      onOpenChange(false);
                    }}
                  >
                    Continue as guest
                  </Button>
                </div>
              )}

              {GOOGLE_MODE !== 'off' && (
                <button
                  type="button"
                  onClick={() => void handleGoogle()}
                  disabled={googleBusy || busy}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border bg-background text-sm font-semibold text-foreground shadow-sm transition hover:bg-muted/50 disabled:opacity-60"
                >
                  {googleBusy ? <Spinner className="h-4 w-4" /> : <GoogleIcon />}
                  {googleBusy ? 'Connecting to Google…' : 'Continue with Google'}
                </button>
              )}

              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/50 p-1">
                <button
                  type="button"
                  onClick={() => { setAuthMethod('email'); setNotice(null); }}
                  className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                    authMethod === 'email' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                  }`}
                >
                  Email &amp; password
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMethod('mobile'); setNotice(null); }}
                  className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                    authMethod === 'mobile' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                  }`}
                >
                  Mobile OTP
                </button>
              </div>

              {authMethod === 'mobile' ? (
                <MobileOtpAuth
                  mode="signin"
                  onSuccess={() => {
                    void syncUserFromSession();
                  }}
                />
              ) : (
                <form onSubmit={(e) => void handleEmailSubmit(e)} noValidate className="grid gap-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-muted-foreground">
                      {emailMode === 'signin' ? 'Sign in to your account' : 'Register a new account'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                        setNotice(null);
                      }}
                      className="cursor-pointer font-semibold text-primary hover:underline"
                    >
                      {emailMode === 'signin' ? 'Register instead' : 'Already have an account?'}
                    </button>
                  </div>
                  {emailMode === 'signup' && (
                    <AuthField
                      id="customer-fullname"
                      label="Full name"
                      autoComplete="name"
                      placeholder="Your name"
                      value={fullName}
                      onChange={setFullName}
                      disabled={busy}
                    />
                  )}
                  <AuthField
                    id="customer-email"
                    label="Gmail / Email address"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={setEmail}
                    disabled={busy}
                  />
                  <PasswordField
                    id="customer-password"
                    label="Password"
                    autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                    placeholder={emailMode === 'signup' ? 'At least 8 characters' : 'Your password'}
                    value={password}
                    onChange={setPassword}
                    disabled={busy}
                  />
                  {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
                  <Button type="submit" disabled={busy} className="h-11 w-full">
                    {busy && <Loader2 className="animate-spin" />}
                    {emailMode === 'signin' ? 'Log In' : 'Create Customer Account'}
                  </Button>
                </form>
              )}
            </div>
          )}

          {tab === 'orders' && (
            <div className="space-y-4">
              {customer ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-muted-foreground">Live tracking · {storeName}</p>
                    <div className="flex items-center gap-2">
                      <Link
                        to="/shop/$slug/orders"
                        params={{ slug }}
                        onClick={() => onOpenChange(false)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        Full My Orders page <ExternalLink className="size-3" />
                      </Link>
                      <Button size="sm" variant="ghost" onClick={() => void loadOrders()} disabled={ordersLoading}>
                        <RefreshCw className={`size-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
                        Refresh
                      </Button>
                    </div>
                  </div>
                  {ordersErr && <p className="text-xs text-destructive">{ordersErr}</p>}
                  {ordersLoading && orders.length === 0 ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="animate-spin text-muted-foreground" />
                    </div>
                  ) : orders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                      <Package className="mx-auto mb-2 size-7 opacity-60" />
                      <p className="font-medium text-foreground">No orders found yet</p>
                      <p className="mt-1 text-xs">
                        Orders matching {customer.email || customer.phone} at {storeName} will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {notifications.length > 0 && (
                        <div className="rounded-xl border border-border bg-muted/35 p-3">
                          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <Bell className="size-3.5 text-primary" /> Recent updates
                          </div>
                          <ul className="space-y-1.5">
                            {notifications.slice(0, 4).map((n) => (
                              <li key={n.id} className="rounded-lg bg-background p-2 text-xs">
                                <p className="font-semibold text-foreground">{n.title}</p>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">{n.body}</p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {orders.map((o) => (
                        <OrderTrackingCard
                          key={o.id}
                          order={o}
                          storeName={storeName}
                          sellerContact={sellerContact}
                          cancellingId={cancellingId}
                          onCancel={handleCancelOrder}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <form onSubmit={(e) => void handleGuestLookup(e)} className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3.5 text-xs">
                    <p className="font-semibold text-foreground">Track any order by ID &amp; phone/email</p>
                    <div className="grid gap-2">
                      <Input
                        value={trackRef}
                        onChange={(e) => setTrackRef(e.target.value)}
                        placeholder="Order # (e.g. 1001) or ID"
                        className="h-8 text-xs"
                      />
                      <Input
                        value={trackContact}
                        onChange={(e) => setTrackContact(e.target.value)}
                        placeholder="Phone number or email"
                        className="h-8 text-xs"
                      />
                    </div>
                    {lookupErr && <p className="text-destructive">{lookupErr}</p>}
                    <div className="flex items-center justify-between gap-2">
                      <Button type="submit" size="sm" className="h-8" disabled={lookupLoading}>
                        {lookupLoading ? <Loader2 className="animate-spin" /> : <Search className="size-3.5" />}
                        Track Order
                      </Button>
                      <Link
                        to="/shop/$slug/orders"
                        params={{ slug }}
                        onClick={() => onOpenChange(false)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        Full tracking page <ExternalLink className="size-3" />
                      </Link>
                    </div>
                  </form>
                  {lookupResult && (
                    <OrderTrackingCard
                      order={lookupResult}
                      storeName={storeName}
                      sellerContact={sellerContact}
                    />
                  )}
                  <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs">
                    <p className="font-semibold text-foreground">Recent orders on this device</p>
                    <p className="mt-1 text-muted-foreground">
                      Sign in anytime to view all orders across devices and cancel eligible orders online.
                    </p>
                    <Button size="sm" variant="outline" className="mt-2.5 h-8" onClick={() => setTab('account')}>
                      Sign in / Register
                    </Button>
                  </div>
                  {guestOrdersLive.length > 0 ? (
                    <div className="space-y-3">
                      {guestOrdersLive.map((o) => (
                        <OrderTrackingCard
                          key={o.id}
                          order={o}
                          storeName={storeName}
                          sellerContact={sellerContact}
                        />
                      ))}
                    </div>
                  ) : guestOrders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                      <Package className="mx-auto mb-2 size-7 opacity-60" />
                      <p>No guest orders placed in this browser yet.</p>
                    </div>
                  ) : (
                    <ul className="space-y-3">
                      {guestOrders.map((o) => (
                        <li key={o.orderId} className="rounded-xl border border-border bg-card p-3.5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">Order #{o.orderNumber}</span>
                            <span className="text-xs font-semibold">{formatMoney(o.total)}</span>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">ID: {o.orderId}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {new Date(o.createdAt).toLocaleString('en-IN')} · {formatPaymentMethod(o.paymentMethod)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
