import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState, Field, PageHeader, panel, StatusBadge } from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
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
import { Switch } from "@/components/ui/switch";
import {
  getCommerceSettings,
  getShippingServicesStatus,
  saveCommerceSettings,
} from "@/lib/commerce.functions";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { INDIAN_STATES, type Region } from "@/lib/pricing-rules";

export const Route = createFileRoute("/_dashboard/shipping")({
  head: () => pageHead("Shipping", "Set delivery charges by state and check shipping integration status."),
  component: Shipping,
});

function Shipping() {
  const qc = useQueryClient();
  const commerceQuery = useQuery({
    queryKey: ["commerce-settings"],
    queryFn: () => getCommerceSettings(),
  });
  const shiprocketQuery = useQuery({
    queryKey: ["shipping-services-status"],
    queryFn: () => getShippingServicesStatus(),
  });

  const [regions, setRegions] = useState<Region[]>([]);
  const [flatRate, setFlatRate] = useState("0");
  const [freeAbove, setFreeAbove] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ state: (typeof INDIAN_STATES)[number]; rate: string; cod: boolean; deliver: boolean }>({
    state: INDIAN_STATES[0],
    rate: "",
    cod: true,
    deliver: true,
  });

  useEffect(() => {
    const c = commerceQuery.data;
    if (!c) return;
    setRegions(c.regions ?? []);
    setFlatRate(String(c.shippingFlatRate ?? 0));
    setFreeAbove(c.freeShippingAbove === null || c.freeShippingAbove === undefined ? "" : String(c.freeShippingAbove));
  }, [commerceQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async (nextRegions?: Region[]) => {
      const current = commerceQuery.data;
      if (!current) throw new Error("Load shipping settings first before saving.");
      const cleanRegions = nextRegions ?? regions;
      const flat = Math.max(0, Number(flatRate) || 0);
      const free = freeAbove.trim() === "" ? null : Math.max(0, Number(freeAbove) || 0);
      return saveCommerceSettings({
        data: {
          legalName: current.legalName,
          gstin: current.gstin,
          businessAddress: current.businessAddress,
          businessState: current.businessState,
          gstEnabled: current.gstEnabled,
          pricesIncludeGst: current.pricesIncludeGst,
          defaultGstRate: current.defaultGstRate,
          invoicePrefix: current.invoicePrefix,
          shippingFlatRate: flat,
          freeShippingAbove: free,
          codEnabled: current.codEnabled,
          onlineUpiEnabled: current.onlineUpiEnabled,
          merchantUpiId: current.merchantUpiId,
          merchantUpiName: current.merchantUpiName,
          merchantUpiNote: current.merchantUpiNote,
          internationalPaymentsEnabled: current.internationalPaymentsEnabled,
          paypalEnabled: current.paypalEnabled,
          internationalCurrency: current.internationalCurrency,
          codFee: current.codFee,
          codMaxOrder: current.codMaxOrder,
          regions: cleanRegions,
        },
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["commerce-settings"] });
      toast.success("Shipping settings saved");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save shipping settings.");
    },
  });

  const columns: Column<Region>[] = [
    {
      header: "State / UT",
      cell: (z) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{z.state}</span>
          <span className="block text-xs text-muted-foreground">
            {z.deliver ? "Delivery active" : "Delivery paused"}
          </span>
        </span>
      ),
    },
    {
      header: "Charge",
      cell: (z) => (z.rate === null ? `${inr(Number(flatRate) || 0)} (default)` : inr(z.rate)),
    },
    {
      header: "COD",
      cell: (z) => (
        <StatusBadge tone={z.cod ? "good" : "neutral"}>
          {z.cod ? "Available" : "Prepaid only"}
        </StatusBadge>
      ),
    },
    {
      header: "Remove",
      align: "right",
      cell: (z) => (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Remove ${z.state}`}
          onClick={() => {
            const next = regions.filter((x) => x.state !== z.state);
            setRegions(next);
            saveMutation.mutate(next);
          }}
        >
          <Trash2 className="size-4" />
        </Button>
      ),
    },
  ];

  const shiprocketConnected = Boolean(shiprocketQuery.data?.shiprocketConfigured);
  const availableStates = INDIAN_STATES.filter((st) => !regions.some((r) => r.state === st));

  return (
    <div className="space-y-6">
      <PageHeader title="Shipping" description="Real delivery rates and state-wise rules stored in your store settings.">
        <Button
          onClick={() => saveMutation.mutate(regions)}
          disabled={commerceQuery.isLoading || saveMutation.isPending}
        >
          {saveMutation.isPending ? "Saving…" : "Save changes"}
        </Button>
      </PageHeader>

      {commerceQuery.isError ? (
        <section className={`${panel} border-red-200 bg-red-50/60 p-4 text-sm text-destructive`} role="alert">
          {commerceQuery.error instanceof Error
            ? commerceQuery.error.message
            : "Could not load shipping settings."}
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className={`${panel} min-w-0 overflow-hidden`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-5">
            <h2 className="font-semibold">State delivery overrides</h2>
            <Button
              size="sm"
              variant="outline"
              disabled={availableStates.length === 0}
              onClick={() => {
                if (availableStates[0]) {
                  setForm({ state: availableStates[0], rate: "", cod: true, deliver: true });
                }
                setAdding(true);
              }}
            >
              <Plus className="size-4" /> Add state rule
            </Button>
          </div>
          <div className="border-t border-border">
            {commerceQuery.isLoading ? (
              <div className="p-6 text-sm text-muted-foreground">Loading shipping settings…</div>
            ) : (
              <DataList
                rows={regions}
                columns={columns}
                rowKey={(z) => z.state}
                empty={
                  <EmptyState
                    icon={MapPin}
                    title="No state overrides yet"
                    description="Your default flat shipping rate applies across India until you add a state-specific rule."
                  >
                    <Button onClick={() => setAdding(true)}>Add state rule</Button>
                  </EmptyState>
                }
              />
            )}
          </div>
        </section>

        <div className="min-w-0 space-y-6">
          <section className={`${panel} space-y-4 p-4 sm:p-6`}>
            <h2 className="font-semibold">Default shipping rates</h2>
            <Field id="flat-rate" label="Default flat rate (₹)" hint="Used when no state override matches.">
              <Input
                id="flat-rate"
                type="number"
                min="0"
                inputMode="numeric"
                value={flatRate}
                onChange={(e) => setFlatRate(e.target.value)}
              />
            </Field>
            <Field
              id="free-above"
              label="Free delivery above (₹)"
              hint={
                freeAbove.trim() === ""
                  ? "Leave blank to charge flat shipping on every order."
                  : `Orders of ${inr(Number(freeAbove) || 0)} or more ship free.`
              }
            >
              <Input
                id="free-above"
                type="number"
                min="0"
                inputMode="numeric"
                placeholder="Optional"
                value={freeAbove}
                onChange={(e) => setFreeAbove(e.target.value)}
              />
            </Field>
          </section>

          <section className={`${panel} p-4 sm:p-6`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="font-semibold">Shiprocket</h2>
              <StatusBadge tone={shiprocketConnected ? "good" : "neutral"}>
                {shiprocketQuery.isLoading
                  ? "Checking…"
                  : shiprocketConnected
                    ? "Configured"
                    : "Not connected"}
              </StatusBadge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {shiprocketConnected
                ? "Shiprocket server credentials are active. Book shipments directly from any order page."
                : "Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in your deployment environment variables to enable AWB booking from Orders."}
            </p>
            <Button asChild variant="outline" className="mt-4 w-full">
              <Link to="/orders">Open Orders</Link>
            </Button>
          </section>
        </div>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add state shipping rule</DialogTitle>
            <DialogDescription>Set a custom rate or COD rule for a specific Indian state.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (regions.some((z) => z.state === form.state)) {
                toast.error(`${form.state} is already configured.`);
                return;
              }
              const parsedRate = form.rate.trim() === "" ? null : Math.max(0, Number(form.rate) || 0);
              const next: Region[] = [
                ...regions,
                { state: form.state, rate: parsedRate, cod: form.cod, deliver: form.deliver },
              ];
              setRegions(next);
              setAdding(false);
              saveMutation.mutate(next);
            }}
          >
            <Field id="zone-state" label="State / Union Territory">
              <Select
                value={form.state}
                onValueChange={(v) => setForm({ ...form, state: v as (typeof INDIAN_STATES)[number] })}
              >
                <SelectTrigger id="zone-state" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableStates.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="zone-rate" label="Custom shipping charge (₹)" hint="Leave blank to use default flat rate.">
              <Input
                id="zone-rate"
                type="number"
                min="0"
                inputMode="numeric"
                placeholder="Optional"
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })}
              />
            </Field>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-sm">Allow Cash on Delivery</span>
              <Switch
                checked={form.cod}
                onCheckedChange={(cod) => setForm({ ...form, cod })}
                aria-label="Allow Cash on Delivery"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-sm">Deliver to this state</span>
              <Switch
                checked={form.deliver}
                onCheckedChange={(deliver) => setForm({ ...form, deliver })}
                aria-label="Deliver to this state"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving…" : "Save rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
