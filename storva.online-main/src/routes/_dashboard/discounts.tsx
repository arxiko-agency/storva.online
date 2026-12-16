import { createFileRoute } from "@tanstack/react-router";
import { Copy, Plus, Tag } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, EmptyState, Field, PageHeader, panel } from "@/components/dash";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";

type Kind = "Percent" | "Flat" | "Free shipping";
type Discount = { code: string; kind: Kind; value: number; minOrder: number; used: number; ends: string; active: boolean };

const kinds: Kind[] = ["Percent", "Flat", "Free shipping"];
const filters = ["All", "Active", "Off"] as const;

const offer = (d: Discount) =>
  d.kind === "Percent" ? `${d.value}% off` : d.kind === "Flat" ? `${inr(d.value)} off` : "Free shipping";

export const Route = createFileRoute("/_dashboard/discounts")({
  head: () => pageHead("Discounts", "Create and manage discount codes for your store."),
  component: Discounts,
});

function Discounts() {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", kind: "Percent" as Kind, value: "", minOrder: "" });

  const rows = discounts.filter((d) => filter === "All" || (filter === "Active" ? d.active : !d.active));

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`${code} copied`);
    } catch {
      toast.info(`Code: ${code}`);
    }
  };

  const columns: Column<Discount>[] = [
    {
      header: "Code",
      cell: (d) => (
        <span className="block min-w-0">
          <span className="block truncate font-mono font-medium">{d.code}</span>
          <span className="block text-muted-foreground">{offer(d)}</span>
        </span>
      ),
    },
    { header: "Minimum order", cell: (d) => (d.minOrder ? inr(d.minOrder) : "None") },
    { header: "Used", cell: (d) => `${d.used} times` },
    { header: "Ends", cell: (d) => <span className="text-muted-foreground">{d.ends}</span> },
    {
      header: "Active",
      align: "right",
      cell: (d) => (
        <span className="inline-flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Copy code ${d.code}`}
            onClick={() => void copyCode(d.code)}
          >
            <Copy className="size-4" />
          </Button>
          <Switch
            aria-label={`${d.code} active`}
            checked={d.active}
            onCheckedChange={(active) => {
              setDiscounts((list) => list.map((x) => (x.code === d.code ? { ...x, active } : x)));
              toast.success(active ? `${d.code} enabled` : `${d.code} paused`);
            }}
          />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Discounts" description={`${discounts.filter((d) => d.active).length} active storefront discount codes`}>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Create code
        </Button>
      </PageHeader>

      <Chips label="Filter codes" options={filters} value={filter} onChange={setFilter} />

      <section className={`${panel} overflow-hidden`}>
        <DataList
          rows={rows}
          columns={columns}
          rowKey={(d) => d.code}
          empty={
            <EmptyState
              icon={Tag}
              title="No discount codes yet"
              description="No storefront coupon codes are active yet. Create one when you want to run a promotion."
            >
              <Button onClick={() => setCreating(true)}>Create code</Button>
            </EmptyState>
          }
        />
      </section>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create discount code</DialogTitle>
            <DialogDescription>Customers enter this code for promotional offers.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const code = form.code.trim().toUpperCase();
              if (code.length < 3) {
                toast.error("Enter a code with at least 3 characters.");
                return;
              }
              if (discounts.some((d) => d.code === code)) {
                toast.error(`${code} already exists — pick another code`);
                return;
              }
              setDiscounts((list) => [
                {
                  code,
                  kind: form.kind,
                  value: Number(form.value) || 0,
                  minOrder: Number(form.minOrder) || 0,
                  used: 0,
                  ends: "No end date",
                  active: true,
                },
                ...list,
              ]);
              setForm({ code: "", kind: "Percent", value: "", minOrder: "" });
              setCreating(false);
              toast.success(`${code} added`);
            }}
          >
            <Field id="discount-code" label="Code">
              <Input id="discount-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. SAVE10" className="uppercase" />
            </Field>
            <Field id="discount-kind" label="Type">
              <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as Kind })}>
                <SelectTrigger id="discount-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kinds.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              {form.kind !== "Free shipping" ? (
                <Field id="discount-value" label={form.kind === "Percent" ? "Percent off" : "Amount off (₹)"}>
                  <Input id="discount-value" type="number" min="0" inputMode="numeric" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
                </Field>
              ) : null}
              <Field id="discount-min" label="Minimum order (₹)">
                <Input id="discount-min" type="number" min="0" inputMode="numeric" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit">Create code</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
