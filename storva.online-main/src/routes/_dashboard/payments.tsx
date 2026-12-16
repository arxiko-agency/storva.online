import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import { BankTransferManager } from "@/components/bank-transfer-manager";
import { ErrorState, Field } from "@/components/dash";
import { PaymentMethodBadge, ProviderLogo } from "@/components/payment-logos";
import { ReauthDialog } from "@/components/reauth-dialog";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { UPI_VPA_RE, buildUpiDeepLinks, isValidSafeQrUrl } from "@/lib/bank-account-rules";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { tEditor } from "@/lib/i18n";
import {
  deleteBankTransferAccount,
  disconnectPaymentProvider,
  getMerchantPaymentLogs,
  getPaymentSettingsPageData,
  reconcileMerchantPaymentsNow,
  saveBankTransferAccount,
  saveDirectAndManualSettings,
  saveDirectUpiSettings,
  savePaymentOptions,
  savePaymentProviderConfig,
  setDefaultBankTransferAccount,
  testPaymentProviderConnection,
  togglePaymentProviderEnabled,
  updateProviderMethods,
} from "@/lib/payment-gateways.functions";
import {
  getProviderWebhookUrl,
  PAYMENT_METHOD_CATALOG,
  PAYMENT_PROVIDER_LIST,
  PAYMENT_PROVIDER_MAP,
  type GatewayMode,
  type MerchantProviderStatusView,
  type PaymentMethodId,
  type PaymentProviderId,
} from "@/lib/payment-providers";
import { cn } from "@/lib/utils";

/** Direct UPI (QR / Google Pay + manual UTR) is disabled platform-wide; hide its settings card. */
const SHOW_DIRECT_UPI_SETTINGS = false;

export const Route = createFileRoute("/_dashboard/payments")({
  head: () =>
    pageHead(
      "Payments",
      "Connect Razorpay, Cashfree, PhonePe, Paytm, or PayPal, and manage bank transfer and Cash on Delivery.",
    ),
  component: PaymentsPage,
});

function ProviderStatusPill({ view }: { view: MerchantProviderStatusView }) {
  if (view.isEnabled && view.testStatus === "passed") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#D5F5E3] px-2.5 py-0.5 text-[11px] font-medium text-[#0B5D38]">
        Active
      </span>
    );
  }
  if (view.connected) {
    return (
      <span className="inline-flex items-center rounded-full bg-[#FFEAC2] px-2.5 py-0.5 text-[11px] font-medium text-[#7A4B00]">
        Inactive
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#ECECED] px-2.5 py-0.5 text-[11px] font-medium text-[#4A4A4A]">
      Not connected
    </span>
  );
}

const CARD =
  "rounded-2xl border border-[#E3E3E3] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]";
const PRIMARY_BTN =
  "bg-[#1A1A1A] text-white hover:bg-[#303030] focus-visible:ring-[#1A1A1A]";

