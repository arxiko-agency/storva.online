import { createFileRoute } from "@tanstack/react-router";
import { Camera, CheckCircle2, Gift, Globe, Info, Plus, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { demo, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
import { useDemoActions } from "@/components/demo-tools";
import { ConfirmDestructiveDialog, GiftCodeDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";

type StateRule = { state: string; rate: number; cod: boolean; deliver: boolean };

const INDIAN_STATES = [
  "Karnataka",
  "Maharashtra",
  "Delhi",
  "Tamil Nadu",
  "Telangana",
  "Gujarat",
  "Rajasthan",
  "West Bengal",
  "Kerala",
];

const initialRules: StateRule[] = [
  { state: "Karnataka", rate: 49, cod: true, deliver: true },
  { state: "Maharashtra", rate: 79, cod: true, deliver: true },
  { state: "Delhi", rate: 89, cod: true, deliver: true },
];

const initialPayouts = [
  { id: "PAY-8821", date: "11 Dec 2026", amount: 18420, status: "Settled" },
  { id: "PAY-8790", date: "04 Dec 2026", amount: 24150, status: "Settled" },
];

const initialSessions = [
  { id: "s1", device: "Chrome · Windows (Current)", location: "Bengaluru, IN", active: "Now" },
  { id: "s2", device: "Safari · iPhone", location: "Bengaluru, IN", active: "2 hrs ago" },
];

const activityLog = [
  { action: "Updated UPI ID", actor: "Ashraf Khan · Owner · Bengaluru", time: "Today, 10:12am" },
  { action: "Changed shipping rule for Delhi", actor: "Divya Menon · Staff · Web", time: "Yesterday" },
];

export const Route = createFileRoute("/_dashboard/settings")({
  head: () =>
    pageHead(
      "Store settings",
      "Payments, shipping, GST, bank payouts, notifications and security.",
    ),
  component: SettingsPage,
});

function SettingsPage() {
  const { openUpgrade } = useDemoActions();
  const [dirty, setDirty] = useState(false);
  const markDirty = () => setDirty(true);
  const [giftDialogOpen, setGiftDialogOpen] = useState(false);

  const [profile, setProfile] = useState({
    name: "Field & Hearth",
    slug: "fieldandhearth",
    logo: "",
    category: "Home & Living",
    phone: "+91 98450 67890",
    email: "hello@fieldandhearth.in",
    description: "Small-batch textiles, handloom dohars and heritage homeware from India.",
    country: "India",
    currency: "INR (₹)",
    timezone: "Asia/Kolkata (IST)",
  });
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(true);

  const [gst, setGst] = useState({
    legalName: "Field & Hearth Crafts LLP",
    gstin: "29ABCDE1234F1Z5",
    state: "Karnataka",
    defaultTaxRate: "12%",
    pricesIncludeTax: true,
    street: "14, 3rd Cross, Indiranagar",
    city: "Bengaluru",
    pin: "560038",
  });

  const [payments, setPayments] = useState({
    upi: true,
    razorpay: true,
    cod: true,
    intlCards: false,
    paypal: false,
    codFee: "49",
    upiId: "fieldandhearth@okaxis",
  });
  const [upiQrDataUrl, setUpiQrDataUrl] = useState("");

  const [delivery, setDelivery] = useState({
    shippingFee: "79",
    freeThreshold: "999",
    international: false,
    currency: "USD",
  });
  const [stateRules, setStateRules] = useState<StateRule[]>(initialRules);
  const [addStateVal, setAddStateVal] = useState("");

  const [bank, setBank] = useState({
    holder: "Field & Hearth Crafts LLP",
    account: "50100429184190",
    confirmAccount: "50100429184190",
    ifsc: "HDFC0000142",
    bankName: "HDFC Bank · Indiranagar",
    payoutUpi: "fieldandhearth@okaxis",
    schedule: "Weekly (Mondays)",
  });

  const [notif, setNotif] = useState({
    newOrderInApp: true,
    newOrderEmail: true,
    lowStockInApp: true,
    lowStockEmail: true,
    paymentFailedInApp: true,
    paymentFailedEmail: true,
    dailySummaryEmail: true,
    customerUpdates: true,
    lowStockThreshold: "10",
  });

  const [security, setSecurity] = useState({
    currentPw: "",
    newPw: "",
    twoStep: true,
    giftCode: "",
    giftResult: "",
  });
  const [sessions, setSessions] = useState(initialSessions);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const validUpi = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(payments.upiId.trim());
  const availableStates = INDIAN_STATES.filter(
    (s) => !stateRules.some((r) => r.state === s),
  );

  useEffect(() => {
    if (!validUpi) {
      setUpiQrDataUrl("");
      return;
    }
    let active = true;
    const upiUri = `upi://pay?pa=${encodeURIComponent(payments.upiId.trim())}&pn=${encodeURIComponent(profile.name)}&cu=INR`;
    QRCode.toDataURL(upiUri, { width: 160, margin: 1 })
      .then((url) => {
        if (active) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [payments.upiId, profile.name, validUpi]);

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        title="Store settings"
        description="Configure your store profile, payments, GST, payouts and security."
      />

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/20 bg-forest-soft px-4 py-3 text-sm">
        <div className="flex items-center gap-2.5">
          <Sparkles className="size-4 shrink-0 text-forest" />
          <span>
            <strong className="font-medium">Free plan</strong> · Upgrade to Pro for international cards, custom domains &amp; WhatsApp automation.
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" className="bg-surface" onClick={() => setGiftDialogOpen(true)}>
            <Gift className="size-3.5" /> Gift Code
          </Button>
          <Button type="button" size="sm" className="bg-forest text-primary-foreground" onClick={() => openUpgrade("Pro Storefront Plan")}>
            Upgrade to Pro
          </Button>
        </div>
      </section>

      <Tabs defaultValue="general" className="min-w-0">
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="general">Payments, Shipping &amp; GST</TabsTrigger>
            <TabsTrigger value="bank">Bank &amp; Payouts</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="general" className="space-y-6">
          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Store profile</h2>
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative size-16 overflow-hidden rounded-xl bg-forest-soft">
                {profile.logo ? (
                  <img src={profile.logo} alt="Logo" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center font-semibold text-forest">
                    F&amp;H
                  </div>
                )}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-secondary">
                <Camera className="size-3.5" /> Upload logo
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setProfile((p) => ({ ...p, logo: String(reader.result) }));
                      markDirty();
                    };
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="set-name" label="Store name">
                <Input
                  id="set-name"
                  value={profile.name}
                  onChange={(e) => {
                    setProfile({ ...profile, name: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="set-cat" label="Category">
                <Select
                  value={profile.category}
                  onValueChange={(v) => {
                    setProfile({ ...profile, category: v });
                    markDirty();
                  }}
                >
                  <SelectTrigger id="set-cat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Home & Living">Home &amp; Living</SelectItem>
                    <SelectItem value="Fashion">Fashion</SelectItem>
                    <SelectItem value="Crafts">Crafts</SelectItem>
                    <SelectItem value="Beauty">Beauty</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="set-slug" label="Store link slug">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="set-slug"
                    value={profile.slug}
                    onChange={(e) => {
                      setProfile({
                        ...profile,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                      });
                      setSlugAvailable(null);
                      markDirty();
                    }}
                    className="min-w-36 flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const base = profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "myshop";
                      setProfile({ ...profile, slug: base });
                      setSlugAvailable(true);
                      markDirty();
                    }}
                  >
                    Suggest
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSlugAvailable(profile.slug.length >= 3)}
                  >
                    Check
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => demo(`Saved domain ${profile.slug}.storva.shop (demo)`)}
                    className="bg-forest text-primary-foreground"
                  >
                    <Globe className="size-3.5" /> Save domain
                  </Button>
                </div>
                {slugAvailable !== null ? (
                  <p className="text-xs text-forest">
                    {slugAvailable
                      ? `${profile.slug}.storva.shop is available`
                      : "Enter at least 3 characters"}
                  </p>
                ) : null}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="set-phone" label="Contact phone">
                  <Input
                    id="set-phone"
                    value={profile.phone}
                    onChange={(e) => {
                      setProfile({ ...profile, phone: e.target.value });
                      markDirty();
                    }}
                  />
                </Field>
                <Field id="set-email" label="Contact email">
                  <Input
                    id="set-email"
                    type="email"
                    value={profile.email}
                    onChange={(e) => {
                      setProfile({ ...profile, email: e.target.value });
                      markDirty();
                    }}
                  />
                </Field>
              </div>
            </div>
            <Field
              id="set-desc"
              label="Store description"
              hint={`${profile.description.length}/500 characters · Shown in SEO & WhatsApp previews`}
            >
              <Textarea
                id="set-desc"
                rows={2}
                maxLength={500}
                value={profile.description}
                onChange={(e) => {
                  setProfile({ ...profile, description: e.target.value });
                  markDirty();
                }}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="set-country" label="Country">
                <Input
                  id="set-country"
                  value={profile.country}
                  onChange={(e) => {
                    setProfile({ ...profile, country: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="set-currency" label="Store currency">
                <Input
                  id="set-currency"
                  value={profile.currency}
                  onChange={(e) => {
                    setProfile({ ...profile, currency: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="set-tz" label="Timezone">
                <Input
                  id="set-tz"
                  value={profile.timezone}
                  onChange={(e) => {
                    setProfile({ ...profile, timezone: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
            </div>
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Business &amp; GST</h2>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field id="gst-legal" label="Legal name">
                <Input
                  id="gst-legal"
                  value={gst.legalName}
                  onChange={(e) => {
                    setGst({ ...gst, legalName: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="gst-num" label="GSTIN">
                <Input
                  id="gst-num"
                  maxLength={15}
                  value={gst.gstin}
                  onChange={(e) => {
                    setGst({ ...gst, gstin: e.target.value.toUpperCase() });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
              <Field id="gst-state" label="Business state" hint="Decides CGST+SGST vs IGST">
                <Select
                  value={gst.state}
                  onValueChange={(v) => {
                    setGst({ ...gst, state: v });
                    markDirty();
                  }}
                >
                  <SelectTrigger id="gst-state">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="gst-rate-def" label="Default tax rate">
                <Select
                  value={gst.defaultTaxRate}
                  onValueChange={(v) => {
                    setGst({ ...gst, defaultTaxRate: v });
                    markDirty();
                  }}
                >
                  <SelectTrigger id="gst-rate-def">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["0%", "5%", "12%", "18%", "28%"] as const).map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="gst-street" label="Street address">
                <Input
                  id="gst-street"
                  value={gst.street}
                  onChange={(e) => {
                    setGst({ ...gst, street: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="gst-city" label="City">
                <Input
                  id="gst-city"
                  value={gst.city}
                  onChange={(e) => {
                    setGst({ ...gst, city: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="gst-pin" label="PIN code">
                <Input
                  id="gst-pin"
                  maxLength={6}
                  value={gst.pin}
                  onChange={(e) => {
                    setGst({ ...gst, pin: e.target.value });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
            </div>
            <label className="flex items-start gap-2.5 rounded-lg border bg-secondary/20 p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={gst.pricesIncludeTax}
                onChange={(e) => {
                  setGst({ ...gst, pricesIncludeTax: e.target.checked });
                  markDirty();
                }}
                className="mt-1 size-4 accent-[var(--forest)]"
              />
              <span>
                <span className="font-medium">Product prices include tax</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Shoppers see tax-inclusive prices on cards; CGST+SGST or IGST is broken down automatically at checkout and on your GST invoice.
                </span>
              </span>
            </label>
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Payments &amp; UPI QR</h2>
              <StatusBadge tone={validUpi && payments.upi ? "good" : "neutral"}>
                Direct UPI Active (0% fee)
              </StatusBadge>
            </div>
            <div className="divide-y">
              <ToggleRow
                id="pay-upi"
                title="UPI payments"
                description="Accept instant GPay, PhonePe and Paytm transfers."
                checked={payments.upi}
                onChange={(v) => {
                  setPayments({ ...payments, upi: v });
                  markDirty();
                }}
              />
              <ToggleRow
                id="pay-rp"
                title="Card / Razorpay"
                description="Accept debit cards, credit cards and netbanking."
                checked={payments.razorpay}
                onChange={(v) => {
                  setPayments({ ...payments, razorpay: v });
                  markDirty();
                }}
              />
              <ToggleRow
                id="pay-cod"
                title="Cash on Delivery (COD)"
                description="Collect cash when orders arrive."
                checked={payments.cod}
                onChange={(v) => {
                  setPayments({ ...payments, cod: v });
                  markDirty();
                }}
              />
              <ToggleRow
                id="pay-intl"
                title="International Cards"
                description="Accept Visa, Mastercard & Amex in overseas currency."
                checked={payments.intlCards}
                onChange={(v) => {
                  setPayments({ ...payments, intlCards: v });
                  markDirty();
                }}
              />
              <ToggleRow
                id="pay-pp"
                title="PayPal Checkout"
                description="Express cross-border wallet checkout for export orders."
                checked={payments.paypal}
                onChange={(v) => {
                  setPayments({ ...payments, paypal: v });
                  markDirty();
                }}
              />
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-info/30 bg-info-soft p-3.5 text-xs text-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-info" />
              <div>
                <p className="font-semibold">Gateway fees &amp; currency conversion</p>
                <p className="mt-0.5 text-muted-foreground">
                  International cards and global payments incur Razorpay/PayPal gateway and FX conversion charges. Direct UPI and COD have zero STORVA gateway fees.
                </p>
              </div>
            </div>
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <div className="space-y-4">
                <Field id="cod-fee" label="COD fee (₹)">
                  <Input
                    id="cod-fee"
                    type="number"
                    min="0"
                    value={payments.codFee}
                    onChange={(e) => {
                      setPayments({ ...payments, codFee: e.target.value });
                      markDirty();
                    }}
                  />
                </Field>
                <Field id="upi-id" label="UPI ID">
                  <Input
                    id="upi-id"
                    value={payments.upiId}
                    onChange={(e) => {
                      setPayments({ ...payments, upiId: e.target.value });
                      markDirty();
                    }}
                    placeholder="yourstore@okaxis"
                  />
                </Field>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border bg-secondary/40 p-4 text-center">
                {validUpi ? (
                  <>
                    <div className="flex size-28 items-center justify-center rounded-lg border bg-surface p-2">
                      {upiQrDataUrl ? (
                        <img src={upiQrDataUrl} alt="Merchant UPI QR" className="size-full object-contain" />
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Generating QR…</span>
                      )}
                    </div>
                    <p className="mt-2 font-mono text-xs">{payments.upiId}</p>
                    <p className="text-[11px] text-muted-foreground">Scannable UPI QR ready</p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Enter valid UPI ID to preview QR
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className={`${panel} space-y-4 p-5`}>
            <h2 className="font-semibold">Delivery &amp; state shipping rules</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ship-fee" label="Default shipping fee (₹)">
                <Input
                  id="ship-fee"
                  type="number"
                  min="0"
                  value={delivery.shippingFee}
                  onChange={(e) => {
                    setDelivery({ ...delivery, shippingFee: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="free-ship" label="Free-shipping threshold (₹)">
                <Input
                  id="free-ship"
                  type="number"
                  min="0"
                  value={delivery.freeThreshold}
                  onChange={(e) => {
                    setDelivery({ ...delivery, freeThreshold: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-secondary/40 text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Rate (₹)</th>
                    <th className="px-4 py-2.5 font-medium">COD</th>
                    <th className="px-4 py-2.5 font-medium">Deliver</th>
                    <th className="px-4 py-2.5 text-right font-medium">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {stateRules.map((rule) => (
                    <tr key={rule.state}>
                      <td className="px-4 py-2.5 font-medium">{rule.state}</td>
                      <td className="px-4 py-2.5">
                        <Input
                          type="number"
                          min="0"
                          value={rule.rate}
                          onChange={(e) => {
                            setStateRules((prev) =>
                              prev.map((r) =>
                                r.state === rule.state
                                  ? { ...r, rate: Number(e.target.value) || 0 }
                                  : r,
                              ),
                            );
                            markDirty();
                          }}
                          className="h-8 w-24"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Switch
                          aria-label={`COD in ${rule.state}`}
                          checked={rule.cod}
                          onCheckedChange={(v) => {
                            setStateRules((prev) =>
                              prev.map((r) => (r.state === rule.state ? { ...r, cod: v } : r)),
                            );
                            markDirty();
                          }}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Switch
                          aria-label={`Deliver to ${rule.state}`}
                          checked={rule.deliver}
                          onCheckedChange={(v) => {
                            setStateRules((prev) =>
                              prev.map((r) => (r.state === rule.state ? { ...r, deliver: v } : r)),
                            );
                            markDirty();
                          }}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setStateRules((prev) => prev.filter((r) => r.state !== rule.state));
                            markDirty();
                          }}
                        >
                          <Trash2 className="size-4 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {availableStates.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Select value={addStateVal} onValueChange={setAddStateVal}>
                  <SelectTrigger aria-label="Add a state" className="w-56">
                    <SelectValue placeholder="Add a state…" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableStates.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!addStateVal}
                  onClick={() => {
                    if (!addStateVal) return;
                    setStateRules((prev) => [
                      ...prev,
                      { state: addStateVal, rate: 99, cod: true, deliver: true },
                    ]);
                    setAddStateVal("");
                    markDirty();
                  }}
                >
                  <Plus className="size-3.5" /> Add state rule
                </Button>
              </div>
            ) : null}

            <div className="border-t pt-4">
              <ToggleRow
                id="intl-ship"
                title="Domestic & international shipping"
                description="Allow overseas visitors to view prices in their currency."
                checked={delivery.international}
                onChange={(v) => {
                  setDelivery({ ...delivery, international: v });
                  markDirty();
                }}
              />
              {delivery.international ? (
                <div className="mt-2 max-w-xs">
                  <Field id="intl-cur" label="Overseas display currency">
                    <Select
                      value={delivery.currency}
                      onValueChange={(v) => {
                        setDelivery({ ...delivery, currency: v });
                        markDirty();
                      }}
                    >
                      <SelectTrigger id="intl-cur">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["USD", "EUR", "GBP", "AED", "SGD"] as const).map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              ) : null}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="bank" className="space-y-6">
          <section className={`${panel} space-y-4 p-5`}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Bank account</h2>
              <StatusBadge tone="good">
                <CheckCircle2 className="mr-1 size-3.5" /> Verified
              </StatusBadge>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="bank-holder" label="Account holder">
                <Input
                  id="bank-holder"
                  value={bank.holder}
                  onChange={(e) => {
                    setBank({ ...bank, holder: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field
                id="bank-acc"
                label="Account number"
                hint={`Masked preview: ••••${bank.account.slice(-4) || "0000"}`}
              >
                <Input
                  id="bank-acc"
                  value={bank.account}
                  onChange={(e) => {
                    setBank({ ...bank, account: e.target.value });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
              <Field
                id="bank-acc-confirm"
                label="Confirm account number"
                hint={
                  bank.confirmAccount && bank.confirmAccount !== bank.account
                    ? "Account numbers do not match"
                    : "Matched ✓"
                }
              >
                <Input
                  id="bank-acc-confirm"
                  value={bank.confirmAccount}
                  onChange={(e) => {
                    setBank({ ...bank, confirmAccount: e.target.value });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
              <Field id="bank-ifsc" label="IFSC">
                <Input
                  id="bank-ifsc"
                  value={bank.ifsc}
                  onChange={(e) => {
                    setBank({ ...bank, ifsc: e.target.value.toUpperCase() });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
              <Field id="bank-name" label="Bank name">
                <Input
                  id="bank-name"
                  value={bank.bankName}
                  onChange={(e) => {
                    setBank({ ...bank, bankName: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <Field id="bank-upi" label="Payout UPI ID (optional)">
                <Input
                  id="bank-upi"
                  value={bank.payoutUpi}
                  onChange={(e) => {
                    setBank({ ...bank, payoutUpi: e.target.value });
                    markDirty();
                  }}
                  className="font-mono"
                />
              </Field>
            </div>
            <div className="max-w-xs">
              <Field id="payout-sched" label="Payout schedule">
                <Select
                  value={bank.schedule}
                  onValueChange={(v) => {
                    setBank({ ...bank, schedule: v });
                    markDirty();
                  }}
                >
                  <SelectTrigger id="payout-sched">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Daily (T+2)">Daily (T+2)</SelectItem>
                    <SelectItem value="Weekly (Mondays)">Weekly (Mondays)</SelectItem>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </section>

          <section className={`${panel} overflow-hidden p-5`}>
            <h2 className="font-semibold">Recent payouts</h2>
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Payout ID</th>
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {initialPayouts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 font-mono text-xs">{p.id}</td>
                    <td className="py-3 text-muted-foreground">{p.date}</td>
                    <td className="py-3">
                      <StatusBadge tone="good">{p.status}</StatusBadge>
                    </td>
                    <td className="py-3 text-right font-medium">{inr(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </TabsContent>

        <TabsContent value="notifications">
          <section className={`${panel} max-w-2xl space-y-5 p-5`}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border p-4">
                <h3 className="text-sm font-semibold">In-app alerts</h3>
                <ToggleRow
                  id="n-order-inapp"
                  title="New order"
                  description="Dashboard bell & toast"
                  checked={notif.newOrderInApp}
                  onChange={(v) => {
                    setNotif({ ...notif, newOrderInApp: v });
                    markDirty();
                  }}
                />
                <ToggleRow
                  id="n-stock-inapp"
                  title="Low stock"
                  description="Inventory warning banner"
                  checked={notif.lowStockInApp}
                  onChange={(v) => {
                    setNotif({ ...notif, lowStockInApp: v });
                    markDirty();
                  }}
                />
                <ToggleRow
                  id="n-pay-inapp"
                  title="Payment failed"
                  description="Failed checkout alert"
                  checked={notif.paymentFailedInApp}
                  onChange={(v) => {
                    setNotif({ ...notif, paymentFailedInApp: v });
                    markDirty();
                  }}
                />
              </div>
              <div className="space-y-2 rounded-xl border p-4">
                <h3 className="text-sm font-semibold">Email alerts</h3>
                <ToggleRow
                  id="n-order-email"
                  title="New order"
                  description="Instant merchant email"
                  checked={notif.newOrderEmail}
                  onChange={(v) => {
                    setNotif({ ...notif, newOrderEmail: v });
                    markDirty();
                  }}
                />
                <ToggleRow
                  id="n-stock-email"
                  title="Low stock"
                  description="Daily threshold digest"
                  checked={notif.lowStockEmail}
                  onChange={(v) => {
                    setNotif({ ...notif, lowStockEmail: v });
                    markDirty();
                  }}
                />
                <ToggleRow
                  id="n-pay-email"
                  title="Payment failed"
                  description="Immediate email alert"
                  checked={notif.paymentFailedEmail}
                  onChange={(v) => {
                    setNotif({ ...notif, paymentFailedEmail: v });
                    markDirty();
                  }}
                />
                <ToggleRow
                  id="n-daily"
                  title="Daily summary (8:00 AM)"
                  description="Morning revenue digest"
                  checked={notif.dailySummaryEmail}
                  onChange={(v) => {
                    setNotif({ ...notif, dailySummaryEmail: v });
                    markDirty();
                  }}
                />
              </div>
            </div>
            <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
              <Field id="low-thresh" label="Low-stock alert threshold">
                <Input
                  id="low-thresh"
                  type="number"
                  min="1"
                  value={notif.lowStockThreshold}
                  onChange={(e) => {
                    setNotif({ ...notif, lowStockThreshold: e.target.value });
                    markDirty();
                  }}
                />
              </Field>
              <ToggleRow
                id="cust-updates"
                title="Customer order updates"
                description="Send email & WhatsApp receipts automatically."
                checked={notif.customerUpdates}
                onChange={(v) => {
                  setNotif({ ...notif, customerUpdates: v });
                  markDirty();
                }}
              />
            </div>
          </section>
        </TabsContent>

        <TabsContent value="security" className="space-y-6">
          <section className={`${panel} max-w-2xl space-y-4 p-5`}>
            <h2 className="font-semibold">Password &amp; 2-step verification</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cur-pw" label="Current password">
                <Input
                  id="cur-pw"
                  type="password"
                  value={security.currentPw}
                  onChange={(e) => setSecurity({ ...security, currentPw: e.target.value })}
                />
              </Field>
              <Field id="new-pw" label="New password">
                <Input
                  id="new-pw"
                  type="password"
                  value={security.newPw}
                  onChange={(e) => setSecurity({ ...security, newPw: e.target.value })}
                />
              </Field>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => demo("Password updated (demo)")}
            >
              Update password
            </Button>
            <div className="border-t pt-2">
              <ToggleRow
                id="sec-2fa"
                title="2-step verification"
                description="Require a one-time code on new device sign-ins."
                checked={security.twoStep}
                onChange={(v) => {
                  setSecurity({ ...security, twoStep: v });
                  markDirty();
                }}
              />
            </div>
          </section>

          <section className={`${panel} max-w-2xl p-5`}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Active sessions</h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSessions((s) => s.slice(0, 1));
                    demo("Signed out of all other sessions (demo)");
                  }}
                >
                  Sign out all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setSessions([]);
                    demo("Signed out on all devices (demo)");
                  }}
                >
                  Sign out on all devices
                </Button>
              </div>
            </div>
            <ul className="mt-4 divide-y text-sm">
              {sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium">{s.device}</p>
                    <p className="text-xs text-muted-foreground">{s.location}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{s.active}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={`${panel} max-w-2xl space-y-3 p-5`}>
            <h2 className="font-semibold">Redeem gift code</h2>
            <div className="flex gap-2">
              <Input
                aria-label="Gift code"
                placeholder="Enter gift code (e.g. STORVA30)"
                value={security.giftCode}
                onChange={(e) => setSecurity({ ...security, giftCode: e.target.value })}
              />
              <Button
                type="button"
                className="bg-forest text-primary-foreground"
                onClick={() =>
                  setSecurity((s) => ({
                    ...s,
                    giftResult: s.giftCode.trim()
                      ? "Code previewed (demo). Visit Subscription & Plans to apply."
                      : "Enter a code first.",
                  }))
                }
              >
                Redeem
              </Button>
            </div>
            {security.giftResult ? (
              <p className="text-xs text-muted-foreground">{security.giftResult}</p>
            ) : null}
          </section>

          <section className={`${panel} max-w-2xl p-5`}>
            <h2 className="font-semibold">Activity log</h2>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Action</th>
                  <th className="py-2 font-medium">By</th>
                  <th className="py-2 text-right font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activityLog.map((a, i) => (
                  <tr key={i}>
                    <td className="py-2.5">{a.action}</td>
                    <td className="py-2.5 text-muted-foreground">{a.actor}</td>
                    <td className="py-2.5 text-right text-muted-foreground">{a.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="max-w-2xl rounded-xl border border-danger/30 bg-danger-soft/40 p-5">
            <h2 className="flex items-center gap-2 font-semibold text-danger">
              <ShieldAlert className="size-4" /> Danger zone
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Permanently delete your STORVA merchant account and close your storefront.
            </p>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="mt-4"
              onClick={() => setDeleteOpen(true)}
            >
              Delete account
            </Button>
          </section>
        </TabsContent>
      </Tabs>

      {dirty ? (
        <div className="fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-3xl px-4 lg:bottom-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border bg-surface px-4 py-3 shadow-lg">
            <p className="text-sm font-medium">You have unsaved changes</p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setDirty(false);
                  demo("Changes discarded");
                }}
              >
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-forest text-primary-foreground"
                onClick={() => {
                  setDirty(false);
                  demo("Settings saved (demo)");
                }}
              >
                Save changes
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDestructiveDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete your STORVA account?"
        description="This is a demo confirmation. No account or store data will be deleted."
        confirmLabel="Confirm delete"
        onConfirm={() => {
          setDeleteOpen(false);
          demo("Account deletion cancelled in demo mode");
        }}
      />

      <GiftCodeDialog
        open={giftDialogOpen}
        onOpenChange={setGiftDialogOpen}
        onRedeemed={(preview) => demo(`Applied ${preview.plan} coupon (demo)`)}
      />
    </div>
  );
}
