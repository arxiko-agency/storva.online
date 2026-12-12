import { Link } from "@tanstack/react-router";
import { Check, Gift, Loader2, Lock, LockKeyhole, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Field, StatusBadge } from "@/components/dash";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Textarea } from "@/components/ui/textarea";
import { type Product } from "@/lib/commerce";
import { inr } from "@/lib/format";

type GiftPreview = {
  code: string;
  offerLabel: string;
  plan: string;
  interval: string;
  finalAmount: number | null;
};

const DEMO_GIFT_CODES: Record<string, Omit<GiftPreview, "code">> = {
  STORVA30: {
    offerLabel: "100% off · 1 month free",
    plan: "Growth",
    interval: "Monthly",
    finalAmount: null,
  },
  GROWTHFREE: {
    offerLabel: "Free activation",
    plan: "Growth",
    interval: "Monthly",
    finalAmount: null,
  },
  DIWALI50: {
    offerLabel: "50% off festive offer",
    plan: "Pro",
    interval: "Yearly",
    finalAmount: 4495,
  },
};

export function GiftCodeDialog({
  open,
  onOpenChange,
  onRedeemed,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onRedeemed?: (preview: GiftPreview) => void;
}) {
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<GiftPreview | null>(null);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [redeeming, setRedeeming] = useState(false);

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setPreview(null);
      setError("Enter a gift code to verify.");
      return;
    }
    setVerifying(true);
    setError("");
    const match = DEMO_GIFT_CODES[clean];
    setVerifying(false);
    if (!match) {
      setPreview(null);
      setError("Gift code not found or expired. Try STORVA30 or DIWALI50.");
      return;
    }
    setPreview({ code: clean, ...match });
  };

  const handleRedeem = () => {
    if (!preview) return;
    setRedeeming(true);
    onRedeemed?.(preview);
    toast.success(`Gift code ${preview.code} redeemed for ${preview.plan} (demo)`);
    setRedeeming(false);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setError("");
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gift className="size-4 text-forest" /> Redeem Gift Code
          </DialogTitle>
          <DialogDescription>
            Verify your gift code to preview plan benefits before redeeming (demo: STORVA30, DIWALI50).
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleVerify}>
          <div className="flex gap-2">
            <Input
              id="gift-code"
              aria-label="Gift code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setError("");
                setPreview(null);
              }}
              placeholder="Enter gift code (e.g. STORVA30)"
              className="font-mono"
            />
            <Button type="submit" variant="outline" disabled={verifying}>
              {verifying ? <Loader2 className="size-4 animate-spin" /> : "Verify"}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </form>

        {preview ? (
          <div className="space-y-3 rounded-xl border border-forest/20 bg-forest-soft p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-forest">{preview.code}</span>
              <StatusBadge tone="good">{preview.offerLabel}</StatusBadge>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Plan</dt>
                <dd className="font-medium">{preview.plan}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Interval</dt>
                <dd className="font-medium">{preview.interval}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Final amount</dt>
                <dd className="font-medium text-forest">
                  {preview.finalAmount === null ? "Free activation" : inr(preview.finalAmount)}
                </dd>
              </div>
            </dl>
            <Button
              type="button"
              disabled={redeeming}
              onClick={handleRedeem}
              className="w-full bg-forest text-primary-foreground"
            >
              {redeeming ? <Loader2 className="size-4 animate-spin" /> : "Redeem"}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDestructiveDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  showReason = false,
  reasonLabel = "Reason",
  reasonPlaceholder = "Add a short reason (optional)…",
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  showReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  loading?: boolean;
  onConfirm: (reason?: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {showReason ? (
          <Field id="confirm-reason" label={reasonLabel}>
            <Textarea
              id="confirm-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
            />
          </Field>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={loading}
            onClick={() => onConfirm(showReason ? reason : undefined)}
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const PRODUCT_CATEGORIES: Product["category"][] = [
  "Textiles",
  "Brassware",
  "Woodwork",
  "Home scent",
  "Pottery",
];

export function BulkEditDialog({
  open,
  onOpenChange,
  count,
  saving = false,
  onApply,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  count: number;
  saving?: boolean;
  onApply: (patch: {
    category?: Product["category"];
    stock?: number;
    gst?: Product["gst"];
  }) => void | Promise<void>;
}) {
  const [category, setCategory] = useState<"keep" | Product["category"]>("keep");
  const [stock, setStock] = useState("");
  const [gst, setGst] = useState<"keep" | Product["gst"]>("keep");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: {
      category?: Product["category"];
      stock?: number;
      gst?: Product["gst"];
    } = {};
    if (category !== "keep") patch.category = category;
    if (stock.trim() !== "") patch.stock = Number(stock);
    if (gst !== "keep") patch.gst = gst;
    await onApply(patch);
    setCategory("keep");
    setStock("");
    setGst("keep");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bulk edit ({count} products)</DialogTitle>
          <DialogDescription>Only changed fields will be applied to selected items.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Field id="bulk-cat" label="Category">
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as "keep" | Product["category"])}
            >
              <SelectTrigger id="bulk-cat" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">Keep existing</SelectItem>
                {PRODUCT_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="bulk-stock" label="Set stock quantity">
            <Input
              id="bulk-stock"
              type="number"
              min="0"
              step="1"
              placeholder="Leave blank to keep existing"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            />
          </Field>
          <Field id="bulk-gst" label="GST rate">
            <Select value={gst} onValueChange={(v) => setGst(v as "keep" | Product["gst"])}>
              <SelectTrigger id="bulk-gst" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">Keep existing</SelectItem>
                {(["0", "5", "12", "18", "28"] as const).map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}%
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="bg-forest text-primary-foreground">
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {saving ? "Applying…" : "Apply changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type CouponData = {
  id: string;
  code: string;
  plan: string;
  interval: string;
  discount: string;
  discountType?: "% off" | "Free activation";
  usageMode?: "Single-use" | "Limited multi-use";
  limit: string;
  expiry: string;
  adminNote?: string;
};

export function CouponDialog({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial?: CouponData | null;
  onSave: (coupon: CouponData) => void;
}) {
  const [form, setForm] = useState({
    code: "",
    plan: "Growth",
    interval: "Any",
    discountType: "Free activation" as "% off" | "Free activation",
    percentOff: "50",
    usageMode: "Limited multi-use" as "Single-use" | "Limited multi-use",
    limit: "50",
    expiry: "2027-03-31",
    adminNote: "",
  });

  useEffect(() => {
    if (initial) {
      const isPct = initial.discount.includes("%");
      setForm({
        code: initial.code,
        plan: initial.plan,
        interval: initial.interval,
        discountType: initial.discountType ?? (isPct ? "% off" : "Free activation"),
        percentOff: initial.discount.replace(/\D/g, "") || "50",
        usageMode: initial.usageMode ?? (initial.limit === "1" ? "Single-use" : "Limited multi-use"),
        limit: initial.limit,
        expiry: initial.expiry,
        adminNote: initial.adminNote ?? "",
      });
    } else if (open) {
      setForm({
        code: "",
        plan: "Growth",
        interval: "Any",
        discountType: "Free activation",
        percentOff: "50",
        usageMode: "Limited multi-use",
        limit: "50",
        expiry: "2027-03-31",
        adminNote: "",
      });
    }
  }, [initial, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit coupon ${initial.code}` : "Create coupon / gift code"}</DialogTitle>
          <DialogDescription>
            Configure a promo or free plan activation code (demo).
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              id: initial?.id ?? `c-${Date.now()}`,
              code: form.code.trim().toUpperCase() || "NEWCODE20",
              plan: form.plan,
              interval: form.interval,
              discountType: form.discountType,
              discount:
                form.discountType === "Free activation"
                  ? "Free activation"
                  : `${form.percentOff || "20"}% off`,
              usageMode: form.usageMode,
              limit: form.usageMode === "Single-use" ? "1" : form.limit || "50",
              expiry: form.expiry,
              adminNote: form.adminNote.trim(),
            });
            onOpenChange(false);
          }}
        >
          <Field id="cpn-code" label="Code">
            <Input
              id="cpn-code"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="FESTIVE50"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cpn-plan" label="Scope">
              <Select value={form.plan} onValueChange={(v) => setForm({ ...form, plan: v })}>
                <SelectTrigger id="cpn-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Any paid plan">Any paid plan</SelectItem>
                  <SelectItem value="Growth">Growth</SelectItem>
                  <SelectItem value="Pro">Pro</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="cpn-int" label="Billing interval">
              <Select
                value={form.interval}
                onValueChange={(v) => setForm({ ...form, interval: v })}
              >
                <SelectTrigger id="cpn-int">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Any">Any</SelectItem>
                  <SelectItem value="Monthly only">Monthly only</SelectItem>
                  <SelectItem value="Yearly only">Yearly only</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cpn-type" label="Discount type">
              <Select
                value={form.discountType}
                onValueChange={(v) =>
                  setForm({ ...form, discountType: v as "% off" | "Free activation" })
                }
              >
                <SelectTrigger id="cpn-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Free activation">Free activation</SelectItem>
                  <SelectItem value="% off">% off</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {form.discountType === "% off" ? (
              <Field id="cpn-pct" label="% off">
                <Input
                  id="cpn-pct"
                  type="number"
                  min="1"
                  max="100"
                  value={form.percentOff}
                  onChange={(e) => setForm({ ...form, percentOff: e.target.value })}
                />
              </Field>
            ) : (
              <Field id="cpn-exp" label="Expiry">
                <Input
                  id="cpn-exp"
                  type="date"
                  value={form.expiry}
                  onChange={(e) => setForm({ ...form, expiry: e.target.value })}
                />
              </Field>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cpn-mode" label="Usage mode">
              <Select
                value={form.usageMode}
                onValueChange={(v) =>
                  setForm({ ...form, usageMode: v as "Single-use" | "Limited multi-use" })
                }
              >
                <SelectTrigger id="cpn-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Single-use">Single-use</SelectItem>
                  <SelectItem value="Limited multi-use">Limited multi-use</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {form.usageMode === "Limited multi-use" ? (
              <Field id="cpn-lim" label="Max redemptions">
                <Input
                  id="cpn-lim"
                  type="number"
                  min="1"
                  value={form.limit}
                  onChange={(e) => setForm({ ...form, limit: e.target.value })}
                />
              </Field>
            ) : form.discountType === "% off" ? (
              <Field id="cpn-exp2" label="Expiry">
                <Input
                  id="cpn-exp2"
                  type="date"
                  value={form.expiry}
                  onChange={(e) => setForm({ ...form, expiry: e.target.value })}
                />
              </Field>
            ) : null}
          </div>
          {form.usageMode === "Limited multi-use" && form.discountType === "% off" ? (
            <Field id="cpn-exp3" label="Expiry">
              <Input
                id="cpn-exp3"
                type="date"
                value={form.expiry}
                onChange={(e) => setForm({ ...form, expiry: e.target.value })}
              />
            </Field>
          ) : null}
          <Field id="cpn-note" label="Admin note / reason" hint="Optional">
            <Input
              id="cpn-note"
              value={form.adminNote}
              onChange={(e) => setForm({ ...form, adminNote: e.target.value })}
              placeholder="e.g. Onboarding partner cohort"
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-forest text-primary-foreground">
              {initial ? "Save coupon" : "Create coupon"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UpgradeRequiredDialog({
  open,
  onOpenChange,
  feature = "This feature",
  planName = "Growth",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  feature?: string;
  planName?: string;
}) {
  const perks = [
    "Unlimited products & catalogue variations",
    "STORVA AI Assistant & screenshot design matcher",
    "All 12 storefront themes & custom domain",
    "Automated WhatsApp order & shipping updates",
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-forest-soft text-forest">
            <LockKeyhole className="size-5" />
          </div>
          <DialogTitle>Upgrade to unlock {feature}</DialogTitle>
          <DialogDescription>
            Available on STORVA {planName} and Pro plans.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border bg-secondary/40 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            What's included
          </p>
          <ul className="mt-3 space-y-2 text-xs">
            {perks.map((perk) => (
              <li key={perk} className="flex items-center gap-2">
                <Check className="size-3.5 shrink-0 text-forest" />
                {perk}
              </li>
            ))}
          </ul>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Maybe later
          </Button>
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/billing" onClick={() => onOpenChange(false)}>
              View plans
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RazorpayCheckoutDialog({
  open,
  onOpenChange,
  planName,
  intervalLabel,
  amount,
  onPay,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  planName: string;
  intervalLabel: string;
  amount: number;
  onPay: (coupon: string) => void | Promise<void>;
}) {
  const [coupon, setCoupon] = useState("");
  const [paying, setPaying] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-forest" /> Razorpay Checkout (Demo)
          </DialogTitle>
          <DialogDescription>
            Simulated order summary. No real payment is processed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="rounded-lg border bg-secondary/40 p-4">
            <div className="flex justify-between font-medium">
              <span>
                STORVA {planName} ({intervalLabel})
              </span>
              <span>{inr(amount)}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Inclusive of 18% GST</p>
          </div>
          <Input
            aria-label="Coupon code"
            placeholder="Apply coupon code (optional)"
            value={coupon}
            onChange={(e) => setCoupon(e.target.value)}
          />
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="size-3.5 text-forest" /> Secured by Razorpay · Demo checkout
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={paying}
              className="bg-forest text-primary-foreground"
              onClick={async () => {
                setPaying(true);
                await onPay(coupon);
                setPaying(false);
              }}
            >
              {paying ? <Loader2 className="size-4 animate-spin" /> : null}
              Pay {inr(amount)}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
