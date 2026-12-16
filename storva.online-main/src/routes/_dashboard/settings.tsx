import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, Copy, ExternalLink, Gift, Globe, Info, Plus, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import { EmptyState, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
import { useDemoActions } from "@/components/demo-tools";
import { ReauthDialog } from "@/components/reauth-dialog";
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
import { redeemSubscriptionCoupon } from "@/lib/billing.functions";
import { buildUpiDeepLinks } from "@/lib/bank-account-rules";
import { getBankAccount, getCommerceSettings, saveBankAccount, saveCommerceSettings } from "@/lib/commerce.functions";
import {
  getStorefrontBaseDomain,
  isPlaceholderSlug,
  normalizeCustomDomain,
  sanitizeSlugInput,
  slugifyStoreName,
} from "@/lib/domain-rules";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { listAuditLog } from "@/lib/notifications.functions";
import { checkStoreSlugAvailability, generateAvailableStoreSlug } from "@/lib/onboarding.functions";
import { GST_RATES, INDIAN_STATES, type InternationalCurrency, type Region } from "@/lib/pricing-rules";
import { getStoreSettings, saveCustomDomain, updateStoreSettings } from "@/lib/store.functions";

type StateRule = { state: string; rate: number; cod: boolean; deliver: boolean };

const initialRules: StateRule[] = [];

export const Route = createFileRoute("/_dashboard/settings")({
  head: () =>
    pageHead(
      "Store settings",
      "Payments, shipping, GST, bank payouts, notifications and security.",
    ),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = useAccount();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const saveStoreFn = useServerFn(updateStoreSettings);
  const saveCustomDomainFn = useServerFn(saveCustomDomain);
  const checkSlugFn = useServerFn(checkStoreSlugAvailability);
  const suggestSlugFn = useServerFn(generateAvailableStoreSlug);
  const storeQuery = useQuery({
    queryKey: ["store-settings"],
    queryFn: () => getStoreSettings(),
    enabled: Boolean(user),
    retry: false,
  });
  const auditQuery = useQuery({
    queryKey: ["settings-audit-log"],
    queryFn: () => listAuditLog(),
    enabled: Boolean(user),
    retry: false,
  });
  const bankQuery = useQuery({
    queryKey: ["bank-account"],
    queryFn: () => getBankAccount(),
    enabled: Boolean(user),
    retry: false,
  });
  const commerceQuery = useQuery({
    queryKey: ["commerce-settings"],
    queryFn: () => getCommerceSettings(),
    enabled: Boolean(user),
    retry: false,
  });

  const { openUpgrade } = useDemoActions();
  const [dirty, setDirty] = useState(false);
  const markDirty = () => setDirty(true);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [upiReauthOpen, setUpiReauthOpen] = useState(false);
  const [upiReauthToken, setUpiReauthToken] = useState<string | null>(null);
  const [giftDialogOpen, setGiftDialogOpen] = useState(false);
  const [bankSaving, setBankSaving] = useState(false);
  const [bankReauthToken, setBankReauthToken] = useState<string | null>(null);
  const [bankReauthOpen, setBankReauthOpen] = useState(false);
  const [slugSaving, setSlugSaving] = useState(false);
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugFeedback, setSlugFeedback] = useState<string | null>(null);
  const [customDomain, setCustomDomain] = useState("");
  const [savedCustomDomain, setSavedCustomDomain] = useState("");
  const [customDomainSaving, setCustomDomainSaving] = useState(false);
  const [customDomainError, setCustomDomainError] = useState("");
  const [orderAlerts, setOrderAlerts] = useState(true);

  const [profile, setProfile] = useState({
    name: "",
    slug: "",
    logo: "",
    category: "Home & Living",
    phone: "",
    email: "",
    description: "",
    country: "India",
    currency: "INR (₹)",
    timezone: "Asia/Kolkata (IST)",
  });
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    const s = storeQuery.data;
    if (!s) return;
    setProfile((prev) => ({
      ...prev,
      name: s.store_name || prev.name,
      slug: s.store_slug || prev.slug,
      logo: s.logoUrl || prev.logo,
    }));
    const cd = typeof (s as { customDomain?: unknown }).customDomain === "string"
      ? String((s as { customDomain?: unknown }).customDomain)
      : "";
    setCustomDomain(cd);
    setSavedCustomDomain(cd);
    setOrderAlerts(s.order_alerts ?? true);
  }, [storeQuery.data]);

  useEffect(() => {
    const b = bankQuery.data;
    if (!b?.linked) return;
    setBank((prev) => ({
      ...prev,
      holder: b.accountHolderName || prev.holder,
      ifsc: b.ifscCode || prev.ifsc,
      bankName: b.bankName || prev.bankName,
      payoutUpi: b.upiId || prev.payoutUpi,
    }));
  }, [bankQuery.data]);

  useEffect(() => {
    const c = commerceQuery.data;
    if (!c) return;
    setGst((prev) => ({
      ...prev,
      legalName: c.legalName || "",
      gstin: c.gstin || "",
      state: c.businessState || prev.state || "Karnataka",
      defaultTaxRate: `${c.defaultGstRate}%`,
      pricesIncludeTax: c.pricesIncludeGst,
    }));
    setPayments((prev) => ({
      ...prev,
      upi: c.onlineUpiEnabled,
      cod: c.codEnabled,
      intlCards: c.internationalPaymentsEnabled,
      paypal: c.paypalEnabled,
      codFee: String(c.codFee ?? 0),
      upiId: c.merchantUpiId || "",
      upiName: c.merchantUpiName || "",
    }));
    setDelivery((prev) => ({
      ...prev,
      shippingFee: String(c.shippingFlatRate ?? 0),
      freeThreshold:
        c.freeShippingAbove === null || c.freeShippingAbove === undefined
          ? ""
          : String(c.freeShippingAbove),
      international: c.internationalPaymentsEnabled,
      currency: c.internationalCurrency || "INR",
    }));
    if (Array.isArray(c.regions)) {
      setStateRules(
        c.regions.map((r) => ({
          state: r.state,
          rate: r.rate ?? 0,
          cod: r.cod,
          deliver: r.deliver,
        })),
      );
    }
  }, [commerceQuery.data]);

  const submitBankSave = async (tokenOverride?: string) => {
    if (!user) {
      toast.error("Please sign in to save bank details.");
      return;
    }
    setBankSaving(true);
    try {
      await saveBankAccount({
        data: {
          accountHolderName: bank.holder.trim(),
          accountNumber: bank.account.trim(),
          confirmAccountNumber: bank.confirmAccount.trim(),
          ifscCode: bank.ifsc.trim(),
          bankName: bank.bankName.trim(),
          upiId: bank.payoutUpi.trim(),
          reauthToken: tokenOverride ?? bankReauthToken ?? undefined,
        },
      });
      await cache.invalidateQueries({ queryKey: ["bank-account"] });
      setBank((prev) => ({ ...prev, account: "", confirmAccount: "" }));
      toast.success("Payout bank details updated and confirmation email sent.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save payout bank details.";
      if (/REAUTH_REQUIRED:/i.test(msg)) {
        setBankReauthToken(null);
        setBankReauthOpen(true);
        return;
      }
      toast.error(msg);
    } finally {
      setBankSaving(false);
    }
  };

  const baseDomain = getStorefrontBaseDomain();

  const handleSuggestSlug = async () => {
    if (!user) {
      const base = slugifyStoreName(profile.name);
      setProfile({ ...profile, slug: base });
      setSlugAvailable(true);
      setSlugFeedback(null);
      markDirty();
      return;
    }
    setSlugChecking(true);
    try {
      const res = await suggestSlugFn({ data: { storeName: profile.name || "My Store" } });
      setProfile((prev) => ({ ...prev, slug: res.slug }));
      setSlugAvailable(true);
      setSlugFeedback(`${res.slug}.${baseDomain} is available`);
      markDirty();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not suggest a store slug.");
    } finally {
      setSlugChecking(false);
    }
  };

  const handleCheckSlug = async () => {
    if (!user) {
      setSlugAvailable(profile.slug.length >= 3);
      setSlugFeedback(null);
      return;
    }
    setSlugChecking(true);
    try {
      const res = await checkSlugFn({ data: { slug: profile.slug } });
      setSlugAvailable(res.available);
      setSlugFeedback(res.available ? `${profile.slug}.${baseDomain} is available` : (res.reason ?? "That store link is already taken."));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not check store link.");
    } finally {
      setSlugChecking(false);
    }
  };

  const handleSaveDomain = async () => {
    if (!user) {
      toast.error("Please sign in to save your store link.");
      return;
    }
    setSlugSaving(true);
    try {
      const res = await saveStoreFn({
        data: {
          storeName: profile.name.trim() || "My Store",
          storeSlug: profile.slug.trim().toLowerCase(),
          orderAlerts,
        },
      });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["store-settings"] }),
        cache.invalidateQueries({ queryKey: ["theme-editor"] }),
        cache.invalidateQueries({ queryKey: ["storefront"] }),
      ]);
      setSlugAvailable(true);
      setSlugFeedback(`Live at ${res.storeSlug}.${baseDomain}`);
      setDirty(false);
      toast.success("Store link saved and live");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save store link.");
    } finally {
      setSlugSaving(false);
    }
  };

  const handleSaveCustomDomain = async (nextRaw: string) => {
    if (!user) {
      toast.error("Please sign in to save your custom domain.");
      return;
    }
    const check = normalizeCustomDomain(nextRaw);
    if (!check.ok) {
      setCustomDomainError(check.error);
      return;
    }
    setCustomDomainError("");
    setCustomDomainSaving(true);
    try {
      const res = await saveCustomDomainFn({ data: { customDomain: check.domain } });
      setCustomDomain(res.customDomain);
      setSavedCustomDomain(res.customDomain);
      await cache.invalidateQueries({ queryKey: ["store-settings"] });
      toast.success(res.customDomain ? `Custom domain ${res.customDomain} saved` : "Custom domain removed");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save custom domain.";
      setCustomDomainError(msg);
      toast.error(msg);
    } finally {
      setCustomDomainSaving(false);
    }
  };

  const [gst, setGst] = useState({
    legalName: "",
    gstin: "",
    state: "Karnataka",
    defaultTaxRate: "12%",
    pricesIncludeTax: true,
    street: "",
    city: "",
    pin: "",
  });

  const [payments, setPayments] = useState({
    upi: true,
    razorpay: false,
    cod: true,
    intlCards: false,
    paypal: false,
    codFee: "0",
    upiId: "",
    upiName: "",
  });
  const [upiQrDataUrl, setUpiQrDataUrl] = useState("");

  const [delivery, setDelivery] = useState({
    shippingFee: "0",
    freeThreshold: "999",
    international: false,
    currency: "INR",
  });
  const [stateRules, setStateRules] = useState<StateRule[]>(initialRules);
  const [addStateVal, setAddStateVal] = useState("");

  const [bank, setBank] = useState({
    holder: "",
    account: "",
    confirmAccount: "",
    ifsc: "",
    bankName: "",
    payoutUpi: "",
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
    twoStep: false,
    giftCode: "",
    giftResult: "",
  });
  const [deleteOpen, setDeleteOpen] = useState(false);

  const validUpi = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(payments.upiId.trim());
  const availableStates = INDIAN_STATES.filter(
    (s) => !stateRules.some((r) => r.state === s),
  );

  const handleSaveAllSettings = async (tokenOverride?: string) => {
    if (!user) {
      toast.error("Please sign in to save settings.");
      return;
    }
    const cleanUpi = payments.upiId.trim();
    if (cleanUpi && !validUpi) {
      toast.error("Enter a valid UPI ID (e.g. yourstore@okaxis) before saving.");
      return;
    }
    setSettingsSaving(true);
    try {
      const parsedRate = Number(gst.defaultTaxRate.replace("%", ""));
      const defaultGstRate = (GST_RATES as readonly number[]).includes(parsedRate) ? parsedRate : 18;
      const validCurrency = (["USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"] as const).includes(
        delivery.currency as InternationalCurrency,
      )
        ? (delivery.currency as InternationalCurrency)
        : "USD";
      const validState = (INDIAN_STATES as readonly string[]).includes(gst.state)
        ? (gst.state as (typeof INDIAN_STATES)[number])
        : "";
      const validRegions: Region[] = stateRules
        .filter((r) => (INDIAN_STATES as readonly string[]).includes(r.state))
        .map((r) => ({
          state: r.state as (typeof INDIAN_STATES)[number],
          rate: Number.isFinite(r.rate) ? Math.max(0, r.rate) : 0,
          cod: r.cod,
          deliver: r.deliver,
        }));

      if (profile.slug.trim()) {
        await saveStoreFn({
          data: {
            storeName: profile.name.trim() || "My Store",
            storeSlug: profile.slug.trim().toLowerCase(),
            orderAlerts,
          },
        });
      }

      const commerceRes = await saveCommerceSettings({
        data: {
          legalName: gst.legalName.trim(),
          gstin: gst.gstin.trim().toUpperCase(),
          businessAddress: [gst.street.trim(), gst.city.trim(), gst.pin.trim()].filter(Boolean).join(", "),
          businessState: validState,
          gstEnabled: Boolean(gst.gstin.trim()),
          pricesIncludeGst: gst.pricesIncludeTax,
          defaultGstRate,
          invoicePrefix: "INV",
          shippingFlatRate: Math.max(0, Number(delivery.shippingFee) || 0),
          freeShippingAbove:
            delivery.freeThreshold.trim() === "" ? null : Math.max(0, Number(delivery.freeThreshold) || 0),
          codEnabled: payments.cod,
          onlineUpiEnabled: payments.upi,
          merchantUpiId: cleanUpi,
          merchantUpiName: payments.upiName.trim() || profile.name.trim(),
          merchantUpiNote: "",
          internationalPaymentsEnabled: payments.intlCards,
          paypalEnabled: payments.paypal,
          internationalCurrency: validCurrency,
          codFee: Math.max(0, Number(payments.codFee) || 0),
          codMaxOrder: commerceQuery.data?.codMaxOrder ?? null,
          regions: validRegions,
          reauthToken: tokenOverride ?? upiReauthToken ?? undefined,
        },
      });

      await Promise.all([
        cache.invalidateQueries({ queryKey: ["store-settings"] }),
        cache.invalidateQueries({ queryKey: ["commerce-settings"] }),
        cache.invalidateQueries({ queryKey: ["payment-settings"] }),
        cache.invalidateQueries({ queryKey: ["storefront"] }),
      ]);
      setDirty(false);
      toast.success(
        cleanUpi
          ? "Settings saved — Google Pay & Direct UPI updated"
          : "Store & payment settings saved",
      );
      if (commerceRes?.schemaWarning) {
        toast.info(commerceRes.schemaWarning);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save settings.";
      if (/REAUTH_REQUIRED:/i.test(msg)) {
        setUpiReauthToken(null);
        setUpiReauthOpen(true);
        return;
      }
      toast.error(msg);
    } finally {
      setSettingsSaving(false);
    }
  };

  useEffect(() => {
    if (!validUpi) {
      setUpiQrDataUrl("");
      return;
    }
    let active = true;
    const { upiUri } = buildUpiDeepLinks({
      upiId: payments.upiId,
      payeeName: payments.upiName || profile.name,
    });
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
  }, [payments.upiId, payments.upiName, profile.name, validUpi]);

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
                    {(profile.name.trim() || "S").slice(0, 2).toUpperCase()}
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
                    const nextName = e.target.value;
                    setProfile((prev) => ({
                      ...prev,
                      name: nextName,
                      ...(!prev.slug || isPlaceholderSlug(prev.slug)
                        ? { slug: slugifyStoreName(nextName) }
                        : {}),
                    }));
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
              <Field
                id="set-slug"
                label={`Free store domain (.${baseDomain})`}
                hint="Free for all stores. Edit your store name before .storva.online."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-52 flex-1 items-center overflow-hidden rounded-lg border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
                    <Input
                      id="set-slug"
                      value={profile.slug}
                      placeholder="yourstorename"
                      onChange={(e) => {
                        setProfile({
                          ...profile,
                          slug: sanitizeSlugInput(e.target.value),
                        });
                        setSlugAvailable(null);
                        setSlugFeedback(null);
                        markDirty();
                      }}
                      className="min-w-20 flex-1 border-0 shadow-none focus-visible:ring-0"
                    />
                    <span className="whitespace-nowrap border-l bg-secondary px-2.5 py-2 text-xs font-medium text-forest">
                      .{baseDomain}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={slugChecking || slugSaving}
                    onClick={() => void handleSuggestSlug()}
                  >
                    Suggest
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={slugChecking || slugSaving}
                    onClick={() => void handleCheckSlug()}
                  >
                    {slugChecking ? "Checking…" : "Check"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={slugSaving || slugChecking}
                    onClick={() => void handleSaveDomain()}
                    className="bg-forest text-primary-foreground"
                  >
                    <Globe className="size-3.5" /> {slugSaving ? "Saving…" : "Save domain"}
                  </Button>
                </div>
                <div className="mt-2 space-y-1.5 rounded-lg border border-forest/20 bg-forest-soft/50 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-muted-foreground">Live store link: </span>
                      <span className="break-all font-mono font-semibold text-forest">
                        https://{profile.slug || "yourstorename"}.{baseDomain}
                      </span>
                    </div>
                    {profile.slug.length >= 3 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={async () => {
                            const url = `https://${profile.slug}.${baseDomain}`;
                            try {
                              await navigator.clipboard.writeText(url);
                              toast.success("Store link copied");
                            } catch {
                              toast.error(`Store link: ${url}`);
                            }
                          }}
                        >
                          <Copy className="size-3" /> Copy
                        </Button>
                        <Link
                          to="/shop/$slug"
                          params={{ slug: profile.slug }}
                          className="inline-flex items-center gap-1 font-medium text-forest hover:underline"
                        >
                          <ExternalLink className="size-3" /> Open store
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  {slugAvailable !== null || slugFeedback ? (
                    <p className={slugAvailable === false ? "text-danger" : "text-forest"}>
                      {slugFeedback ??
                        (slugAvailable
                          ? `https://${profile.slug}.${baseDomain} is available`
                          : "Enter at least 3 characters")}
                    </p>
                  ) : null}
                </div>
              </Field>
              <Field
                id="set-custom-domain"
                label="Custom domain (use your own purchased domain)"
                hint="Already bought a domain (e.g. yourbrand.com or shop.yourbrand.in)? Connect it here."
                error={customDomainError || undefined}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="set-custom-domain"
                    value={customDomain}
                    placeholder="e.g. yourbrand.com or shop.yourbrand.com"
                    onChange={(e) => {
                      setCustomDomain(e.target.value);
                      if (customDomainError) setCustomDomainError("");
                    }}
                    className="min-w-48 flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={customDomainSaving}
                    onClick={() => void handleSaveCustomDomain(customDomain)}
                    className="bg-forest text-primary-foreground"
                  >
                    <Globe className="size-3.5" /> {customDomainSaving ? "Saving…" : "Connect domain"}
                  </Button>
                  {savedCustomDomain ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={customDomainSaving}
                      onClick={() => void handleSaveCustomDomain("")}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
                {savedCustomDomain ? (
                  <div className="mt-2 space-y-1.5 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs">
                    <p className="font-medium text-forest">
                      Connected domain:{" "}
                      <a
                        href={`https://${savedCustomDomain}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono underline"
                      >
                        https://{savedCustomDomain}
                      </a>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      In your domain registrar DNS settings, add an <strong>A</strong> record (<code className="font-mono">@ → 76.76.21.21</code>) or a{" "}
                      <strong>CNAME</strong> record (<code className="font-mono">www → cname.vercel-dns.com</code>), and add the domain in your Vercel project Domains tab.
                    </p>
                  </div>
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
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={validUpi && payments.upi ? "good" : "neutral"}>
                  Direct UPI Active (0% fee)
                </StatusBadge>
                <Button
                  type="button"
                  size="sm"
                  disabled={settingsSaving}
                  onClick={() => void handleSaveAllSettings()}
                  className="bg-forest text-primary-foreground"
                >
                  {settingsSaving ? "Saving…" : "Save Payments & UPI"}
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link to="/payments">Configure providers →</Link>
                </Button>
              </div>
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
                <Field id="upi-id" label="Merchant UPI ID (Google Pay, PhonePe, Paytm)">
                  <Input
                    id="upi-id"
                    value={payments.upiId}
                    onChange={(e) => {
                      setPayments({ ...payments, upiId: e.target.value });
                      markDirty();
                    }}
                    placeholder="yourbusiness@okicici"
                  />
                </Field>
                <Field id="upi-name" label="Account holder / Business name">
                  <Input
                    id="upi-name"
                    value={payments.upiName}
                    onChange={(e) => {
                      setPayments({ ...payments, upiName: e.target.value });
                      markDirty();
                    }}
                    placeholder="Shown to shoppers in UPI apps"
                  />
                </Field>
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                  <strong>Recommended:</strong> Use a merchant UPI ID (Google Pay for Business, PhonePe Business, or Paytm for Business). Personal UPI IDs may be declined when shoppers tap Pay via Google Pay.
                </p>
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
              {bankQuery.data?.linked ? (
                <StatusBadge tone="good">
                  <CheckCircle2 className="mr-1 size-3.5" /> Saved {bankQuery.data.maskedAccountNumber}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">Not linked</StatusBadge>
              )}
            </div>
            {bankQuery.data?.schemaError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-3 text-xs text-[#78350F]"
              >
                <p className="font-semibold">Database setup required for Bank Account</p>
                <p className="mt-1 font-mono text-[11px]">{bankQuery.data.schemaError}</p>
              </div>
            ) : null}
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
                hint={
                  bank.account
                    ? `Masked preview: ••••${bank.account.slice(-4)}`
                    : bankQuery.data?.linked
                      ? `Current saved: ${bankQuery.data.maskedAccountNumber} (leave blank to keep)`
                      : "6–18 digits (only last 4 digits are ever shown)"
                }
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
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <p className="text-xs text-muted-foreground">
                Requires password or Google session confirmation. Sends a security alert to your email.
              </p>
              <Button
                type="button"
                size="sm"
                className="bg-forest text-primary-foreground"
                disabled={bankSaving}
                onClick={() => void submitBankSave()}
              >
                {bankSaving ? "Saving…" : "Save bank details"}
              </Button>
            </div>
          </section>

          <section className={`${panel} overflow-hidden p-5`}>
            <h2 className="font-semibold">Recent payouts</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              Razorpay &amp; UPI payouts settle directly to your linked bank account. No payout records yet.
            </p>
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
              onClick={() => toast.info("Manage password and sign-in security in Your Profile.")}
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
            <h2 className="font-semibold">Current session</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              {user?.email ? `Signed in as ${user.email}` : "Not signed in"}
            </p>
          </section>

          <section className={`${panel} max-w-2xl space-y-3 p-5`}>
            <h2 className="font-semibold">Redeem gift code</h2>
            <div className="flex gap-2">
              <Input
                aria-label="Gift code"
                placeholder="Enter gift code"
                value={security.giftCode}
                onChange={(e) => setSecurity({ ...security, giftCode: e.target.value })}
              />
              <Button
                type="button"
                className="bg-forest text-primary-foreground"
                onClick={async () => {
                  const clean = security.giftCode.trim();
                  if (!clean) {
                    setSecurity((s) => ({ ...s, giftResult: "Enter a code first." }));
                    return;
                  }
                  try {
                    const res = await redeemSubscriptionCoupon({ data: { code: clean } });
                    await Promise.all([
                      cache.invalidateQueries({ queryKey: ["billing-overview"] }),
                      cache.invalidateQueries({ queryKey: ["ai-credits-summary"] }),
                      cache.invalidateQueries({ queryKey: ["app-shell-meta"] }),
                      cache.invalidateQueries({ queryKey: ["store-plan-usage"] }),
                    ]);
                    const resObj = res as unknown as {
                      planName?: string;
                      durationDays?: number;
                      activated_immediately?: boolean;
                    };
                    setSecurity((s) => ({
                      ...s,
                      giftCode: "",
                      giftResult: `Applied to ${resObj.planName ?? "your plan"} (${resObj.durationDays ?? 30} days).`,
                    }));
                    toast.success(`Coupon ${clean} redeemed!`);
                    if (resObj.activated_immediately) {
                      void navigate({ to: "/dashboard" });
                    }
                  } catch (err) {
                    setSecurity((s) => ({
                      ...s,
                      giftResult: err instanceof Error ? err.message : "Could not redeem gift code.",
                    }));
                  }
                }}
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
            {(auditQuery.data ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">No store activity logged yet.</p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 font-medium">Action</th>
                    <th className="py-2 font-medium">Entity</th>
                    <th className="py-2 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(auditQuery.data ?? []).slice(0, 10).map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5">{a.action}</td>
                      <td className="py-2.5 text-muted-foreground">{a.entity}</td>
                      <td className="py-2.5 text-right text-muted-foreground">
                        {new Date(a.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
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
        <div
          data-sticky-action-bar="true"
          className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-3xl px-4 lg:bottom-4"
        >
          <div className="flex items-center justify-between gap-3 rounded-xl border bg-surface px-4 py-3 shadow-lg">
            <p className="text-sm font-medium">You have unsaved changes</p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setDirty(false);
                  toast.message("Changes discarded");
                }}
              >
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={settingsSaving}
                className="bg-forest text-primary-foreground"
                onClick={() => void handleSaveAllSettings()}
              >
                {settingsSaving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDestructiveDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete your STORVA account?"
        description="Contact support@storva.online from your registered email to permanently close your merchant account and storefront."
        confirmLabel="Close"
        onConfirm={() => {
          setDeleteOpen(false);
          toast.info("Send an account closure request to support@storva.online from your registered email.");
        }}
      />

      <GiftCodeDialog
        open={giftDialogOpen}
        onOpenChange={setGiftDialogOpen}
        onRedeemed={(preview) => toast.success(`Applied ${preview.plan} coupon`)}
      />

      <ReauthDialog
        open={bankReauthOpen}
        actionDescription="update your payout bank account details"
        onClose={() => setBankReauthOpen(false)}
        onVerified={(token) => {
          setBankReauthToken(token);
          setBankReauthOpen(false);
          void submitBankSave(token);
        }}
      />

      <ReauthDialog
        open={upiReauthOpen}
        actionDescription="update your Google Pay / UPI ID"
        onClose={() => setUpiReauthOpen(false)}
        onVerified={(token) => {
          setUpiReauthToken(token);
          setUpiReauthOpen(false);
          void handleSaveAllSettings(token);
        }}
      />
    </div>
  );
}