function PaymentsPage() {
  const { user } = useAccount();
  const locale = "en" as const;
  const qc = useQueryClient();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const enabled = Boolean(user && hasSupabaseEnv);

  const pageQuery = useQuery({
    queryKey: ["payment-settings"],
    queryFn: () => getPaymentSettingsPageData(),
    enabled,
    retry: false,
  });

  // Navigation / modal states
  const [chooseProviderOpen, setChooseProviderOpen] = useState(false);
  const [providerSearch, setProviderSearch] = useState("");
  const [addMethodOpen, setAddMethodOpen] = useState(false);
  const [methodSearch, setMethodSearch] = useState("");
  const [addMethodTab, setAddMethodTab] = useState<"method" | "provider">("method");

  const [configProvider, setConfigProvider] = useState<PaymentProviderId | null>(null);
  const [configMode, setConfigMode] = useState<GatewayMode>("test");
  const [configCreds, setConfigCreds] = useState<Record<string, string>>({});
  const [configDirty, setConfigDirty] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<PaymentProviderId | null>(null);
  const [reauthToken, setReauthToken] = useState<string | null>(null);
  const [pendingReauth, setPendingReauth] = useState<{
    description: string;
    retry: (token: string) => void;
  } | null>(null);

  // Manual payment methods hydrated from DB
  const [addManualOpen, setAddManualOpen] = useState(false);
  const [expandedManual, setExpandedManual] = useState<
    "cod" | "upi" | "bank_transfer" | "custom" | null
  >(null);

  const [upiEnabled, setUpiEnabled] = useState(true);
  const [upiId, setUpiId] = useState("");
  const [upiName, setUpiName] = useState("");
  const [upiNote, setUpiNote] = useState("");
  const [upiQrPreview, setUpiQrPreview] = useState("");

  const [codEnabled, setCodEnabled] = useState(true);
  const [codFee, setCodFee] = useState("0");
  const [codMin, setCodMin] = useState("");
  const [codMax, setCodMax] = useState("");
  const [codPincodesInput, setCodPincodesInput] = useState("");

  const [bankEnabled, setBankEnabled] = useState(false);
  const [bankInstructions, setBankInstructions] = useState("");

  const [customEnabled, setCustomEnabled] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");
  const [customQrUrl, setCustomQrUrl] = useState("");
  const [upiInlineError, setUpiInlineError] = useState("");

  // Section C: Payment options
  const [captureMethod, setCaptureMethod] = useState<"automatic" | "manual">("automatic");
  const [currency, setCurrency] = useState<
    "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "AUD" | "CAD"
  >("INR");
  const [timeoutMinutes, setTimeoutMinutes] = useState("30");
  const [refundPolicy, setRefundPolicy] = useState("");

  useEffect(() => {
    const d = pageQuery.data;
    if (!d) return;
    setUpiEnabled(d.directUpi.enabled);
    setUpiId(d.directUpi.upiId);
    setUpiName(d.directUpi.payeeName);
    setUpiNote(d.directUpi.note);
    setCodEnabled(d.manualCod.enabled);
    setCodFee(String(d.manualCod.codFee ?? 0));
    setCodMin(d.manualCod.codMinOrder !== null ? String(d.manualCod.codMinOrder) : "");
    setCodMax(d.manualCod.codMaxOrder !== null ? String(d.manualCod.codMaxOrder) : "");
    setCodPincodesInput(d.manualCod.codPincodes.join(", "));
    setBankEnabled(d.bankTransfer.enabled);
    setBankInstructions(d.bankTransfer.instructions);
    setCustomEnabled(d.customMethod.enabled);
    setCustomName(d.customMethod.name);
    setCustomInstructions(d.customMethod.instructions);
    setCustomQrUrl(d.customMethod.qrUrl ?? "");
    setCaptureMethod(d.paymentOptions.captureMethod);
    setCurrency(d.paymentOptions.currency);
    setTimeoutMinutes(String(d.paymentOptions.timeoutMinutes));
    setRefundPolicy(d.paymentOptions.refundPolicy);
  }, [pageQuery.data]);

  useEffect(() => {
    const clean = upiId.trim();
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(clean)) {
      setUpiQrPreview("");
      return;
    }
    let alive = true;
    const { upiUri } = buildUpiDeepLinks({
      upiId: clean,
      payeeName: upiName.trim() || "Merchant",
      note: upiNote.trim(),
    });
    QRCode.toDataURL(upiUri, { width: 160, margin: 1 })
      .then((url) => {
        if (alive) setUpiQrPreview(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [upiId, upiName, upiNote]);

  const openProviderConfig = (providerId: PaymentProviderId) => {
    const view = pageQuery.data?.providers[providerId];
    const meta = PAYMENT_PROVIDER_MAP[providerId];
    const initialMode: GatewayMode = view?.mode ?? "test";
    const initialFields: Record<string, string> = {};
    for (const f of meta.fields) {
      if (!f.secret && view?.credentialsHint && typeof view.credentialsHint[f.key] === "string") {
        // Keep public non-masked strings if stored as plain values (clientVersion, website, webhookId, webhookUsername)
        const val = String(view.credentialsHint[f.key]);
        initialFields[f.key] = val.includes("••••") ? "" : val;
      } else {
        initialFields[f.key] =
          f.key === "website"
            ? initialMode === "test"
              ? "WEBSTAGING"
              : "DEFAULT"
            : (f.defaultValue ?? "");
      }
    }
    setConfigProvider(providerId);
    setConfigMode(initialMode);
    setConfigCreds(initialFields);
    setConfigDirty(false);
    setChooseProviderOpen(false);
    setAddMethodOpen(false);
  };

  const isReauthError = (err: unknown) =>
    err instanceof Error && /REAUTH_REQUIRED:/i.test(err.message);

  const saveConfigMutation = useMutation({
    mutationFn: (input: {
      provider: PaymentProviderId;
      mode: GatewayMode;
      credentials: Record<string, string>;
      reauthToken?: string;
    }) =>
      savePaymentProviderConfig({
        data: { ...input, reauthToken: input.reauthToken ?? reauthToken ?? undefined },
      }),
    onSuccess: () => {
      setConfigDirty(false);
      void qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success("Credentials saved. Run Test connection before enabling.");
    },
    onError: (err, vars) => {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: `save ${PAYMENT_PROVIDER_MAP[vars.provider].name} credentials`,
          retry: (token) => saveConfigMutation.mutate({ ...vars, reauthToken: token }),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not save credentials");
    },
  });

  const testConnMutation = useMutation({
    mutationFn: (input: {
      provider: PaymentProviderId;
      mode: GatewayMode;
      credentials: Record<string, string>;
      reauthToken?: string;
    }) =>
      testPaymentProviderConnection({
        data: { ...input, reauthToken: input.reauthToken ?? reauthToken ?? undefined },
      }),
    onSuccess: (res) => {
      setConfigDirty(false);
      void qc.invalidateQueries({ queryKey: ["payment-settings"] });
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    },
    onError: (err, vars) => {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: `update and test ${PAYMENT_PROVIDER_MAP[vars.provider].name} credentials`,
          retry: (token) => testConnMutation.mutate({ ...vars, reauthToken: token }),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Connection test failed");
    },
  });

  const toggleEnabledMutation = useMutation({
    mutationFn: (input: { provider: PaymentProviderId; enabled: boolean }) =>
      togglePaymentProviderEnabled({ data: input }),
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success(
        `${PAYMENT_PROVIDER_MAP[vars.provider].name} ${vars.enabled ? "enabled" : "disabled"}`,
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update status"),
  });

  const updateMethodsMutation = useMutation({
    mutationFn: (input: { provider: PaymentProviderId; methods: string[] }) =>
      updateProviderMethods({ data: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success("Payment methods updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update methods"),
  });

  const disconnectMutation = useMutation({
    mutationFn: (input: { provider: PaymentProviderId; reauthToken?: string } | PaymentProviderId) => {
      const normalized =
        typeof input === "string"
          ? { provider: input, reauthToken: reauthToken ?? undefined }
          : { provider: input.provider, reauthToken: input.reauthToken ?? reauthToken ?? undefined };
      return disconnectPaymentProvider({ data: normalized });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["payment-settings"] });
      setDisconnectTarget(null);
      setConfigProvider(null);
      toast.success("Provider disconnected");
    },
    onError: (err, vars) => {
      const providerId = typeof vars === "string" ? vars : vars.provider;
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: `disconnect ${PAYMENT_PROVIDER_MAP[providerId].name}`,
          retry: (token) => disconnectMutation.mutate({ provider: providerId, reauthToken: token }),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not disconnect provider");
    },
  });

  const directUpiMutation = useMutation({
    mutationFn: (input: {
      onlineUpiEnabled: boolean;
      merchantUpiId: string;
      merchantUpiName: string;
      merchantUpiNote: string;
      reauthToken?: string;
    }) =>
      saveDirectUpiSettings({
        data: { ...input, reauthToken: input.reauthToken ?? reauthToken ?? undefined },
      }),
    onSuccess: async (res) => {
      qc.setQueryData(
        ["payment-settings"],
        (prev: typeof pageQuery.data | undefined) =>
          prev ? { ...prev, directUpi: res.directUpi } : prev,
      );
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      if (res.schemaWarning) {
        toast.success("Google Pay / Direct UPI settings saved");
        toast.info(res.schemaWarning);
      } else {
        toast.success("Direct UPI settings saved — Google Pay & UPI QR ready at checkout");
      }
    },
    onError: (err, vars) => {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: "update your Direct UPI ID",
          retry: (token) => directUpiMutation.mutate({ ...vars, reauthToken: token }),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not save Direct UPI settings");
    },
  });

  const saveDirectUpi = (nextEnabled?: boolean) => {
    const cleanId = upiId.trim();
    const resolvedEnabled = nextEnabled ?? upiEnabled;
    if (cleanId && !UPI_VPA_RE.test(cleanId)) {
      const msg = "Enter a valid UPI ID in name@bank format (e.g. yourstore@okaxis).";
      setUpiInlineError(msg);
      toast.error(msg);
      return;
    }
    if (resolvedEnabled && !cleanId) {
      toast.error("Enter your UPI ID (e.g. yourstore@okaxis) before enabling Direct UPI.");
      setExpandedManual("upi");
      return;
    }
    setUpiInlineError("");
    directUpiMutation.mutate({
      onlineUpiEnabled: resolvedEnabled,
      merchantUpiId: cleanId,
      merchantUpiName: upiName.trim(),
      merchantUpiNote: upiNote.trim(),
    });
  };

  const directAndManualMutation = useMutation({
    mutationFn: (input: {
      onlineUpiEnabled: boolean;
      merchantUpiId: string;
      merchantUpiName: string;
      merchantUpiNote: string;
      codEnabled: boolean;
      codFee: number;
      codMinOrder: number | null;
      codMaxOrder: number | null;
      codPincodes: string[];
      bankTransferEnabled: boolean;
      bankTransferInstructions: string;
      customMethodEnabled: boolean;
      customMethodName: string;
      customMethodInstructions: string;
      customMethodQrUrl: string;
      reauthToken?: string;
    }) =>
      saveDirectAndManualSettings({
        data: { ...input, reauthToken: input.reauthToken ?? reauthToken ?? undefined },
      }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      const warning = (res as { schemaWarning?: string | null } | undefined)?.schemaWarning;
      if (warning) {
        toast.success("Direct UPI & basic COD settings saved");
        toast.info(warning);
      } else {
        toast.success("Manual payment settings saved");
      }
    },
    onError: (err, vars) => {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: "update your Direct UPI ID",
          retry: (token) => directAndManualMutation.mutate({ ...vars, reauthToken: token }),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not save settings");
    },
  });

  const paymentOptionsMutation = useMutation({
    mutationFn: (input: {
      captureMethod: "automatic" | "manual";
      currency: "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "AUD" | "CAD";
      timeoutMinutes: number;
      refundPolicy: string;
    }) => savePaymentOptions({ data: input }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      const warning = (res as { schemaWarning?: string | null } | undefined)?.schemaWarning;
      if (warning) {
        toast.success("Payment options saved");
        toast.info(warning);
      } else {
        toast.success("Payment options saved");
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save options"),
  });

  const handleSaveBankTransferAccount = async (
    input: {
      id?: string;
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      confirmAccountNumber: string;
      ifscCode: string;
      accountType: "savings" | "current";
      branch: string;
      upiId: string;
      instructions: string;
      isDefault: boolean;
    },
    tokenOverride?: string,
  ) => {
    try {
      await saveBankTransferAccount({
        data: { ...input, reauthToken: tokenOverride ?? reauthToken ?? undefined },
      });
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success("Bank account saved");
    } catch (err) {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: input.id ? "update your bank transfer account" : "add a bank transfer account",
          retry: (token) => void handleSaveBankTransferAccount(input, token),
        });
        return;
      }
      const msg = err instanceof Error ? err.message : "Could not save bank account";
      toast.error(msg);
      throw err;
    }
  };

  const handleSetDefaultBankAccount = async (accountId: string, tokenOverride?: string) => {
    try {
      await setDefaultBankTransferAccount({
        data: { accountId, reauthToken: tokenOverride ?? reauthToken ?? undefined },
      });
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success("Default bank account updated");
    } catch (err) {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: "change your default bank account",
          retry: (token) => void handleSetDefaultBankAccount(accountId, token),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not update default account");
    }
  };

  const handleDeleteBankAccount = async (accountId: string, tokenOverride?: string) => {
    try {
      await deleteBankTransferAccount({
        data: { accountId, reauthToken: tokenOverride ?? reauthToken ?? undefined },
      });
      await qc.invalidateQueries({ queryKey: ["payment-settings"] });
      toast.success("Bank account deleted");
    } catch (err) {
      if (isReauthError(err)) {
        setReauthToken(null);
        setPendingReauth({
          description: "delete a bank transfer account",
          retry: (token) => void handleDeleteBankAccount(accountId, token),
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not delete bank account");
    }
  };

  const providersMap = pageQuery.data?.providers;
  const connectedOnlineProviders = useMemo(() => {
    if (!providersMap) return [];
    return PAYMENT_PROVIDER_LIST.filter((p) => providersMap[p.id]?.connected);
  }, [providersMap]);

  const filteredProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    if (!q) return PAYMENT_PROVIDER_LIST;
    return PAYMENT_PROVIDER_LIST.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.methodsSummary.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [providerSearch]);

  const filteredMethods = useMemo(() => {
    const q = methodSearch.trim().toLowerCase();
    if (!q) return PAYMENT_METHOD_CATALOG;
    return PAYMENT_METHOD_CATALOG.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q),
    );
  }, [methodSearch]);

  const filteredMethodProviders = useMemo(() => {
    const q = methodSearch.trim().toLowerCase();
    if (!q) return PAYMENT_PROVIDER_LIST;
    return PAYMENT_PROVIDER_LIST.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.supportedMethods.some((mid) => {
          const m = PAYMENT_METHOD_CATALOG.find((x) => x.id === mid);
          return m?.label.toLowerCase().includes(q);
        }),
    );
  }, [methodSearch]);

  const saveDirectAndManual = (
    overrides?: Partial<{
      upiEnabled: boolean;
      codEnabled: boolean;
      bankEnabled: boolean;
      customEnabled: boolean;
    }>,
  ) => {
    const nextUpiEnabled = overrides?.upiEnabled ?? upiEnabled;
    const nextCodEnabled = overrides?.codEnabled ?? codEnabled;
    const nextBankEnabled = overrides?.bankEnabled ?? bankEnabled;
    const nextCustomEnabled = overrides?.customEnabled ?? customEnabled;
    const parsedCodFee = Math.max(0, Number(codFee) || 0);
    const parsedCodMin = codMin.trim() === "" ? null : Math.max(0, Number(codMin) || 0);
    const parsedCodMax = codMax.trim() === "" ? null : Math.max(0, Number(codMax) || 0);
    const parsedPincodes = codPincodesInput
      .split(/[\s,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const invalidPin = parsedPincodes.find((p) => !/^[1-9]\d{5}$/.test(p));
    if (invalidPin) {
      toast.error(`Invalid PIN code "${invalidPin}". Use 6-digit Indian PIN codes.`);
      return;
    }
    if (nextCustomEnabled && !customName.trim()) {
      toast.error("Enter a name for your custom payment method before enabling it.");
      return;
    }
    if (upiId.trim() && !UPI_VPA_RE.test(upiId.trim())) {
      const msg = "Enter a valid UPI ID in name@bank format (e.g. yourstore@okaxis).";
      setUpiInlineError(msg);
      toast.error(msg);
      return;
    }
    setUpiInlineError("");
    if (customQrUrl.trim() && !isValidSafeQrUrl(customQrUrl.trim())) {
      toast.error("Custom QR image must be an uploaded PNG/JPG/WebP under 350KB or an https:// URL.");
      return;
    }
    directAndManualMutation.mutate({
      onlineUpiEnabled: nextUpiEnabled,
      merchantUpiId: upiId.trim(),
      merchantUpiName: upiName.trim(),
      merchantUpiNote: upiNote.trim(),
      codEnabled: nextCodEnabled,
      codFee: parsedCodFee,
      codMinOrder: parsedCodMin,
      codMaxOrder: parsedCodMax,
      codPincodes: parsedPincodes,
      bankTransferEnabled: nextBankEnabled,
      bankTransferInstructions: bankInstructions.trim(),
      customMethodEnabled: nextCustomEnabled,
      customMethodName: customName.trim(),
      customMethodInstructions: customInstructions.trim(),
      customMethodQrUrl: customQrUrl.trim(),
    });
  };

  const activeConfigMeta = configProvider ? PAYMENT_PROVIDER_MAP[configProvider] : null;
  const activeConfigView =
    configProvider && providersMap ? providersMap[configProvider] : null;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const webhookUrl = configProvider
    ? getProviderWebhookUrl(origin, configProvider, pageQuery.data?.storeSlug ?? null)
    : "";

  const canEnableInSheet = Boolean(
    activeConfigView && activeConfigView.testStatus === "passed" && !configDirty,
  );

  return (
    <div className="-mx-[max(1rem,env(safe-area-inset-left))] -mt-6 min-h-[calc(100vh-4rem)] bg-[#F6F6F7] px-[max(1rem,env(safe-area-inset-left))] pt-6 pb-28 text-[#1A1A1A] sm:-mx-[max(1.5rem,env(safe-area-inset-left))] sm:px-[max(1.5rem,env(safe-area-inset-left))] sm:pb-24 lg:-mx-10 lg:px-10 lg:pb-10">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">
            {tEditor(locale, "paymentsTitle")}
          </h1>
          <p className="mt-1 text-xs text-[#616161] sm:text-sm">
            {tEditor(locale, "paymentsSubtitle")}
          </p>
        </div>

        {!user ? (
          <section className={CARD}>
            <h2 className="text-base font-semibold">Sign in to configure payments</h2>
            <p className="mt-1 text-sm text-[#616161]">
              Sign in with your merchant account to connect Razorpay, Cashfree, PhonePe, Paytm, PayPal, Direct UPI, and Cash on Delivery.
            </p>
            <Button asChild className={cn("mt-4", PRIMARY_BTN)}>
              <Link to="/auth">Sign in</Link>
            </Button>
          </section>
        ) : pageQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-44 w-full rounded-2xl bg-white" />
            <Skeleton className="h-36 w-full rounded-2xl bg-white" />
            <Skeleton className="h-32 w-full rounded-2xl bg-white" />
          </div>
        ) : pageQuery.isError ? (
          <ErrorState
            title="Could not load payment settings"
            description={
              pageQuery.error instanceof Error
                ? pageQuery.error.message
                : "Unable to load your payment settings."
            }
            onRetry={() => void pageQuery.refetch()}
          />
        ) : (
          <>
            {(pageQuery.data?.migrationMissing || pageQuery.data?.optionsMigrationMissing || pageQuery.data?.schemaErrorDetail) ? (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-2xl border border-[#D4D4D4] bg-white p-4 text-xs text-[#1A1A1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F1F2F4] text-[#4A4A4A]">
                    <AlertCircle className="size-4" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-[#1A1A1A]">
                      Payment configuration attention needed
                    </p>
                    <p className="text-xs leading-relaxed text-[#616161]">
                      {pageQuery.data?.schemaErrorDetail ||
                        "Some payment provider tables or options are unavailable on the connected database."}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void pageQuery.refetch()}
                  className="min-h-9 shrink-0 self-start border-[#D4D4D4] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
                >
                  Retry
                </Button>
              </div>
            ) : null}

            {/* SECTION A: Online payment providers */}
            <section aria-labelledby="section-providers" className={CARD}>
              <div className="space-y-1">
                <h2 id="section-providers" className="text-base font-semibold text-[#1A1A1A]">
                  A. Online payment providers
                </h2>
                <p className="text-xs leading-relaxed text-[#616161] sm:text-sm">
                  Money goes directly to your own gateway account and bank. STORVA never holds merchant sales money and adds no fee.
                </p>
              </div>

              {connectedOnlineProviders.length > 0 ? (
                <div className="mt-4 divide-y divide-[#EBEBEB] rounded-xl border border-[#E3E3E3]">
                  {connectedOnlineProviders.map((meta) => {
                    const view = providersMap![meta.id];
                    const canToggle = view.testStatus === "passed";
                    return (
                      <div
                        key={meta.id}
                        className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <ProviderLogo provider={meta.id} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#1A1A1A]">
                                {meta.name}
                              </span>
                              <ProviderStatusPill view={view} />
                              <span className="rounded-full bg-[#F1F2F4] px-2 py-0.5 text-[10px] font-medium uppercase text-[#4A4A4A]">
                                {view.mode}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#616161]">{meta.feeNote}</p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {view.enabledMethods.slice(0, 5).map((mid) => (
                                <PaymentMethodBadge key={mid} method={mid} />
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#F0F0F0] pt-2.5 sm:border-t-0 sm:pt-0">
                          <div className="flex items-center gap-2">
                            <Switch
                              aria-label={`Enable ${meta.name}`}
                              checked={view.isEnabled}
                              disabled={!canToggle || toggleEnabledMutation.isPending}
                              onCheckedChange={(checked) =>
                                toggleEnabledMutation.mutate({
                                  provider: meta.id,
                                  enabled: checked,
                                })
                              }
                            />
                            <span className="text-xs text-[#616161]">
                              {view.isEnabled ? "On" : canToggle ? "Off" : "Test required"}
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openProviderConfig(meta.id)}
                          >
                            Manage
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  onClick={() => {
                    setProviderSearch("");
                    setChooseProviderOpen(true);
                  }}
                  className={cn("h-9 rounded-lg px-4 text-xs font-medium sm:text-sm", PRIMARY_BTN)}
                >
                  Choose a provider
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMethodSearch("");
                    setAddMethodTab("method");
                    setAddMethodOpen(true);
                  }}
                  className="h-9 rounded-lg border-[#D4D4D4] bg-[#F1F2F4] px-3.5 text-xs font-medium text-[#1A1A1A] hover:bg-[#E7E8EB] sm:text-sm"
                >
                  <Plus className="size-3.5" /> Add payment method
                </Button>
              </div>
            </section>

            {/* SECTION B: Manual payment methods (no gateway fee) */}
            <section aria-labelledby="section-manual" className={CARD}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2 id="section-manual" className="text-base font-semibold text-[#1A1A1A]">
                    {tEditor(locale, "manualMethodsTitle")}
                  </h2>
                  <p className="text-xs leading-relaxed text-[#616161] sm:text-sm">
                    {tEditor(locale, "manualMethodsDesc")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddManualOpen(true)}
                  className="h-8 border-[#D4D4D4] bg-[#F1F2F4] text-xs font-medium text-[#1A1A1A] hover:bg-[#E7E8EB]"
                >
                  <Plus className="size-3.5" /> Add method
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {/* 1. Cash on Delivery toggle card */}
                <div className="rounded-xl border border-[#E3E3E3]">
                  <div className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedManual((prev) => (prev === "cod" ? null : "cod"))
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1A1A1A]">
                          Cash on Delivery
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                            codEnabled
                              ? "bg-[#D5F5E3] text-[#0B5D38]"
                              : "bg-[#FFEAC2] text-[#7A4B00]",
                          )}
                        >
                          {codEnabled ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#616161]">
                        Extra charge: {inr(Number(codFee) || 0)}
                        {codMin.trim() ? ` · Min ${inr(Number(codMin) || 0)}` : ""}
                        {codMax.trim() ? ` · Max ${inr(Number(codMax) || 0)}` : ""}
                        {codPincodesInput.trim() ? " · Pincode-restricted" : " · All serviceable pincodes"}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label="Enable Cash on Delivery"
                        checked={codEnabled}
                        onCheckedChange={(v) => {
                          setCodEnabled(v);
                          saveDirectAndManual({ codEnabled: v });
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Configure Cash on Delivery"
                        onClick={() =>
                          setExpandedManual((prev) => (prev === "cod" ? null : "cod"))
                        }
                      >
                        <ChevronRight
                          className={cn(
                            "size-4 text-[#616161] transition-transform",
                            expandedManual === "cod" && "rotate-90",
                          )}
                        />
                      </Button>
                    </div>
                  </div>

                  {expandedManual === "cod" ? (
                    <div className="space-y-4 border-t border-[#EBEBEB] p-4">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field id="cod-extra-fee" label="Extra charge (₹)">
                          <Input
                            id="cod-extra-fee"
                            type="number"
                            min="0"
                            inputMode="numeric"
                            value={codFee}
                            onChange={(e) => setCodFee(e.target.value)}
                          />
                        </Field>
                        <Field id="cod-min-order" label="Minimum order (₹)">
                          <Input
                            id="cod-min-order"
                            type="number"
                            min="0"
                            inputMode="numeric"
                            placeholder="No minimum"
                            value={codMin}
                            onChange={(e) => setCodMin(e.target.value)}
                          />
                        </Field>
                        <Field id="cod-max-limit" label="Maximum order (₹)">
                          <Input
                            id="cod-max-limit"
                            type="number"
                            min="0"
                            inputMode="numeric"
                            placeholder="No maximum"
                            value={codMax}
                            onChange={(e) => setCodMax(e.target.value)}
                          />
                        </Field>
                      </div>
                      <Field
                        id="cod-pincodes"
                        label="Serviceable pincodes (optional)"
                        hint="Comma-separated 6-digit PIN codes (e.g. 560001, 560038). Leave blank to allow COD anywhere you ship."
                      >
                        <Input
                          id="cod-pincodes"
                          placeholder="All serviceable pincodes"
                          value={codPincodesInput}
                          onChange={(e) => setCodPincodesInput(e.target.value)}
                        />
                      </Field>
                      <Button
                        type="button"
                        size="sm"
                        disabled={directAndManualMutation.isPending}
                        onClick={() => saveDirectAndManual()}
                        className={PRIMARY_BTN}
                      >
                        {directAndManualMutation.isPending ? "Saving…" : "Save Cash on Delivery"}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {/* 2. Direct UPI toggle card */}
                {SHOW_DIRECT_UPI_SETTINGS ? (
                <div className="rounded-xl border border-[#E3E3E3]">
                  <div className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedManual((prev) => (prev === "upi" ? null : "upi"))
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <PaymentMethodBadge method="upi" className="h-8 w-11 shrink-0 text-xs" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#1A1A1A]">
                            Direct UPI
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                              upiEnabled && upiId.trim()
                                ? "bg-[#D5F5E3] text-[#0B5D38]"
                                : "bg-[#FFEAC2] text-[#7A4B00]",
                            )}
                          >
                            {upiEnabled && upiId.trim() ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#616161]">
                          {upiId.trim()
                            ? `${upiId.trim()} · Orders wait for bank verification (UTR required, reuse blocked)`
                            : "Add your UPI ID & QR. Orders stay Payment pending verification until confirmed."}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label="Enable Direct UPI"
                        checked={upiEnabled}
                        onCheckedChange={(v) => {
                          setUpiEnabled(v);
                          saveDirectUpi(v);
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Configure Direct UPI"
                        onClick={() =>
                          setExpandedManual((prev) => (prev === "upi" ? null : "upi"))
                        }
                      >
                        <ChevronRight
                          className={cn(
                            "size-4 text-[#616161] transition-transform",
                            expandedManual === "upi" && "rotate-90",
                          )}
                        />
                      </Button>
                    </div>
                  </div>

                  {expandedManual === "upi" ? (
                    <div className="space-y-4 border-t border-[#EBEBEB] p-4">
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
                        <p className="font-semibold">
                          Recommended: Use a Merchant UPI ID (Google Pay for Business, PhonePe Business, or Paytm for Business)
                        </p>
                        <p className="mt-1 text-[11px] text-amber-900">
                          Personal UPI IDs are often declined by UPI apps when launched from checkout buttons. Customers enter their UTR after paying — orders stay <strong>Payment pending verification</strong> until you confirm bank receipt. Reused UTRs are blocked.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                        <div className="space-y-3">
                          <Field id="direct-upi-id" label={tEditor(locale, "directUpiIdLabel")}>
                            <Input
                              id="direct-upi-id"
                              className="min-h-11"
                              placeholder="yourstore@okaxis"
                              value={upiId}
                              onChange={(e) => {
                                setUpiId(e.target.value);
                                if (upiInlineError) setUpiInlineError("");
                              }}
                            />
                            {upiInlineError ? (
                              <p className="mt-1 text-xs text-danger">{upiInlineError}</p>
                            ) : null}
                          </Field>
                          <Field id="direct-upi-name" label={tEditor(locale, "directUpiPayeeLabel")}>
                            <Input
                              id="direct-upi-name"
                              className="min-h-11"
                              placeholder="Account holder or business name"
                              value={upiName}
                              onChange={(e) => setUpiName(e.target.value)}
                            />
                          </Field>
                          <Field id="direct-upi-note" label={tEditor(locale, "directUpiNoteLabel")}>
                            <Input
                              id="direct-upi-note"
                              className="min-h-11"
                              placeholder="Pay via any UPI app and enter your 12-digit UTR number"
                              value={upiNote}
                              onChange={(e) => setUpiNote(e.target.value)}
                            />
                          </Field>
                        </div>
                        {upiQrPreview ? (
                          <div className="flex flex-col items-center justify-center rounded-xl border border-[#E3E3E3] bg-white p-3">
                            <img
                              src={upiQrPreview}
                              alt="Merchant Direct UPI QR"
                              className="size-28 rounded"
                            />
                            <span className="mt-1.5 text-[10px] text-[#616161]">Store UPI QR</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={directUpiMutation.isPending}
                          onClick={() => saveDirectUpi()}
                          className={cn("min-h-11", PRIMARY_BTN)}
                        >
                          {directUpiMutation.isPending ? "Saving…" : tEditor(locale, "directUpiSaveBtn")}
                        </Button>
                        {upiId.trim() && UPI_VPA_RE.test(upiId.trim()) ? (
                          <span className="text-xs font-medium text-[#0B5D38]">
                            Google Pay, PhonePe &amp; Paytm QR ready
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                ) : null}

                {/* 3. Bank transfer toggle card */}
                <div className="rounded-xl border border-[#E3E3E3]">
                  <div className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedManual((prev) =>
                          prev === "bank_transfer" ? null : "bank_transfer",
                        )
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1A1A1A]">
                          {tEditor(locale, "bankTransferTitle")}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                            bankEnabled
                              ? "bg-[#D5F5E3] text-[#0B5D38]"
                              : "bg-[#ECECED] text-[#4A4A4A]",
                          )}
                        >
                          {bankEnabled ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#616161]">
                        {(pageQuery.data?.bankTransfer.accounts.length ?? 0) > 0
                          ? (() => {
                              const def =
                                pageQuery.data?.bankTransfer.accounts.find((a) => a.isDefault) ??
                                pageQuery.data?.bankTransfer.accounts[0];
                              return def
                                ? `${def.bankName} · ${def.maskedAccountNumber} · ${def.ifscCode}`
                                : "Configure bank account details for customer transfers.";
                            })()
                          : bankInstructions.trim()
                            ? bankInstructions.trim()
                            : "Add structured bank account details; orders stay Payment pending verification until confirmed."}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label="Enable Bank transfer"
                        checked={bankEnabled}
                        onCheckedChange={(v) => {
                          setBankEnabled(v);
                          saveDirectAndManual({ bankEnabled: v });
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Configure Bank transfer"
                        onClick={() =>
                          setExpandedManual((prev) =>
                            prev === "bank_transfer" ? null : "bank_transfer",
                          )
                        }
                      >
                        <ChevronRight
                          className={cn(
                            "size-4 text-[#616161] transition-transform",
                            expandedManual === "bank_transfer" && "rotate-90",
                          )}
                        />
                      </Button>
                    </div>
                  </div>

                  {expandedManual === "bank_transfer" ? (
                    <div className="border-t border-[#EBEBEB] p-4">
                      <BankTransferManager
                        locale={locale}
                        accounts={pageQuery.data?.bankTransfer.accounts ?? []}
                        fallbackInstructions={bankInstructions}
                        onFallbackInstructionsChange={setBankInstructions}
                        onSaveFallbackStatus={() => saveDirectAndManual()}
                        fallbackSaving={directAndManualMutation.isPending}
                        onSaveAccount={(acc) => handleSaveBankTransferAccount(acc)}
                        onSetDefault={(id) => handleSetDefaultBankAccount(id)}
                        onDeleteAccount={(id) => handleDeleteBankAccount(id)}
                        primaryBtnClass={PRIMARY_BTN}
                      />
                    </div>
                  ) : null}
                </div>

                {/* 4. Custom manual method toggle card */}
                <div className="rounded-xl border border-[#E3E3E3]">
                  <div className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedManual((prev) => (prev === "custom" ? null : "custom"))
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1A1A1A]">
                          {customName.trim() || "Custom manual method"}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                            customEnabled && customName.trim()
                              ? "bg-[#D5F5E3] text-[#0B5D38]"
                              : "bg-[#ECECED] text-[#4A4A4A]",
                          )}
                        >
                          {customEnabled && customName.trim() ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#616161]">
                        {customInstructions.trim()
                          ? customInstructions.trim()
                          : "Define a custom payment method name and instructions for customers."}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label="Enable Custom method"
                        checked={customEnabled}
                        onCheckedChange={(v) => {
                          setCustomEnabled(v);
                          if (!v || customName.trim()) {
                            saveDirectAndManual({ customEnabled: v });
                          } else {
                            setExpandedManual("custom");
                          }
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Configure Custom method"
                        onClick={() =>
                          setExpandedManual((prev) => (prev === "custom" ? null : "custom"))
                        }
                      >
                        <ChevronRight
                          className={cn(
                            "size-4 text-[#616161] transition-transform",
                            expandedManual === "custom" && "rotate-90",
                          )}
                        />
                      </Button>
                    </div>
                  </div>

                  {expandedManual === "custom" ? (
                    <div className="space-y-4 border-t border-[#EBEBEB] p-4">
                      <Field id="custom-method-name" label={tEditor(locale, "customMethodNameLabel")}>
                        <Input
                          id="custom-method-name"
                          className="min-h-11"
                          placeholder="e.g. Pay at store counter"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                        />
                      </Field>
                      <Field id="custom-method-instructions" label={tEditor(locale, "customMethodInstructionsLabel")}>
                        <Textarea
                          id="custom-method-instructions"
                          rows={3}
                          placeholder="Explain how and when the customer pays using this method."
                          value={customInstructions}
                          onChange={(e) => setCustomInstructions(e.target.value)}
                        />
                      </Field>
                      <Field id="custom-method-qr" label={tEditor(locale, "customMethodQrLabel")}>
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              id="custom-method-qr"
                              className="min-h-11 flex-1"
                              placeholder="https://... or upload PNG/JPG below"
                              value={customQrUrl.startsWith("data:") ? "(Uploaded QR image ready)" : customQrUrl}
                              readOnly={customQrUrl.startsWith("data:")}
                              onChange={(e) => setCustomQrUrl(e.target.value)}
                            />
                            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-[#D4D4D4] bg-white px-3 text-xs font-medium hover:bg-[#F3F3F4]">
                              Upload QR
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                className="sr-only"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  if (file.size > 300_000) {
                                    toast.error("Please choose a QR image under 300 KB.");
                                    return;
                                  }
                                  const reader = new FileReader();
                                  reader.onload = () => {
                                    if (typeof reader.result === "string") {
                                      setCustomQrUrl(reader.result);
                                    }
                                  };
                                  reader.readAsDataURL(file);
                                }}
                              />
                            </label>
                            {customQrUrl ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setCustomQrUrl("")}
                                className="min-h-11 text-xs text-danger"
                              >
                                Remove
                              </Button>
                            ) : null}
                          </div>
                          {customQrUrl && isValidSafeQrUrl(customQrUrl) ? (
                            <img
                              src={customQrUrl}
                              alt="Custom payment method QR preview"
                              className="h-28 w-28 rounded-xl border border-[#E3E3E3] bg-white p-1.5 object-contain"
                            />
                          ) : null}
                        </div>
                      </Field>
                      <Button
                        type="button"
                        size="sm"
                        disabled={directAndManualMutation.isPending}
                        onClick={() => saveDirectAndManual()}
                        className={cn("min-h-11", PRIMARY_BTN)}
                      >
                        {directAndManualMutation.isPending ? "Saving…" : tEditor(locale, "customMethodSaveBtn")}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </section>

            {/* SECTION C: Payment options */}
            <section aria-labelledby="section-options" className={CARD}>
              <div className="space-y-1">
                <h2 id="section-options" className="text-base font-semibold text-[#1A1A1A]">
                  {tEditor(locale, "paymentOptionsTitle")}
                </h2>
                <p className="text-xs leading-relaxed text-[#616161] sm:text-sm">
                  {tEditor(locale, "paymentOptionsDesc")}
                </p>
              </div>

              <div className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field id="opt-capture" label={tEditor(locale, "captureMethodLabel")}>
                    <Select
                      value={captureMethod}
                      onValueChange={(v) => setCaptureMethod(v as "automatic" | "manual")}
                    >
                      <SelectTrigger id="opt-capture" className="min-h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="automatic">Automatic at checkout</SelectItem>
                        <SelectItem value="manual">Manual capture</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field id="opt-currency" label={tEditor(locale, "currencyLabel")}>
                    <Select
                      value={currency}
                      onValueChange={(v) =>
                        setCurrency(
                          v as "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "AUD" | "CAD",
                        )
                      }
                    >
                      <SelectTrigger id="opt-currency" className="min-h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INR">INR (₹)</SelectItem>
                        <SelectItem value="USD">USD ($)</SelectItem>
                        <SelectItem value="EUR">EUR (€)</SelectItem>
                        <SelectItem value="GBP">GBP (£)</SelectItem>
                        <SelectItem value="AED">AED</SelectItem>
                        <SelectItem value="SGD">SGD</SelectItem>
                        <SelectItem value="AUD">AUD</SelectItem>
                        <SelectItem value="CAD">CAD</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field id="opt-timeout" label={tEditor(locale, "paymentTimeoutLabel")}>
                    <Select value={timeoutMinutes} onValueChange={setTimeoutMinutes}>
                      <SelectTrigger id="opt-timeout" className="min-h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="15">15 minutes</SelectItem>
                        <SelectItem value="30">30 minutes</SelectItem>
                        <SelectItem value="60">60 minutes</SelectItem>
                        <SelectItem value="120">2 hours</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field
                  id="opt-refund-policy"
                  label={tEditor(locale, "refundPolicyLabel")}
                  hint="Displayed to customers at checkout and on their order tracking page."
                >
                  <Textarea
                    id="opt-refund-policy"
                    rows={3}
                    placeholder="e.g. Unused items can be returned within 7 days. Prepaid refunds are issued to the original payment method within 5–7 business days."
                    value={refundPolicy}
                    onChange={(e) => setRefundPolicy(e.target.value)}
                  />
                </Field>

                <Button
                  type="button"
                  size="sm"
                  disabled={paymentOptionsMutation.isPending}
                  onClick={() =>
                    paymentOptionsMutation.mutate({
                      captureMethod,
                      currency,
                      timeoutMinutes: Number(timeoutMinutes) || 30,
                      refundPolicy,
                    })
                  }
                  className={cn("min-h-11", PRIMARY_BTN)}
                >
                  {paymentOptionsMutation.isPending ? "Saving…" : tEditor(locale, "savePaymentOptionsBtn")}
                </Button>
              </div>
            </section>

            {/* D. Payment activity log & reconciliation */}
            <PaymentActivitySection />
          </>
        )}
      </div>

      {/* Add Manual Payment Method quick picker */}
      <Dialog open={addManualOpen} onOpenChange={setAddManualOpen}>
        <DialogContent className="bg-[#F6F6F7] p-4 sm:max-w-md sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-[#1A1A1A]">
              Add manual payment method
            </DialogTitle>
            <DialogDescription className="text-xs text-[#616161]">
              Manual methods have ₹0 gateway fee. Direct UPI and Bank transfer stay pending verification until you confirm receipt in your bank.
            </DialogDescription>
          </DialogHeader>
          <div className="divide-y divide-[#EBEBEB] overflow-hidden rounded-2xl border border-[#E3E3E3] bg-white">
            {[
              {
                key: "cod" as const,
                title: "Cash on Delivery",
                desc: "Charge an optional fee, set min/max order totals and serviceable pincodes.",
              },
              {
                key: "upi" as const,
                title: "Direct UPI",
                desc: "Show your UPI ID & QR. Requires UTR number and bank verification.",
              },
              {
                key: "bank_transfer" as const,
                title: "Bank transfer",
                desc: "Share NEFT/IMPS account details with manual bank verification.",
              },
              {
                key: "custom" as const,
                title: "Custom payment method",
                desc: "Create any custom offline or counter payment option with instructions.",
              },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setAddManualOpen(false);
                  setExpandedManual(item.key);
                }}
                className="flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-[#FAFAFA]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1A1A1A]">{item.title}</p>
                  <p className="mt-0.5 text-xs text-[#616161]">{item.desc}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-[#616161]" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Choose a Provider Modal (Screenshot 3 style) */}
      <Dialog open={chooseProviderOpen} onOpenChange={setChooseProviderOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-[#F6F6F7] p-4 sm:max-w-xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-[#1A1A1A]">
              Choose a payment provider
            </DialogTitle>
            <DialogDescription className="text-xs text-[#616161]">
              Connect your own gateway account. Payments settle directly to your bank with ₹0 STORVA fee.
            </DialogDescription>
          </DialogHeader>

          <div className="flex h-10 items-center gap-2 rounded-xl border border-[#D4D4D4] bg-white px-3 focus-within:border-[#1A1A1A]">
            <Search className="size-4 shrink-0 text-[#616161]" />
            <input
              aria-label="Filter payment providers"
              placeholder="Filter payment providers"
              value={providerSearch}
              onChange={(e) => setProviderSearch(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#1A1A1A] outline-none placeholder:text-[#737373]"
            />
          </div>

          <div className="divide-y divide-[#EBEBEB] overflow-hidden rounded-2xl border border-[#E3E3E3] bg-white">
            {filteredProviders.map((p) => {
              const view = providersMap?.[p.id] ?? {
                provider: p.id,
                mode: "test",
                connected: false,
                isEnabled: false,
                testStatus: "untested",
                lastTestedAt: null,
                lastTestMessage: "",
                enabledMethods: [...p.defaultMethods],
                credentialsHint: {},
              };
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openProviderConfig(p.id)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left transition-colors hover:bg-[#FAFAFA]"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <ProviderLogo provider={p.id} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1A1A1A]">{p.name}</span>
                        {p.badge ? (
                          <span className="rounded-full bg-[#E8F5E9] px-2 py-0.5 text-[10px] font-medium text-[#1B5E20]">
                            {p.badge}
                          </span>
                        ) : null}
                        <ProviderStatusPill view={view} />
                      </div>
                      <p className="mt-0.5 text-xs text-[#616161]">{p.description}</p>
                      <p className="mt-1 text-[11px] font-medium text-[#4A4A4A]">{p.feeNote}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {p.supportedMethods.slice(0, 6).map((mid) => (
                          <PaymentMethodBadge key={mid} method={mid} />
                        ))}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="mt-2 size-4 shrink-0 text-[#616161]" />
                </button>
              );
            })}
            {filteredProviders.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#616161]">
                No payment providers match &ldquo;{providerSearch}&rdquo;.
              </p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* + Add Payment Method Modal (Screenshot 1 style) */}
      <Dialog open={addMethodOpen} onOpenChange={setAddMethodOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-[#F6F6F7] p-4 sm:max-w-lg sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-[#1A1A1A]">
              Add payment method
            </DialogTitle>
            <DialogDescription className="text-xs text-[#616161]">
              Only verified payment methods supported by STORVA and your gateways are listed.
            </DialogDescription>
          </DialogHeader>

          <Tabs
            value={addMethodTab}
            onValueChange={(v) => setAddMethodTab(v as "method" | "provider")}
            className="space-y-3"
          >
            <TabsList className="grid w-full grid-cols-2 rounded-xl bg-[#E8E8EA] p-1">
              <TabsTrigger value="method" className="rounded-lg text-xs">
                Search by payment method
              </TabsTrigger>
              <TabsTrigger value="provider" className="rounded-lg text-xs">
                Search by provider
              </TabsTrigger>
            </TabsList>

            <div className="flex h-10 items-center gap-2 rounded-xl border border-[#D4D4D4] bg-white px-3 focus-within:border-[#1A1A1A]">
              <Search className="size-4 shrink-0 text-[#616161]" />
              <input
                aria-label="Search payment methods"
                placeholder={
                  addMethodTab === "method"
                    ? "Search UPI, Visa, Mastercard, RuPay, Paytm…"
                    : "Search Razorpay, Cashfree, PhonePe, Paytm, PayPal…"
                }
                value={methodSearch}
                onChange={(e) => setMethodSearch(e.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#1A1A1A] outline-none placeholder:text-[#737373]"
              />
            </div>

            <TabsContent value="method" className="mt-0">
              <div className="divide-y divide-[#EBEBEB] overflow-hidden rounded-2xl border border-[#E3E3E3] bg-white">
                {filteredMethods.map((m) => {
                  const supportingProviders = PAYMENT_PROVIDER_LIST.filter((p) =>
                    p.supportedMethods.includes(m.id),
                  );
                  const connectedSupporting = supportingProviders.filter(
                    (p) => providersMap?.[p.id]?.connected,
                  );
                  const activeDirectUpi = Boolean(
                    m.supportsDirectUpi && upiEnabled && upiId.trim(),
                  );
                  const isWorkingNow =
                    activeDirectUpi ||
                    connectedSupporting.some(
                      (p) =>
                        providersMap?.[p.id]?.isEnabled &&
                        providersMap?.[p.id]?.enabledMethods.includes(m.id),
                    );

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <PaymentMethodBadge method={m.id} className="h-8 min-w-12 text-[11px]" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#1A1A1A]">{m.label}</span>
                            <span className="text-xs text-[#616161]">{m.category}</span>
                            {isWorkingNow ? (
                              <span className="rounded-full bg-[#D5F5E3] px-2 py-0.5 text-[10px] font-medium text-[#0B5D38]">
                                Active
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-[#616161]">
                            {activeDirectUpi
                              ? "Supported via Direct UPI"
                              : connectedSupporting.length > 0
                                ? `Connected via ${connectedSupporting.map((p) => p.name).join(", ")}`
                                : `Supported by ${supportingProviders.map((p) => p.name).slice(0, 3).join(", ")}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {connectedSupporting.length > 0 ? (
                          connectedSupporting.map((p) => {
                            const view = providersMap![p.id];
                            const hasMethod = view.enabledMethods.includes(m.id);
                            return (
                              <div key={p.id} className="flex items-center gap-2">
                                <span className="text-[11px] text-[#616161]">{p.name}</span>
                                <Switch
                                  aria-label={`Accept ${m.label} via ${p.name}`}
                                  checked={hasMethod}
                                  disabled={updateMethodsMutation.isPending}
                                  onCheckedChange={(checked) => {
                                    const next = checked
                                      ? [...new Set([...view.enabledMethods, m.id])]
                                      : view.enabledMethods.filter((x) => x !== m.id);
                                    updateMethodsMutation.mutate({
                                      provider: p.id,
                                      methods: next,
                                    });
                                  }}
                                />
                              </div>
                            );
                          })
                        ) : m.supportsDirectUpi ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAddMethodOpen(false);
                              setExpandedManual("upi");
                            }}
                          >
                            {activeDirectUpi ? "Configured" : "Set up Direct UPI"}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openProviderConfig(supportingProviders[0]!.id)}
                            className={cn("h-8 text-xs", PRIMARY_BTN)}
                          >
                            Connect {supportingProviders[0]!.name}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredMethods.length === 0 ? (
                  <p className="p-6 text-center text-xs text-[#616161]">
                    No supported payment methods match &ldquo;{methodSearch}&rdquo;.
                  </p>
                ) : null}
              </div>
            </TabsContent>

            <TabsContent value="provider" className="mt-0">
              <div className="divide-y divide-[#EBEBEB] overflow-hidden rounded-2xl border border-[#E3E3E3] bg-white">
                {filteredMethodProviders.map((p) => {
                  const view = providersMap?.[p.id] ?? {
                    provider: p.id,
                    mode: "test",
                    connected: false,
                    isEnabled: false,
                    testStatus: "untested",
                    lastTestedAt: null,
                    lastTestMessage: "",
                    enabledMethods: [...p.defaultMethods],
                    credentialsHint: {},
                  };
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openProviderConfig(p.id)}
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-[#FAFAFA]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <ProviderLogo provider={p.id} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#1A1A1A]">{p.name}</span>
                            <ProviderStatusPill view={view} />
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#616161]">
                            {p.methodsSummary}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-[#616161]" />
                    </button>
                  );
                })}
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Provider Configuration Drawer */}
      <Sheet open={configProvider !== null} onOpenChange={(o) => !o && setConfigProvider(null)}>
        <SheetContent className="w-full overflow-y-auto bg-[#F6F6F7] p-4 sm:max-w-lg sm:p-6">
          {activeConfigMeta && activeConfigView ? (
            <div className="space-y-4">
              <SheetHeader className="pr-6 text-left">
                <div className="flex items-center gap-3">
                  <ProviderLogo provider={activeConfigMeta.id} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="text-base font-semibold text-[#1A1A1A]">
                        {activeConfigMeta.name}
                      </SheetTitle>
                      <ProviderStatusPill view={activeConfigView} />
                    </div>
                    <SheetDescription className="mt-0.5 text-xs text-[#616161]">
                      {activeConfigMeta.feeNote}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              {/* Environment (Test / Live) */}
              <div className={CARD}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1A1A1A]">Environment mode</p>
                    <p className="text-xs text-[#616161]">
                      Test credentials simulate payments without moving real money.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Gateway mode"
                    className="inline-flex rounded-lg bg-[#F1F2F4] p-0.5"
                  >
                    {(["test", "live"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={configMode === m}
                        onClick={() => {
                          setConfigMode(m);
                          setConfigDirty(true);
                          if (activeConfigMeta.id === "paytm") {
                            setConfigCreds((prev) => ({
                              ...prev,
                              website:
                                m === "test"
                                  ? prev["website"] === "DEFAULT" || !prev["website"]
                                    ? "WEBSTAGING"
                                    : prev["website"]
                                  : prev["website"] === "WEBSTAGING" || !prev["website"]
                                    ? "DEFAULT"
                                    : prev["website"],
                            }));
                          }
                        }}
                        className={cn(
                          "rounded-md px-3 py-1.5 text-xs font-medium capitalize",
                          configMode === m
                            ? "bg-white text-[#1A1A1A] shadow-xs"
                            : "text-[#616161]",
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Exact Credentials Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveConfigMutation.mutate({
                    provider: activeConfigMeta.id,
                    mode: configMode,
                    credentials: configCreds,
                  });
                }}
                className={cn(CARD, "space-y-4")}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#1A1A1A]">API credentials</h3>
                  <a
                    href={activeConfigMeta.dashboardUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1A1A1A] underline"
                  >
                    Open {activeConfigMeta.name} <ExternalLink className="size-3" />
                  </a>
                </div>

                {activeConfigMeta.fields.map((field) => {
                  const hintVal = activeConfigView.credentialsHint[field.key];
                  const hasSavedSecret =
                    field.secret &&
                    Boolean(
                      activeConfigView.credentialsHint[
                        `has${field.key.charAt(0).toUpperCase()}${field.key.slice(1)}`
                      ],
                    );
                  const savedHintText =
                    typeof hintVal === "string" && hintVal
                      ? `Saved: ${hintVal}`
                      : hasSavedSecret
                        ? "Saved securely on server (leave blank to keep existing)"
                        : undefined;
                  const fieldHint = savedHintText ?? field.helpText;
                  return (
                    <Field
                      key={field.key}
                      id={`gw-${activeConfigMeta.id}-${field.key}`}
                      label={`${field.label}${field.optional ? " (Optional)" : ""}`}
                      {...(fieldHint ? { hint: fieldHint } : {})}
                    >
                      <Input
                        id={`gw-${activeConfigMeta.id}-${field.key}`}
                        type={field.secret ? "password" : "text"}
                        autoComplete="off"
                        placeholder={
                          hasSavedSecret ? "•••••••• (leave blank to keep saved)" : field.placeholder
                        }
                        value={configCreds[field.key] ?? ""}
                        onChange={(e) => {
                          setConfigCreds((prev) => ({ ...prev, [field.key]: e.target.value }));
                          setConfigDirty(true);
                        }}
                      />
                    </Field>
                  );
                })}

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    disabled={testConnMutation.isPending}
                    onClick={() =>
                      testConnMutation.mutate({
                        provider: activeConfigMeta.id,
                        mode: configMode,
                        credentials: configCreds,
                      })
                    }
                    className={PRIMARY_BTN}
                  >
                    {testConnMutation.isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Testing…
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-4" /> Test connection
                      </>
                    )}
                  </Button>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={saveConfigMutation.isPending}
                  >
                    {saveConfigMutation.isPending ? "Saving…" : "Save credentials"}
                  </Button>
                </div>

                {activeConfigView.testStatus !== "untested" && activeConfigView.lastTestMessage ? (
                  <div
                    role="status"
                    className={cn(
                      "flex items-start gap-2 rounded-xl border p-3 text-xs",
                      activeConfigView.testStatus === "passed" && !configDirty
                        ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
                    )}
                  >
                    {activeConfigView.testStatus === "passed" && !configDirty ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <div>
                      <p className="font-medium">
                        {configDirty
                          ? "Credentials changed — click Test connection to re-verify."
                          : activeConfigView.lastTestMessage}
                      </p>
                      {activeConfigView.lastTestedAt && !configDirty ? (
                        <p className="mt-0.5 text-[11px] opacity-80">
                          Tested{" "}
                          {new Date(activeConfigView.lastTestedAt).toLocaleString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </form>

              {/* Enable / Disable Switch (Strict gate: Test must pass) */}
              <div className={CARD}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#1A1A1A]">
                      Enable {activeConfigMeta.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#616161]">
                      {canEnableInSheet
                        ? "Connection test passed. Toggle to accept payments through this gateway."
                        : "A gateway can be enabled only after the connection test passes."}
                    </p>
                  </div>
                  <Switch
                    aria-label={`Enable ${activeConfigMeta.name} gateway`}
                    checked={activeConfigView.isEnabled}
                    disabled={!canEnableInSheet || toggleEnabledMutation.isPending}
                    onCheckedChange={(checked) =>
                      toggleEnabledMutation.mutate({
                        provider: activeConfigMeta.id,
                        enabled: checked,
                      })
                    }
                  />
                </div>
              </div>

              {/* Supported methods */}
              {activeConfigView.connected ? (
                <div className={cn(CARD, "space-y-3")}>
                  <h3 className="text-sm font-semibold text-[#1A1A1A]">Accepted payment methods</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeConfigMeta.supportedMethods.map((mid) => {
                      const methodMeta = PAYMENT_METHOD_CATALOG.find((m) => m.id === mid);
                      if (!methodMeta) return null;
                      const isChecked = activeConfigView.enabledMethods.includes(mid);
                      return (
                        <label
                          key={mid}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E3E3E3] px-3 py-2"
                        >
                          <span className="flex items-center gap-2 text-xs font-medium">
                            <PaymentMethodBadge method={mid} />
                            {methodMeta.label}
                          </span>
                          <Switch
                            checked={isChecked}
                            disabled={updateMethodsMutation.isPending}
                            onCheckedChange={(checked) => {
                              const next = checked
                                ? [...new Set([...activeConfigView.enabledMethods, mid])]
                                : activeConfigView.enabledMethods.filter((x) => x !== mid);
                              updateMethodsMutation.mutate({
                                provider: activeConfigMeta.id,
                                methods: next,
                              });
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Copyable Webhook URL & Setup Steps */}
              <div className={cn(CARD, "space-y-3")}>
                <h3 className="text-sm font-semibold text-[#1A1A1A]">Webhook &amp; setup steps</h3>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#4A4A4A]">Webhook URL</p>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      aria-label="Webhook URL"
                      value={webhookUrl}
                      className="bg-[#F6F6F7] font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(webhookUrl);
                          toast.success("Webhook URL copied");
                        } catch {
                          toast.info(webhookUrl);
                        }
                      }}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                  </div>
                </div>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[#616161]">
                  {activeConfigMeta.setupSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
                <a
                  href={activeConfigMeta.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A1A1A] underline"
                >
                  Official {activeConfigMeta.name} API documentation{" "}
                  <ExternalLink className="size-3" />
                </a>
              </div>

              {activeConfigView.connected ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDisconnectTarget(activeConfigMeta.id)}
                  className="w-full border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  Disconnect {activeConfigMeta.name}
                </Button>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDestructiveDialog
        open={disconnectTarget !== null}
        onOpenChange={(o) => !o && setDisconnectTarget(null)}
        title={`Disconnect ${disconnectTarget ? PAYMENT_PROVIDER_MAP[disconnectTarget].name : "provider"}?`}
        description="Removes saved API credentials and stops accepting checkout payments through this provider."
        confirmLabel={disconnectMutation.isPending ? "Disconnecting…" : "Disconnect"}
        onConfirm={() => {
          if (disconnectTarget) disconnectMutation.mutate(disconnectTarget);
        }}
      />

      <ReauthDialog
        open={pendingReauth !== null}
        actionDescription={pendingReauth?.description ?? "update sensitive payment settings"}
        onClose={() => setPendingReauth(null)}
        onVerified={(token) => {
          setReauthToken(token);
          const next = pendingReauth;
          setPendingReauth(null);
          next?.retry(token);
        }}
      />
    </div>
  );
}

function PaymentActivitySection() {
  const queryClient = useQueryClient();
  const logsQuery = useQuery({
    queryKey: ["payment-logs"],
    queryFn: () => getMerchantPaymentLogs(),
  });

  const reconcileMutation = useMutation({
    mutationFn: () => reconcileMerchantPaymentsNow(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["payment-logs"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success(
        res.updated > 0
          ? `Checked ${res.checked} payments · updated ${res.updated}`
          : `Checked ${res.checked} payments · everything is up to date`,
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not reconcile payments.");
    },
  });

  const logs = logsQuery.data ?? [];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#1A1A1A]">
            Payment activity log
          </h2>
          <p className="mt-0.5 text-xs text-[#616161]">
            Append-only server audit log of verified payments, webhooks, and refunds (secrets are never stored).
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={reconcileMutation.isPending}
          onClick={() => reconcileMutation.mutate()}
          className="border-[#D4D4D4] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]"
        >
          {reconcileMutation.isPending ? "Checking…" : "Reconcile pending"}
        </Button>
      </div>

      <div className={CARD}>
        {logsQuery.isLoading ? (
          <Skeleton className="h-16 w-full rounded-xl" />
        ) : logs.length === 0 ? (
          <p className="text-xs text-[#616161]">
            No payment verification or refund events logged yet.
          </p>
        ) : (
          <ul className="divide-y divide-[#EBEBEB]">
            {logs.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-medium uppercase",
                        entry.status === "success"
                          ? "bg-[#D5F5E3] text-[#0B5D38]"
                          : entry.status === "failed"
                            ? "bg-[#FEE2E2] text-[#B91C1C]"
                            : entry.status === "warning"
                              ? "bg-[#FEF3C7] text-[#92400E]"
                              : "bg-[#EFEFEF] text-[#4A4A4A]",
                      )}
                    >
                      {entry.status}
                    </span>
                    <span className="text-xs font-medium text-[#1A1A1A]">
                      {entry.provider.toUpperCase()} · {entry.eventType}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#616161]">{entry.message}</p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  {entry.amount !== null ? (
                    <p className="text-xs font-medium text-[#1A1A1A]">
                      {entry.currency && entry.currency !== "INR"
                        ? `${entry.currency} ${entry.amount.toFixed(2)}`
                        : inr(entry.amount)}
                    </p>
                  ) : null}
                  <p className="text-[11px] text-[#737373]">
                    {entry.createdAt
                      ? new Date(entry.createdAt).toLocaleString("en-IN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })
                      : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
