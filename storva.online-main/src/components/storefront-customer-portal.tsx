import { Link } from "@tanstack/react-router";
import { ExternalLink, LogOut, Search, ShoppingBag, User } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { OrderTrackingCard } from "@/components/customer-order-tracking";
import { Field } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { authCallbackUrl, rememberRedirect, safeRedirect } from "@/lib/auth-redirect";
import { buildOpenInChromeUrl, detectInAppBrowser } from "@/lib/in-app-browser";
import { getCustomerStoreOrders, lookupStorefrontOrder } from "@/lib/store.functions";
import { toStorefrontOrder, type StorefrontOrderRecord } from "@/lib/storefront-orders";

export function StorefrontCustomerPortal({
  open,
  onOpenChange,
  slug,
  storeName,
  sellerPhone,
  orders,
  onCancelOrder,
  checkoutOpen = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  slug: string;
  storeName: string;
  sellerPhone: string;
  orders: StorefrontOrderRecord[];
  onCancelOrder: (orderId: string, reason: string) => void | Promise<void>;
  checkoutOpen?: boolean;
}) {
  const [signedInUser, setSignedInUser] = useState<{ name: string; contact: string } | null>(null);
  const [accountOrders, setAccountOrders] = useState<StorefrontOrderRecord[]>([]);
  const [authBusy, setAuthBusy] = useState(false);

  const loadAccount = useCallback(
    async (session: { access_token: string; user: { email?: string | null; phone?: string | null; user_metadata?: Record<string, unknown> } } | null) => {
      if (!session) {
        setSignedInUser(null);
        setAccountOrders([]);
        return;
      }
      const u = session.user;
      const fullName = typeof u.user_metadata?.["full_name"] === "string" ? (u.user_metadata["full_name"] as string) : "";
      setSignedInUser({ name: fullName || u.email || u.phone || "Shopper", contact: u.email || u.phone || "" });
      try {
        const rows = await getCustomerStoreOrders({ data: { slug, accessToken: session.access_token } });
        setAccountOrders(rows.map((r) => toStorefrontOrder(r, u.email ?? "")));
      } catch {
        setAccountOrders([]);
      }
    },
    [slug],
  );

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => loadAccount(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      void loadAccount(session);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadAccount]);

  const authAction = async (fn: () => Promise<string | void>) => {
    setAuthBusy(true);
    try {
      const msg = await fn();
      if (msg) toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  };

  const allOrders = [...accountOrders, ...orders.filter((o) => !accountOrders.some((a) => a.id === o.id))];
  const [authTab, setAuthTab] = useState<"email" | "otp">("email");
  const [emailMode, setEmailMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otpStep, setOtpStep] = useState<"phone" | "code">("phone");
  const [otp, setOtp] = useState("");

  const [lookupOrder, setLookupOrder] = useState("");
  const [lookupContact, setLookupContact] = useState("");
  const [foundOrder, setFoundOrder] = useState<StorefrontOrderRecord | null>(null);
  const [lookupError, setLookupError] = useState("");

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const row = await lookupStorefrontOrder({
        data: { slug, orderRef: lookupOrder.trim().replace("#", ""), contact: lookupContact.trim() },
      });
      setLookupError("");
      setFoundOrder(toStorefrontOrder(row, lookupContact.includes("@") ? lookupContact.trim() : ""));
    } catch (err) {
      setFoundOrder(null);
      setLookupError(err instanceof Error ? err.message : "No matching order found.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{signedInUser ? "Customer account" : "Account & orders"}</SheetTitle>
          <SheetDescription>{storeName} shopper portal</SheetDescription>
        </SheetHeader>

        <Tabs defaultValue={signedInUser ? "orders" : "account"} className="mt-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="account">
              {signedInUser ? "Account profile" : "Customer login"}
            </TabsTrigger>
            <TabsTrigger value="orders">My orders ({allOrders.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="account" className="mt-4 space-y-4">
            {signedInUser ? (
              <div className="space-y-4 rounded-xl border p-4">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-full bg-forest-soft text-forest">
                    <User className="size-5" />
                  </span>
                  <div>
                    <p className="font-medium">{signedInUser.name}</p>
                    <p className="text-xs text-muted-foreground">{signedInUser.contact}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/shop/$slug/orders"
                      params={{ slug }}
                      onClick={() => onOpenChange(false)}
                    >
                      View order history
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    onClick={() => authAction(async () => { await supabase.auth.signOut(); return "Signed out"; })}
                  >
                    <LogOut className="size-3.5" /> Sign out
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {checkoutOpen ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-forest-soft p-3 text-xs">
                    <span>Checkout is open without signing in.</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenChange(false)}
                    >
                      Continue as guest
                    </Button>
                  </div>
                ) : null}

                {(() => {
                  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
                  const inApp = detectInAppBrowser(ua);
                  if (!inApp.isInApp || typeof window === "undefined") return null;
                  return (
                    <div className="space-y-2 rounded-lg border border-forest/20 bg-forest-soft p-3 text-xs">
                      <p className="font-medium text-foreground">
                        Google blocks sign-in inside {inApp.appName ?? "in-app"} browsers.
                      </p>
                      <a
                        href={buildOpenInChromeUrl(window.location.href, ua)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-forest px-3 py-1.5 font-medium text-primary-foreground"
                      >
                        <ExternalLink className="size-3.5" /> Open in Chrome
                      </a>
                    </div>
                  );
                })()}

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={authBusy}
                  onClick={() =>
                    authAction(async () => {
                      const backTo = safeRedirect(
                        window.location.pathname + window.location.search,
                        `/shop/${slug}`,
                      );
                      rememberRedirect(backTo);
                      const { error } = await supabase.auth.signInWithOAuth({
                        provider: "google",
                        options: { redirectTo: authCallbackUrl(window.location.origin) },
                      });
                      if (error) throw error;
                    })
                  }
                >
                  Continue with Google
                </Button>

                <Tabs
                  value={authTab}
                  onValueChange={(v) => setAuthTab(v as "email" | "otp")}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="email">Email &amp; password</TabsTrigger>
                    <TabsTrigger value="otp">Mobile OTP</TabsTrigger>
                  </TabsList>

                  <TabsContent value="email" className="mt-3">
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void authAction(async () => {
                          if (emailMode === "signin") {
                            const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
                            if (error) throw error;
                            return "Signed in";
                          }
                          const { data, error } = await supabase.auth.signUp({
                            email: email.trim(),
                            password,
                            options: { data: { full_name: name.trim() }, emailRedirectTo: window.location.href },
                          });
                          if (error) throw error;
                          return data.session ? "Account created" : "Check your email to confirm your account, then sign in.";
                        });
                      }}
                    >
                      {emailMode === "signup" ? (
                        <Field id="cust-name" label="Full name">
                          <Input
                            id="cust-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                          />
                        </Field>
                      ) : null}
                      <Field id="cust-email" label="Email">
                        <Input
                          id="cust-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </Field>
                      <Field id="cust-pw" label="Password">
                        <Input
                          id="cust-pw"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                      </Field>
                      <Button type="submit" disabled={authBusy} className="w-full bg-forest text-primary-foreground">
                        {emailMode === "signin" ? "Sign in" : "Create account"}
                      </Button>
                      <button
                        type="button"
                        onClick={() =>
                          setEmailMode((m) => (m === "signin" ? "signup" : "signin"))
                        }
                        className="w-full text-center text-xs text-forest hover:underline"
                      >
                        {emailMode === "signin"
                          ? "New shopper? Create an account"
                          : "Already have an account? Sign in"}
                      </button>
                    </form>
                  </TabsContent>

                  <TabsContent value="otp" className="mt-3">
                    {otpStep === "phone" ? (
                      <form
                        className="space-y-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void authAction(async () => {
                            const { error } = await supabase.auth.signInWithOtp({ phone: `+91${phone.replace(/\D/g, "").slice(-10)}` });
                            if (error) throw error;
                            setOtpStep("code");
                            return "OTP sent";
                          });
                        }}
                      >
                        <Field id="cust-phone" label="Mobile number (+91)">
                          <Input
                            id="cust-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="10-digit mobile number"
                            required
                          />
                        </Field>
                        <Button type="submit" className="w-full bg-forest text-primary-foreground">
                          Send OTP
                        </Button>
                      </form>
                    ) : (
                      <form
                        className="space-y-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void authAction(async () => {
                            const { error } = await supabase.auth.verifyOtp({
                              phone: `+91${phone.replace(/\D/g, "").slice(-10)}`,
                              token: otp,
                              type: "sms",
                            });
                            if (error) throw error;
                            setOtpStep("phone");
                            setOtp("");
                            return "Verified & signed in";
                          });
                        }}
                      >
                        <p className="text-xs text-muted-foreground">
                          Enter 6-digit OTP sent to +91 {phone} .
                        </p>
                        <div className="flex justify-center">
                          <InputOTP maxLength={6} value={otp} onChange={setOtp}>
                            <InputOTPGroup>
                              {[0, 1, 2, 3, 4, 5].map((i) => (
                                <InputOTPSlot key={i} index={i} />
                              ))}
                            </InputOTPGroup>
                          </InputOTP>
                        </div>
                        <Button
                          type="submit"
                          disabled={otp.length < 6}
                          className="w-full bg-forest text-primary-foreground"
                        >
                          Verify &amp; Login
                        </Button>
                      </form>
                    )}
                  </TabsContent>
                </Tabs>
              </div>
            )}
          </TabsContent>

          <TabsContent value="orders" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Track any order by ID &amp; phone/email
              </p>
              <Link
                to="/shop/$slug/orders"
                params={{ slug }}
                onClick={() => onOpenChange(false)}
                className="text-xs font-medium text-forest hover:underline"
              >
                Full My Orders page →
              </Link>
            </div>

            <form className="space-y-2 rounded-xl border p-3" onSubmit={handleLookup}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  placeholder="Order # or Order ID"
                  value={lookupOrder}
                  onChange={(e) => setLookupOrder(e.target.value)}
                />
                <Input
                  placeholder="Phone or email"
                  value={lookupContact}
                  onChange={(e) => setLookupContact(e.target.value)}
                />
              </div>
              {lookupError ? <p className="text-xs text-danger">{lookupError}</p> : null}
              <Button type="submit" size="sm" variant="outline" className="w-full">
                <Search className="size-3.5" /> Track order
              </Button>
            </form>

            {foundOrder ? (
              <OrderTrackingCard
                order={foundOrder}
                sellerPhone={sellerPhone}
                storeName={storeName}
                onCancel={onCancelOrder}
              />
            ) : null}

            <div className="space-y-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Your orders
              </p>
              {allOrders.length === 0 ? (
                <div className="rounded-xl border p-6 text-center text-xs text-muted-foreground">
                  <ShoppingBag className="mx-auto mb-2 size-5 text-forest" />
                  No orders on this device yet.
                </div>
              ) : (
                allOrders.map((o) => (
                  <OrderTrackingCard
                    key={o.id}
                    order={o}
                    sellerPhone={sellerPhone}
                    storeName={storeName}
                    onCancel={onCancelOrder}
                  />
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
