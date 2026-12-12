import { createFileRoute } from "@tanstack/react-router";
import { Copy, Plus, Tag } from "lucide-react";
import { useState } from "react";

import { Chips, demo, EmptyState, Field, PageHeader, panel } from "@/components/dash";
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

// ---- Mock data -------------------------------------------------------------

type Kind = "Percent" | "Flat" | "Free shipping";
type Discount = { code: string; kind: Kind; value: number; minOrder: number; used: number; ends: string; active: boolean };

const kinds: Kind[] = ["Percent", "Flat", "Free shipping"];
const filters = ["All", "Active", "Off"] as const;

const initialDiscounts: Discount[] = [
  { code: "DIWALI10", kind: "Percent", value: 10, minOrder: 999, used: 184, ends: "31 Dec 2026", active: true },
  { code: "WELCOME150", kind: "Flat", value: 150, minOrder: 1499, used: 62, ends: "No end date", active: true },
  { code: "FREESHIP", kind: "Free shipping", value: 0, minOrder: 799, used: 311, ends: "No end date", active: true },
  { code: "UPI5", kind: "Percent", value: 5, minOrder: 0, used: 97, ends: "15 Jan 2027", active: false },
];

const offer = (d: Discount) =>
  d.kind === "Percent" ? `${d.value}% off` : d.kind === "Flat" ? `${inr(d.value)} off` : "Free shipping";

// ---- Page ------------------------------------------------------------------

export const Route = createFileRoute("/_dashboard/discounts")({
  head: () => pageHead("Discounts", "Create and manage coupon codes for your Field & Hearth store."),
  component: Discounts,
});

function Discounts() {
  const [discounts, setDiscounts] = useState(initialDiscounts);
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", kind: "Percent" as Kind, value: "", minOrder: "" });

  const rows = discounts.filter((d) => filter === "All" || (filter === "Active" ? d.active : !d.active));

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
            onClick={() => demo(`${d.code} copied (demo)`)}
          >
            <Copy className="size-4" />
          </Button>
          <Switch
            aria-label={`${d.code} active`}
            checked={d.active}
            onCheckedChange={(active) => {
              setDiscounts((list) => list.map((x) => (x.code === d.code ? { ...x, active } : x)));
              demo(active ? `${d.code} turned on (demo)` : `${d.code} turned off (demo)`);
            }}
          />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Discounts" description={`${discounts.filter((d) => d.active).length} codes customers can use right now`}>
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
            <EmptyState icon={Tag} title="No codes here" description="Create a coupon code to give customers a reason to order today.">
              <Button onClick={() => setCreating(true)}>Create code</Button>
            </EmptyState>
          }
        />
      </section>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create code</DialogTitle>
            <DialogDescription>Customers type this at checkout.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const code = form.code.trim().toUpperCase() || `SAVE${discounts.length + 1}`;
              if (discounts.some((d) => d.code === code)) {
                demo(`${code} already exists — pick another code`);
                return;
              }
              setDiscounts((list) => [{ code, kind: form.kind, value: Number(form.value) || 0, minOrder: Number(form.minOrder) || 0, used: 0, ends: "No end date", active: true }, ...list]);
              setForm({ code: "", kind: "Percent", value: "", minOrder: "" });
              setCreating(false);
              demo(`${code} created (demo)`);
            }}
          >
            <Field id="discount-code" label="Code">
              <Input id="discount-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. PONGAL15" className="uppercase" />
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
