import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, Download, Save, ShieldX, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { listCustomers, getCustomerOrders, updateCustomer, eraseCustomer, deleteCustomer } from "@/lib/customers.functions";
import {
  SEGMENT_LABELS,
  STATUS_LABELS,
  customerSegment,
  formatMoney,
  toCsv,
  type CustomerSegment,
  type OrderStatus,
  type ShippingAddress,
} from "@/lib/order-rules";
import { AddressBlock, statusVariant } from "@/components/orders-dashboard";
import { Switch } from "@/components/ui/switch";
import { setCustomerCodBlock } from "@/lib/commerce.functions";

type Customer = Awaited<ReturnType<typeof listCustomers>>[number];

function segmentPillClass(seg: CustomerSegment): string {
  if (seg === "vip") return "sv-pill sv-pill-success";
  if (seg === "erased") return "sv-pill sv-pill-danger";
  if (seg === "inactive") return "sv-pill sv-pill-warn";
  return "sv-pill sv-pill-neutral";
}

function CustomerDetail({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const history = useServerFn(getCustomerOrders);
  const update = useServerFn(updateCustomer);
  const erase = useServerFn(eraseCustomer);
  const remove = useServerFn(deleteCustomer);
  const codBlock = useServerFn(setCustomerCodBlock);
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["customer-orders", customer.id], queryFn: () => history({ data: { id: customer.id } }) });
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [notes, setNotes] = useState(customer.notes);
  const [tags, setTags] = useState(customer.tags.join(", "));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(customer.name);
    setPhone(customer.phone ?? "");
    setEmail(customer.email ?? "");
    setNotes(customer.notes);
    setTags(customer.tags.join(", "));
  }, [customer]);

  async function save() {
    const list = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (list.length > 20 || list.some((t) => t.length > 30)) {
      toast.error("Use up to 20 tags of 30 characters or fewer.");
      return;
    }
    setBusy(true);
    try {
      await update({ data: { id: customer.id, name, phone, email, notes, tags: list } });
      await client.invalidateQueries({ queryKey: ["customers"] });
      toast.success("Customer saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  async function doErase() {
    setBusy(true);
    try {
      await erase({ data: { id: customer.id } });
      await Promise.all([client.invalidateQueries({ queryKey: ["customers"] }), client.invalidateQueries({ queryKey: ["orders"] })]);
      toast.success("Customer's personal details erased.");
      setConfirm(false);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not erase this customer.");
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    setBusy(true);
    try {
      await remove({ data: { id: customer.id } });
      await Promise.all([client.invalidateQueries({ queryKey: ["customers"] }), client.invalidateQueries({ queryKey: ["orders"] })]);
      toast.success("Customer deleted.");
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete this customer.");
    } finally {
      setBusy(false);
    }
  }

  const erased = !!customer.erased_at;
  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-xl font-semibold text-[#1A1A1A]">{customer.name}</SheetTitle>
        <SheetDescription className="text-[#616161]">
          {SEGMENT_LABELS[customerSegment({ ...customer, total_spent: Number(customer.total_spent) })]} customer ·{" "}
          {customer.order_count} order{customer.order_count === 1 ? "" : "s"} · {formatMoney(customer.total_spent)} spent
        </SheetDescription>
      </SheetHeader>
      {!erased && customer.address && <AddressBlock value={customer.address} />}
      {!erased && (
        <div className="mt-6 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            Full name
            <Input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1.5 text-sm">
              Phone (10 digits)
              <Input
                value={phone}
                maxLength={15}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210"
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              Email
              <Input
                type="email"
                value={email}
                maxLength={254}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@example.com"
              />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm">
            Tags
            <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="wholesale, prefers-evening" />
            <span className="text-xs text-[#616161]">Separate with commas.</span>
          </label>
          <label className="grid gap-1.5 text-sm">
            Private notes
            <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <Button onClick={save} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}Save customer
          </Button>
          <label className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-[#E3E3E3] p-3 text-sm">
            <span>
              <span className="font-medium text-[#1A1A1A]">Block cash on delivery</span>
              <span className="block text-xs text-[#616161]">
                For customers who refused deliveries. Their next order is declined.
              </span>
            </span>
            <Switch
              aria-label="Block cash on delivery"
              checked={customer.cod_blocked}
              disabled={busy}
              onCheckedChange={async (v) => {
                setBusy(true);
                try {
                  await codBlock({ data: { id: customer.id, blocked: v } });
                  await client.invalidateQueries({ queryKey: ["customers"] });
                  toast.success(v ? "Cash on delivery blocked for this customer." : "Cash on delivery allowed again.");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not update.");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        </div>
      )}
      <h3 className="mt-6 text-sm font-semibold text-[#1A1A1A]">Order history</h3>
      {orders.isPending ? (
        <Loader2 className="mt-3 animate-spin text-[#1A1A1A]" />
      ) : orders.error ? (
        <p className="mt-2 text-sm text-[#991B1B]">{orders.error.message}</p>
      ) : !orders.data?.length ? (
        <p className="mt-2 text-sm text-[#616161]">No orders.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[#E3E3E3] text-sm">
          {orders.data.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                #{o.order_number} · {new Date(o.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                <span className="block text-xs text-[#616161]">
                  {o.order_items.map((i) => `${i.quantity} × ${i.title}`).join(", ")}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {formatMoney(o.total)}
                <Badge variant={statusVariant(o.status)}>{STATUS_LABELS[o.status as OrderStatus]}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-8 flex flex-wrap gap-2">
        {!erased && (
          <Button variant="outline" className="text-[#991B1B]" onClick={() => setConfirm(true)}>
            <ShieldX />
            Erase personal details
          </Button>
        )}
        <Button variant="outline" className="text-[#991B1B] hover:bg-[#FEE2E2]" onClick={() => setConfirmDelete(true)}>
          Delete customer
        </Button>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Erase {customer.name}&apos;s personal details?</AlertDialogTitle>
            <AlertDialogDescription>
              Their name, phone, email, address, notes and tags are removed from this customer and all their orders.
              Order amounts stay for your records. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                doErase();
              }}
            >
              {busy && <Loader2 className="animate-spin" />}Erase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete customer {customer.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the customer profile permanently. Past order amounts and records remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-[#991B1B] text-white hover:bg-[#7F1D1D]"
              onClick={(e) => {
                e.preventDefault();
                doDelete();
              }}
            >
              {busy && <Loader2 className="animate-spin" />}Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function CustomersWorkspace() {
  const list = useServerFn(listCustomers);
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["customers"], queryFn: () => list() });
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState<CustomerSegment | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rows = useMemo(
    () => (data ?? []).map((c) => ({ ...c, segment: customerSegment({ ...c, total_spent: Number(c.total_spent) }) })),
    [data],
  );
  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (c) =>
      (segment === "all" || c.segment === segment) &&
      (!q || `${c.name} ${c.phone ?? ""} ${c.email ?? ""} ${c.tags.join(" ")}`.toLowerCase().includes(q)),
  );
  const selected = rows.find((c) => c.id === selectedId) ?? null;

  function exportCsv() {
    const csv = toCsv([
      ["Name", "Phone", "Email", "City", "State", "PIN", "Orders", "Total spent (INR)", "Segment", "Tags", "First order", "Last order"],
      ...shown.map((c) => {
        const a = (c.address ?? {}) as ShippingAddress;
        return [
          c.name,
          c.phone,
          c.email,
          a.city,
          a.state,
          a.pincode,
          c.order_count,
          Number(c.total_spent).toFixed(2),
          SEGMENT_LABELS[c.segment],
          c.tags.join("; "),
          c.first_order_at?.slice(0, 10),
          c.last_order_at?.slice(0, 10),
        ];
      }),
    ]);
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading customers">
        <div className="sv-skel h-8 w-44" />
        <div className="sv-card space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-skel h-12 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="sv-card mx-auto max-w-xl p-8 text-center">
        <p className="text-sm text-[#991B1B]">{error.message}</p>
        <Button className="mt-4" variant="outline" onClick={() => refetch()}>
          <RefreshCw />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] sm:text-2xl">Customers</h1>
          <p className="mt-0.5 text-xs text-[#616161]">
            VIP: 5+ orders or ₹10,000+ spent · Repeat: 2+ orders · Inactive: no order in 90 days
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!shown.length}
          onClick={exportCsv}
          className="min-h-[44px] border-[#E3E3E3] bg-white text-[#1A1A1A] hover:bg-[#F6F6F7] sm:min-h-[36px]"
        >
          <Download className="size-4" />
          Export CSV
        </Button>
      </header>

      <section className="sv-card !p-0 overflow-hidden">
        {/* Underlined Segment Tabs */}
        <div className="sv-tabs-bar px-4 pt-2" role="tablist" aria-label="Filter by segment">
          {(["all", "new", "repeat", "vip", "inactive", "erased"] as const).map((s) => {
            const count = s === "all" ? rows.length : rows.filter((c) => c.segment === s).length;
            const active = segment === s;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSegment(s)}
                className={`sv-tab-btn ${active ? "on" : ""}`}
              >
                <span>{s === "all" ? "All" : SEGMENT_LABELS[s]}</span>
                <span className="rounded-full bg-[#F1F2F4] px-1.5 py-0.5 text-[11px] font-medium text-[#616161]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="border-b border-[#E3E3E3] bg-white px-4 py-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A8A8A]" />
            <Input
              aria-label="Search customers"
              placeholder="Name, phone, email or tag"
              className="h-10 border-[#E3E3E3] bg-white pl-9 text-sm text-[#1A1A1A] placeholder:text-[#8A8A8A] sm:h-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {!rows.length ? (
          <div className="p-10 text-center">
            <div className="sv-empty-icon">
              <Users className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">No customers yet</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#616161]">
              Customer profiles, spend totals, and VIP/Repeat segments appear here automatically after their first order.
            </p>
          </div>
        ) : !shown.length ? (
          <div className="p-10 text-center">
            <div className="sv-empty-icon">
              <Search className="size-5" />
            </div>
            <p className="text-sm font-semibold text-[#1A1A1A]">No customers match this search or segment</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSearch("");
                setSegment("all");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E3E3E3] bg-[#F6F6F7] text-xs font-medium text-[#616161]">
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Contact</th>
                    <th className="px-4 py-2.5">Segment</th>
                    <th className="px-4 py-2.5 text-right">Orders</th>
                    <th className="px-4 py-2.5 text-right">Amount spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E3E3]">
                  {shown.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className="cursor-pointer bg-white transition-colors hover:bg-[#F6F6F7]"
                    >
                      <td className="px-4 py-3 font-medium text-[#1A1A1A]">{c.name}</td>
                      <td className="px-4 py-3 text-xs text-[#616161]">
                        {c.phone ? `+91 ${c.phone}` : c.email || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className={segmentPillClass(c.segment)}>{SEGMENT_LABELS[c.segment]}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#616161]">{c.order_count}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-[#1A1A1A]">
                        {formatMoney(c.total_spent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards */}
            <ul className="divide-y divide-[#E3E3E3] md:hidden">
              {shown.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[#F6F6F7]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#1A1A1A]">{c.name}</p>
                      <p className="mt-0.5 text-xs text-[#616161]">
                        {c.phone ? `+91 ${c.phone}` : "—"} · {c.order_count} order{c.order_count === 1 ? "" : "s"}
                      </p>
                      <div className="mt-1.5">
                        <span className={segmentPillClass(c.segment)}>{SEGMENT_LABELS[c.segment]}</span>
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-[#1A1A1A]">
                      {formatMoney(c.total_spent)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="w-full overflow-y-auto bg-white text-[#1A1A1A] sm:max-w-md">
          {selected && <CustomerDetail customer={selected} onClose={() => setSelectedId(null)} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}
