import { friendlyAuthError } from "@/lib/auth-errors";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import { Loader2, Save, Plus, Trash2, RefreshCw, LogOut, ShieldCheck, Landmark, Globe2, Lock, Crown, Sparkles, CheckCircle2, ArrowRight, Ticket, QrCode, Smartphone, MessageSquare, Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { StoreProfileSettings } from "@/components/store-profile-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getBillingOverview, redeemSubscriptionCoupon } from "@/lib/billing.functions";
import { getBankAccount, getCommerceSettings, saveBankAccount, saveCommerceSettings } from "@/lib/commerce.functions";
import { getNotificationPrefs, saveNotificationPrefs, listAuditLog, type Prefs } from "@/lib/notifications.functions";
import { GST_RATES, INDIAN_STATES, INTERNATIONAL_CURRENCIES, commerceSchema, type CommerceInput, type Region } from "@/lib/pricing-rules";
import { UPI_VPA_RE, bankAccountSchema, buildUpiPaymentUri, normalizeAccountNumber, normalizeIfsc } from "@/lib/bank-account-rules";
import { formatMoney } from "@/lib/order-rules";

const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => <label className="grid gap-1.5 text-sm"><span className="font-medium">{label}</span>{children}{hint && <span className="text-xs text-muted-foreground">{hint}</span>}</label>;
const Toggle = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => <label className="flex items-start justify-between gap-4 text-sm"><span><span className="font-medium">{label}</span>{hint && <span className="block text-muted-foreground">{hint}</span>}</span><Switch checked={checked} onCheckedChange={onChange} aria-label={label} /></label>;
const Loading = () => <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary" /></div>;
const Failed = ({ message, retry }: { message: string; retry: () => void }) => <div role="alert" className="p-6 text-destructive">{message} <Button variant="outline" size="sm" onClick={retry}><RefreshCw />Try again</Button></div>;
const money = (v: string) => (v.trim() === "" ? null : Number(v));

function CommerceForm() {
  const get = useServerFn(getCommerceSettings), save = useServerFn(saveCommerceSettings);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["commerce-settings"], queryFn: () => get() });
  const [f, setF] = useState<(Omit<CommerceInput, "shippingFlatRate" | "freeShippingAbove" | "codFee" | "codMaxOrder"> & { shippingFlatRate: string; freeShippingAbove: string; codFee: string; codMaxOrder: string }) | null>(null);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const [upiQrPreview, setUpiQrPreview] = useState<string>("");
  useEffect(() => { if (q.data) setF({ ...q.data, merchantUpiId: q.data.merchantUpiId ?? "", merchantUpiName: q.data.merchantUpiName ?? "", merchantUpiNote: q.data.merchantUpiNote ?? "", businessState: q.data.businessState as CommerceInput["businessState"], shippingFlatRate: String(q.data.shippingFlatRate), freeShippingAbove: q.data.freeShippingAbove === null ? "" : String(q.data.freeShippingAbove), codFee: String(q.data.codFee), codMaxOrder: q.data.codMaxOrder === null ? "" : String(q.data.codMaxOrder) }); }, [q.data]);
  useEffect(() => {
    const upiId = f?.merchantUpiId?.trim() ?? "";
    if (!upiId || !UPI_VPA_RE.test(upiId)) {
      setUpiQrPreview("");
      return;
    }
    const uri = buildUpiPaymentUri({
      upiId,
      payeeName: f?.merchantUpiName?.trim() || f?.legalName?.trim() || "STORVA Store",
      note: f?.merchantUpiNote?.trim() || "Store payment",
    });
    let active = true;
    void QRCode.toDataURL(uri, { width: 168, margin: 1 })
      .then((url) => { if (active) setUpiQrPreview(url); })
      .catch(() => { if (active) setUpiQrPreview(""); });
    return () => { active = false; };
  }, [f?.merchantUpiId, f?.merchantUpiName, f?.merchantUpiNote, f?.legalName]);
  if (q.isPending || (!f && !q.error)) return <Loading />;
  if (q.error || !f) return <Failed message={q.error?.message ?? "Unavailable"} retry={() => q.refetch()} />;
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const setRegion = (i: number, patch: Partial<Region>) => set({ regions: f.regions.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setProblem("");
    if (f?.onlineUpiEnabled && !q.data?.gatewayConfigured && !f.merchantUpiId?.trim()) {
      setProblem("Enter your Merchant UPI ID (e.g. mystore@okaxis) so customers can pay via UPI at checkout.");
      return;
    }
    const parsed = commerceSchema.safeParse({ ...f, shippingFlatRate: Number(f!.shippingFlatRate || 0), freeShippingAbove: money(f!.freeShippingAbove), codFee: Number(f!.codFee || 0), codMaxOrder: money(f!.codMaxOrder) });
    if (!parsed.success) { setProblem(parsed.error.issues[0]?.message ?? "Check the form."); return; }
    setBusy(true);
    try { await save({ data: parsed.data }); await Promise.all([client.invalidateQueries({ queryKey: ["commerce-settings"] }), client.invalidateQueries({ queryKey: ["bank-account"] })]); toast.success("Payment, shipping & GST settings saved."); }
    catch (err) { setProblem(err instanceof Error ? err.message : "Could not save."); }
    finally { setBusy(false); }
  }
  const used = new Set(f.regions.map(r => r.state));
  return <form onSubmit={submit} className="grid gap-8">
    <section className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-card p-5 sm:grid-cols-2">
      <h2 className="font-display text-xl font-semibold sm:col-span-2">Business & GST</h2>
      <Field label="Legal business name"><Input maxLength={120} value={f.legalName} onChange={e => set({ legalName: e.target.value })} /></Field>
      <Field label="GSTIN" hint="15 characters, e.g. 32ABCDE1234F1Z5"><Input maxLength={15} value={f.gstin} onChange={e => set({ gstin: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "") })} className="font-mono" /></Field>
      <Field label="Business state" hint="Decides CGST + SGST (same state) or IGST (other states)"><select className="h-9 rounded-md border border-input bg-background px-2" value={f.businessState} onChange={e => set({ businessState: e.target.value as CommerceInput["businessState"] })}><option value="">Choose…</option>{INDIAN_STATES.map(s => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Invoice prefix" hint="Invoices are numbered like INV/2026-27/00001 and restart every April"><Input maxLength={10} value={f.invoicePrefix} onChange={e => set({ invoicePrefix: e.target.value.toUpperCase() })} className="font-mono" /></Field>
      <div className="sm:col-span-2"><Field label="Business address (printed on invoices)"><Textarea rows={2} maxLength={400} value={f.businessAddress} onChange={e => set({ businessAddress: e.target.value })} /></Field></div>
      <div className="grid gap-4 sm:col-span-2">
        <Toggle label="Charge GST" hint="Off: invoices are issued as a bill of supply with no tax." checked={f.gstEnabled} onChange={v => set({ gstEnabled: v })} />
        {f.gstEnabled && <><Toggle label="My prices already include GST" hint="Off: GST is added on top of product prices at checkout." checked={f.pricesIncludeGst} onChange={v => set({ pricesIncludeGst: v })} />
          <Field label="Default GST rate" hint="Used when a product has no rate of its own"><select className="h-9 w-40 rounded-md border border-input bg-background px-2" value={f.defaultGstRate} onChange={e => set({ defaultGstRate: Number(e.target.value) })}>{GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}</select></Field></>}
      </div>
    </section>

    <section className="grid min-w-0 grid-cols-1 gap-4 rounded-xl border border-[#E3E3E3] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:grid-cols-2">
      <div className="sm:col-span-2">
        <h2 className="text-base font-semibold text-[#1A1A1A]">Delivery &amp; domestic / international payments</h2>
        <p className="mt-1 text-xs text-[#616161]">
          Configure shipping rates, domestic India UPI/COD, and international multi-currency checkout options.
        </p>
      </div>
      <Field label="Delivery charge (₹)" hint="For states without their own rate"><Input type="number" min={0} step="0.01" className="bg-white" value={f.shippingFlatRate} onChange={e => set({ shippingFlatRate: e.target.value })} /></Field>
      <Field label="Free delivery above (₹, optional)"><Input type="number" min={0} step="0.01" className="bg-white" value={f.freeShippingAbove} onChange={e => set({ freeShippingAbove: e.target.value })} /></Field>

      <div className="grid gap-3 rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-4 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#616161]">Domestic Payments (India)</p>
        <Toggle label="Accept Online Payment (Google Pay, PhonePe, Paytm / UPI)" hint="Accept direct UPI QR / ID payments to your UPI account (0% fee) or automated Razorpay UPI." checked={f.onlineUpiEnabled} onChange={v => set({ onlineUpiEnabled: v })} />
        {f.onlineUpiEnabled && (
          <div className="grid gap-4 rounded-xl border border-[#E3E3E3] bg-white p-4 text-[#1A1A1A] sm:grid-cols-[1fr_auto]">
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1A1A]">
                  <Smartphone className="size-4 text-[#616161]" />
                  Merchant UPI Payment Setup (For Customer Checkout)
                </p>
                {f.merchantUpiId && UPI_VPA_RE.test(f.merchantUpiId) ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#bbf7d0] bg-[#ecfdf3] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
                    <CheckCircle2 className="size-3" /> Direct UPI Active (0% fee)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#fde68a] bg-[#fefce8] px-2.5 py-0.5 text-[11px] font-semibold text-[#854d0e]">
                    Add your UPI ID below
                  </span>
                )}
              </div>
              <p className="text-xs text-[#616161]">
                Enter your store&apos;s UPI ID so shoppers can scan your live QR code or pay via GPay, PhonePe, or Paytm directly at checkout.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={q.data.gatewayConfigured ? "Merchant UPI ID (VPA)" : "Merchant UPI ID (VPA) *"} hint="e.g. mystore@okaxis or 9876543210@ybl (required for Direct UPI QR)">
                  <Input
                    maxLength={100}
                    className="bg-white font-mono text-[#1A1A1A]"
                    placeholder="mystore@okaxis"
                    value={f.merchantUpiId}
                    onChange={e => set({ merchantUpiId: e.target.value.trim().toLowerCase() })}
                  />
                </Field>
                <Field label="UPI Payee / Store Display Name" hint="Shown in customer's UPI app">
                  <Input
                    maxLength={100}
                    className="bg-white text-[#1A1A1A]"
                    placeholder="e.g. Aroma House Studio"
                    value={f.merchantUpiName}
                    onChange={e => set({ merchantUpiName: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Checkout UPI instructions (optional)" hint="Shown to shoppers above the UPI QR code">
                <Input
                  maxLength={240}
                  className="bg-white text-[#1A1A1A]"
                  placeholder="Scan QR or open any UPI app, then enter your 12-digit UTR number."
                  value={f.merchantUpiNote}
                  onChange={e => set({ merchantUpiNote: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex flex-col items-center justify-center rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-3 text-center">
              {upiQrPreview ? (
                <>
                  <img src={upiQrPreview} alt="Merchant UPI QR Preview" className="size-32 rounded-lg border border-[#E3E3E3] bg-white p-1" />
                  <p className="mt-1.5 text-[10px] font-semibold text-[#1A1A1A]">Live Customer QR</p>
                  <p className="max-w-[9rem] truncate font-mono text-[10px] text-[#616161]">{f.merchantUpiId}</p>
                </>
              ) : (
                <div className="flex size-32 flex-col items-center justify-center gap-1.5 text-[#616161]">
                  <QrCode className="size-8 opacity-45" />
                  <span className="text-[10px] font-medium">Enter valid UPI ID to preview QR</span>
                </div>
              )}
            </div>
          </div>
        )}
        <Toggle label="Accept Cash on Delivery (COD)" hint="Customers pay cash on delivery (0% online gateway fee; pending until marked collected)." checked={f.codEnabled} onChange={v => set({ codEnabled: v })} />
        {f.codEnabled && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="COD fee (₹)"><Input type="number" min={0} step="0.01" className="bg-white" value={f.codFee} onChange={e => set({ codFee: e.target.value })} /></Field>
            <Field label="Maximum COD order (₹, optional)"><Input type="number" min={0} step="0.01" className="bg-white" value={f.codMaxOrder} onChange={e => set({ codMaxOrder: e.target.value })} /></Field>
          </div>
        )}
      </div>

      <div className="grid gap-3 rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-4 sm:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#616161]">International Payments (Outside India)</p>
        <p className="text-xs text-[#616161]">
          International Cards and PayPal checkout are currently unavailable and disabled until verified gateway integrations are activated.
        </p>
        {(f.internationalPaymentsEnabled || f.paypalEnabled) && (
          <div className="grid gap-3 rounded-xl border border-[#E3E3E3] bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm">
                <Globe2 className="mt-0.5 size-4 shrink-0 text-[#616161]" />
                <div>
                  <p className="font-semibold text-[#1A1A1A]">Gateway fees &amp; currency conversion</p>
                  <p className="text-xs text-[#616161]">
                    International cards, Stripe-routed global payments, and PayPal incur standard gateway &amp; FX currency conversion charges. Direct/manual UPI or COD carries zero gateway fees.
                  </p>
                </div>
              </div>
              <Field label="Overseas display currency">
                <select
                  aria-label="Overseas display currency"
                  className="h-9 w-28 rounded-lg border border-[#E3E3E3] bg-white px-2 font-mono text-sm text-[#1A1A1A]"
                  value={f.internationalCurrency}
                  onChange={e => set({ internationalCurrency: e.target.value as CommerceInput["internationalCurrency"] })}
                >
                  {INTERNATIONAL_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            </div>
            {!q.data.gatewayConfigured && (
              <p className="rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] px-3 py-2 text-xs text-[#616161]">
                Automated International Cards (Stripe) &amp; PayPal gateway buttons require `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` on the server. Your Direct UPI ID &amp; live QR checkout above work right away with zero gateway fees.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-3.5 text-xs text-[#616161] sm:col-span-2">
        <strong className="text-[#1A1A1A]">Zero-cost manual vs automated gateway:</strong> Direct bank transfer / manual UPI handle (configured in the <em>Bank &amp; Payouts</em> tab) has zero gateway fee, whereas automated Google Pay / PhonePe / Paytm / International Card / PayPal flows charge payment gateway &amp; FX conversion fees.
      </div>
      <div className="grid gap-3 sm:col-span-2">
        <div><p className="text-sm font-medium">State rules</p><p className="text-xs text-muted-foreground">Set a different delivery charge, turn off COD, or stop delivering to a state.</p></div>
        {f.regions.map((r, i) => <div key={r.state} className="grid grid-cols-1 items-end gap-2 rounded-md border border-border p-3 sm:grid-cols-[1.5fr_1fr_auto_auto_auto]">
          <p className="text-sm font-medium">{r.state}</p>
          <Field label="Delivery (₹)"><Input type="number" min={0} step="0.01" placeholder={`Default ${formatMoney(Number(f.shippingFlatRate || 0))}`} value={r.rate ?? ""} onChange={e => setRegion(i, { rate: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Switch checked={r.cod} onCheckedChange={v => setRegion(i, { cod: v })} aria-label={`COD in ${r.state}`} />COD</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={r.deliver} onCheckedChange={v => setRegion(i, { deliver: v })} aria-label={`Deliver to ${r.state}`} />Deliver</label>
          <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${r.state}`} onClick={() => set({ regions: f.regions.filter((_, j) => j !== i) })}><Trash2 /></Button>
        </div>)}
        <div className="flex gap-2"><select aria-label="Add a state rule" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value="" onChange={e => { if (e.target.value) set({ regions: [...f.regions, { state: e.target.value as Region["state"], rate: null, cod: true, deliver: true }] }); }}><option value="">Add a state…</option>{INDIAN_STATES.filter(s => !used.has(s)).map(s => <option key={s}>{s}</option>)}</select><Plus className="mt-2 size-4 text-muted-foreground" /></div>
      </div>
    </section>
    <p className="text-xs text-muted-foreground">Delivery and COD fees are shown separately on invoices and are not taxed. Courier booking through Shiprocket is not connected — add tracking details to each order by hand.</p>
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    <div><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save payments, shipping &amp; GST</Button></div>
  </form>;
}

function NotificationPrefs() {
  const get = useServerFn(getNotificationPrefs), save = useServerFn(saveNotificationPrefs);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["notification-prefs"], queryFn: () => get() });
  const [p, setP] = useState<Prefs | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setP(q.data.prefs); }, [q.data]);
  if (q.isPending || (!p && !q.error)) return <Loading />;
  if (q.error || !p || !q.data) return <Failed message={q.error?.message ?? "Unavailable"} retry={() => q.refetch()} />;
  const set = (patch: Partial<Prefs>) => setP({ ...p, ...patch });
  async function submit() {
    setBusy(true);
    try { await save({ data: p! }); await client.invalidateQueries({ queryKey: ["notification-prefs"] }); toast.success("Notification settings saved."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save."); }
    finally { setBusy(false); }
  }
  return <div className="grid gap-6">
    <section className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-card p-5"><h2 className="font-display text-xl font-semibold">For you</h2>
      <Toggle label="New order — in the app" checked={p.newOrderInApp} onChange={v => set({ newOrderInApp: v })} />
      <Toggle label="New order — email" hint={q.data.gmailConfigured ? "Sent to your sign-in email." : "Email sending is not set up on the server yet (see docs/DEPLOY.md), so emails can't be sent."} checked={p.orderAlerts} onChange={v => set({ orderAlerts: v })} />
      <Toggle label="Low stock — in the app" checked={p.lowStockInApp} onChange={v => set({ lowStockInApp: v })} />
      <Toggle label="Low stock — email" checked={p.lowStockEmail} onChange={v => set({ lowStockEmail: v })} />
      <Field label="Warn me when stock falls to"><Input type="number" min={0} max={10000} className="w-32" value={p.lowStockThreshold} onChange={e => set({ lowStockThreshold: Math.max(0, Math.min(10000, Number(e.target.value) || 0)) })} /></Field>
      <Toggle label="Daily summary email" hint="Yesterday's orders and revenue, sent after 9 am India time." checked={p.dailySummaryEmail} onChange={v => set({ dailySummaryEmail: v })} />
    </section>
    <section className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-card p-5"><h2 className="font-display text-xl font-semibold">For your customers</h2>
      <Toggle label="Order updates by email" hint="When an order is confirmed, shipped, delivered or cancelled (only if the customer gave an email)." checked={p.customerEmailUpdates} onChange={v => set({ customerEmailUpdates: v })} />
      <Toggle label="Order updates on WhatsApp" hint={q.data.whatsappConfigured ? "Needs an approved template named order_update." : "WhatsApp is not connected yet; these messages are skipped."} checked={p.customerWhatsappUpdates} onChange={v => set({ customerWhatsappUpdates: v })} />
    </section>
    <div><Button onClick={submit} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save notification settings</Button></div>
  </div>;
}

const ACTION_LABELS: Record<string, string> = {
  "products.insert": "Added product", "products.update": "Edited product", "products.delete": "Deleted product", "profiles.update": "Changed store settings",
  "store_commerce_settings.insert": "Set up shipping & GST", "store_commerce_settings.update": "Changed shipping & GST", "merchant_bank_account.updated": "Updated payout bank account",
  "notification_preferences.insert": "Set notification settings",
  "notification_preferences.update": "Changed notification settings", "theme.published": "Published a new shop design", "ai_design.applied": "Customized store design with AI", "ai_design.restored": "Restored an AI design snapshot", "customer.erased": "Erased a customer's details",
  "customer.cod_blocked": "Blocked cash on delivery for a customer", "customer.cod_unblocked": "Allowed cash on delivery for a customer", "order.tracking": "Updated tracking",
};

function BankAccountSettings() {
  const get = useServerFn(getBankAccount);
  const save = useServerFn(saveBankAccount);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["bank-account"], queryFn: () => get() });

  const [holder, setHolder] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [bankName, setBankName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!q.data) return;
    setHolder(q.data.accountHolderName);
    setIfscCode(q.data.ifscCode);
    setBankName(q.data.bankName);
    setUpiId(q.data.upiId);
    setAccountNumber("");
    setConfirmAccountNumber("");
  }, [q.data]);

  if (q.isPending) return <Loading />;
  if (q.error || !q.data) return <Failed message={q.error?.message ?? "Could not load bank details"} retry={() => q.refetch()} />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem("");
    const normalizedAcc = normalizeAccountNumber(accountNumber);
    const normalizedConfirm = normalizeAccountNumber(confirmAccountNumber);
    if (!q.data?.linked && !normalizedAcc) {
      setProblem("Enter your bank account number.");
      return;
    }
    if (normalizedAcc && normalizedAcc !== normalizedConfirm) {
      setProblem("Bank account numbers do not match.");
      return;
    }
    const parsed = bankAccountSchema.safeParse({
      accountHolderName: holder,
      accountNumber: normalizedAcc,
      confirmAccountNumber: normalizedConfirm,
      ifscCode: normalizeIfsc(ifscCode),
      bankName,
      upiId,
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "Check your bank details.");
      return;
    }
    setBusy(true);
    try {
      await save({ data: parsed.data });
      setAccountNumber("");
      setConfirmAccountNumber("");
      await client.invalidateQueries({ queryKey: ["bank-account"] });
      client.invalidateQueries({ queryKey: ["audit-log"] });
      toast.success("Merchant bank account saved.");
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not save bank details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <section className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-card p-5 sm:grid-cols-2">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:col-span-2">
          <div>
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <Landmark className="size-5 text-primary" />
              Merchant payout bank account
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Link the bank account used for your store payouts and merchant verification. Protected per merchant via strict database access rules.
            </p>
          </div>
          {q.data.linked && (
            <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-right">
              <p className="text-[11px] font-medium uppercase tracking-wide text-primary">Linked account</p>
              <p className="font-mono text-sm font-semibold">{q.data.maskedAccountNumber}</p>
              <p className="text-xs text-muted-foreground">{q.data.ifscCode}</p>
            </div>
          )}
        </div>

        <Field label="Account holder name" hint="Name registered on your bank account">
          <Input
            maxLength={120}
            required
            placeholder="e.g. Aarav Sharma"
            value={holder}
            onChange={e => setHolder(e.target.value)}
          />
        </Field>

        <Field label="Bank name (optional)" hint="Helpful for quick reference">
          <Input
            maxLength={120}
            placeholder="e.g. HDFC Bank"
            value={bankName}
            onChange={e => setBankName(e.target.value)}
          />
        </Field>

        <Field label="IFSC code" hint="11 characters, e.g. HDFC0001234">
          <Input
            maxLength={11}
            required
            className="font-mono uppercase"
            placeholder="HDFC0001234"
            value={ifscCode}
            onChange={e => setIfscCode(normalizeIfsc(e.target.value))}
          />
        </Field>

        <Field label="UPI ID (optional)" hint="Optional merchant UPI handle, e.g. mystore@okaxis">
          <Input
            maxLength={100}
            className="font-mono"
            placeholder="mystore@okaxis"
            value={upiId}
            onChange={e => setUpiId(e.target.value.trim().toLowerCase())}
          />
        </Field>

        <Field
          label={q.data.linked ? "New bank account number (optional)" : "Bank account number"}
          hint={q.data.linked ? `Currently linked: ${q.data.maskedAccountNumber}. Leave blank to keep it.` : "6 to 18 digits"}
        >
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={18}
            required={!q.data.linked}
            className="font-mono"
            placeholder={q.data.linked ? "Enter only to replace saved account" : "Enter 6–18 digit account number"}
            value={accountNumber}
            onChange={e => setAccountNumber(normalizeAccountNumber(e.target.value))}
          />
        </Field>

        <Field
          label={q.data.linked ? "Confirm new account number" : "Confirm bank account number"}
          hint="Re-enter account number to prevent typos"
        >
          <Input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={18}
            required={!q.data.linked || accountNumber.length > 0}
            className="font-mono"
            placeholder={q.data.linked ? "Repeat new account number" : "Repeat account number"}
            value={confirmAccountNumber}
            onChange={e => setConfirmAccountNumber(normalizeAccountNumber(e.target.value))}
          />
        </Field>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#E3E3E3] bg-[#F6F6F7] p-3.5 text-xs text-[#1A1A1A] sm:col-span-2">
          <Lock className="mt-0.5 size-4 shrink-0 text-[#616161]" />
          <div className="space-y-1">
            <p>
              For your security, only the last 4 digits are ever sent back to your browser once saved. Bank account numbers are isolated to your merchant account and never exposed on customer storefronts, public APIs, or activity logs.
            </p>
            <p className="text-[#616161]">
              <strong>Direct/Manual UPI vs Payment Gateway:</strong> Direct UPI handle &amp; bank transfers incur zero gateway fee, whereas automated domestic (GPay/PhonePe/Paytm) and international (Cards/Stripe/PayPal) gateway flows include standard processor &amp; currency conversion charges.
            </p>
          </div>
        </div>
      </section>

      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

      <div>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Save />}
          {q.data.linked ? "Update bank account" : "Link bank account"}
        </Button>
      </div>
    </form>
  );
}
function Security() {
  const list = useServerFn(listAuditLog);
  const q = useQuery({ queryKey: ["audit-log"], queryFn: () => list() });
  const [busy, setBusy] = useState(false);
  async function signOutEverywhere() {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: "global" });
    setBusy(false);
    if (error) toast.error(friendlyAuthError(error)); else toast.success("Signed out on every device.");
  }
  return <div className="grid gap-6">
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-5"><div><h2 className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="size-5 text-primary" />Sessions</h2><p className="text-sm text-muted-foreground">Lost a phone or used a shared computer? Sign out everywhere, including here.</p></div><Button variant="outline" disabled={busy} onClick={signOutEverywhere}>{busy ? <Loader2 className="animate-spin" /> : <LogOut />}Sign out on all devices</Button></section>
    <section className="rounded-md border border-border bg-card p-5"><h2 className="font-display text-xl font-semibold">Activity log</h2><p className="text-sm text-muted-foreground">Changes to products, orders, settings, design and customers.</p>
      {q.isPending ? <Loading /> : q.error ? <Failed message={q.error.message} retry={() => q.refetch()} /> : !q.data.length ? <p className="mt-4 text-sm text-muted-foreground">No activity yet.</p>
        : <ul className="mt-4 divide-y divide-border text-sm">{q.data.map(r => { const d = (r.details ?? {}) as Record<string, unknown>; const label = ACTION_LABELS[r.action] ?? (r.action.startsWith("order.") ? `Order #${String(d["order_number"] ?? "")} marked ${r.action.slice(6)}` : r.action); return <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{label}{typeof d["title"] === "string" ? `: ${d["title"]}` : ""}<span className="block text-xs text-muted-foreground">{r.byYou ? "By you" : r.actor ? "By another session" : "By the system"}</span></span><time className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time></li>; })}</ul>}
    </section>
  </div>;
}

function PlanUpgradeSummary() {
  const billingFn = useServerFn(getBillingOverview);
  const redeemFn = useServerFn(redeemSubscriptionCoupon);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["billing"], queryFn: () => billingFn(), retry: 1 });
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftCode, setGiftCode] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftErr, setGiftErr] = useState("");
  const entitlements = q.data?.entitlements;
  const planId = entitlements?.planId ?? q.data?.usage?.plan_id ?? "free";
  const planName = entitlements?.planName ?? "Free";
  const isPaid = Boolean(entitlements?.isPaid);
  const isTopTier = isPaid && (planId === "pro" || planId === "enterprise");

  async function applyGiftCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = giftCode.trim().toUpperCase();
    if (!clean) {
      setGiftErr("Enter a gift or coupon code.");
      return;
    }
    setGiftErr("");
    setGiftBusy(true);
    try {
      const res = await redeemFn({ data: { code: clean } });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["billing"] }),
        client.invalidateQueries({ queryKey: ["ai-credits"] }),
        client.invalidateQueries({ queryKey: ["ai-design-sessions"] }),
        client.invalidateQueries({ queryKey: ["ai-history"] }),
        client.invalidateQueries({ queryKey: ["theme-editor"] }),
        client.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      toast.success(
        res.activated_immediately
          ? `Gift code ${res.code} redeemed! Paid plan & AI features unlocked.`
          : `Gift code ${res.code} applied!`,
      );
      setGiftCode("");
      setGiftOpen(false);
    } catch (err) {
      setGiftErr(err instanceof Error ? err.message : "Could not apply gift code.");
    } finally {
      setGiftBusy(false);
    }
  }

  return (
    <section
      aria-label="Subscription and Pro Plan Upgrade"
      className="mb-6 rounded-xl border border-[#E3E3E3] bg-white p-5 text-[#1A1A1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Crown className="size-4 text-[#1A1A1A]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#1A1A1A]">
              Plan &amp; Pro Upgrade · {q.isPending ? "Loading…" : planName}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#1A1A1A]">
              {isPaid ? (
                <>
                  <CheckCircle2 className="size-3 text-[#166534]" aria-hidden="true" />
                  Active
                </>
              ) : "Upgrade available"}
            </span>
          </div>
          <p className="text-xs text-[#616161]">
            {isTopTier
              ? "Premium Pro active — AI Website Studio, screenshot matching, and all Growth & Pro templates are unlocked."
              : isPaid
                ? "Growth (₹249/mo) active with AI Storefront Studio & all paid templates unlocked. Upgrade to ₹899 Premium Pro anytime."
                : "Unlock AI Website Studio, screenshot-to-storefront redesign, and all paid templates on Growth (₹249/mo) or Premium Pro (₹899/mo), or apply a Gift Code."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setGiftOpen((v) => !v);
              setGiftErr("");
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E3E3E3] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1A1A] transition hover:bg-[#F6F6F7]"
          >
            <Ticket className="size-3.5" aria-hidden="true" />
            Gift Code
          </button>
          <Link
            to="/billing"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#163832] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#235347]"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            {isTopTier ? "Manage Subscription" : isPaid ? "Upgrade to Pro (₹899)" : "Upgrade to Pro (₹249 / ₹899)"}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {giftOpen && (
        <form onSubmit={(e) => void applyGiftCode(e)} className="mt-4 flex flex-col gap-2 border-t border-[#E3E3E3] pt-4 sm:flex-row sm:items-center">
          <Input
            value={giftCode}
            onChange={(e) => setGiftCode(e.target.value.toUpperCase())}
            placeholder="Enter single-use Gift Code (e.g. STORVA-PRO-2026)"
            className="h-9 flex-1 rounded-lg border-[#E3E3E3] bg-white font-mono text-xs uppercase text-[#1A1A1A]"
            aria-label="Gift code input"
          />
          <Button type="submit" size="sm" disabled={giftBusy || !giftCode.trim()} className="rounded-lg bg-[#163832] font-semibold text-white hover:bg-[#235347]">
            {giftBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Ticket className="size-3.5" />}
            Apply Gift Code
          </Button>
          {giftErr && <p role="alert" className="text-xs font-medium text-red-600 sm:ml-2">{giftErr}</p>}
        </form>
      )}
    </section>
  );
}

export function SettingsWorkspace() {
  return <main className="sv-content">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#1A1A1A]">Settings</h1>
        <p className="mt-1 text-sm text-[#616161]">Store details, domain, payments, shipping, GST, notifications and security.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/notifications" className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E3E3E3] bg-white px-3 py-1.5 text-xs font-medium text-[#1A1A1A] hover:bg-[#F6F6F7]">
          <Bell className="size-3.5 text-[#616161]" /> Inbox &amp; Delivery Log
        </Link>
        <Link to="/whatsapp" className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E3E3E3] bg-white px-3 py-1.5 text-xs font-medium text-[#1A1A1A] hover:bg-[#F6F6F7]">
          <MessageSquare className="size-3.5 text-[#616161]" /> WhatsApp
        </Link>
      </div>
    </div>
    <PlanUpgradeSummary />
    <StoreProfileSettings />
    <Tabs defaultValue="commerce">
      <TabsList><TabsTrigger value="commerce">Payments, Shipping &amp; GST</TabsTrigger><TabsTrigger value="payouts">Bank &amp; Payouts</TabsTrigger><TabsTrigger value="notifications">Notifications</TabsTrigger><TabsTrigger value="security">Security</TabsTrigger></TabsList>
      <TabsContent value="commerce" className="mt-6"><CommerceForm /></TabsContent>
      <TabsContent value="payouts" className="mt-6"><BankAccountSettings /></TabsContent>
      <TabsContent value="notifications" className="mt-6"><NotificationPrefs /></TabsContent>
      <TabsContent value="security" className="mt-6"><Security /></TabsContent>
    </Tabs>
  </main>;
}
