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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { listCustomers, getCustomerOrders, updateCustomer, eraseCustomer, deleteCustomer } from "@/lib/customers.functions";
import { SEGMENT_LABELS, STATUS_LABELS, customerSegment, formatMoney, toCsv, type CustomerSegment, type OrderStatus, type ShippingAddress } from "@/lib/order-rules";
import { AddressBlock, statusVariant } from "@/components/orders-dashboard";
import { Switch } from "@/components/ui/switch";
import { setCustomerCodBlock } from "@/lib/commerce.functions";

type Customer = Awaited<ReturnType<typeof listCustomers>>[number];

function CustomerDetail({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const history = useServerFn(getCustomerOrders), update = useServerFn(updateCustomer), erase = useServerFn(eraseCustomer), remove = useServerFn(deleteCustomer), codBlock = useServerFn(setCustomerCodBlock);
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["customer-orders", customer.id], queryFn: () => history({ data: { id: customer.id } }) });
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [notes, setNotes] = useState(customer.notes), [tags, setTags] = useState(customer.tags.join(", ")), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false), [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => { setName(customer.name); setPhone(customer.phone ?? ""); setEmail(customer.email ?? ""); setNotes(customer.notes); setTags(customer.tags.join(", ")); }, [customer]);
  async function save() {
    const list = tags.split(",").map(t => t.trim()).filter(Boolean);
    if (list.length > 20 || list.some(t => t.length > 30)) { toast.error("Use up to 20 tags of 30 characters or fewer."); return; }
    setBusy(true);
    try { await update({ data: { id: customer.id, name, phone, email, notes, tags: list } }); await client.invalidateQueries({ queryKey: ["customers"] }); toast.success("Customer saved."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save."); }
    finally { setBusy(false); }
  }
  async function doErase() {
    setBusy(true);
    try { await erase({ data: { id: customer.id } }); await Promise.all([client.invalidateQueries({ queryKey: ["customers"] }), client.invalidateQueries({ queryKey: ["orders"] })]); toast.success("Customer's personal details erased."); setConfirm(false); onClose(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not erase this customer."); }
    finally { setBusy(false); }
  }
  async function doDelete() {
    setBusy(true);
    try { await remove({ data: { id: customer.id } }); await Promise.all([client.invalidateQueries({ queryKey: ["customers"] }), client.invalidateQueries({ queryKey: ["orders"] })]); toast.success("Customer deleted."); setConfirmDelete(false); onClose(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete this customer."); }
    finally { setBusy(false); }
  }
  const erased = !!customer.erased_at;
  return <>
    <SheetHeader><SheetTitle className="font-display text-2xl">{customer.name}</SheetTitle><SheetDescription>{SEGMENT_LABELS[customerSegment({ ...customer, total_spent: Number(customer.total_spent) })]} customer · {customer.order_count} order{customer.order_count === 1 ? "" : "s"} · {formatMoney(customer.total_spent)} spent</SheetDescription></SheetHeader>
    {!erased && customer.address && <AddressBlock value={customer.address} />}
    {!erased && <div className="mt-6 grid gap-3">
      <label className="grid gap-2 text-sm">Full name<Input value={name} maxLength={120} required onChange={e => setName(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-2 text-sm">Phone (10 digits)<Input value={phone} maxLength={15} onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" /></label>
        <label className="grid gap-2 text-sm">Email<Input type="email" value={email} maxLength={254} onChange={e => setEmail(e.target.value)} placeholder="customer@example.com" /></label>
      </div>
      <label className="grid gap-2 text-sm">Tags<Input value={tags} onChange={e => setTags(e.target.value)} placeholder="wholesale, prefers-evening" /><span className="text-xs text-muted-foreground">Separate with commas.</span></label>
      <label className="grid gap-2 text-sm">Private notes<Textarea rows={3} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save customer</Button>
      <label className="mt-2 flex items-start justify-between gap-3 rounded-md border border-border p-3 text-sm"><span><span className="font-medium">Block cash on delivery</span><span className="block text-muted-foreground">For customers who refused deliveries. Their next order is declined.</span></span><Switch aria-label="Block cash on delivery" checked={customer.cod_blocked} disabled={busy} onCheckedChange={async v => { setBusy(true); try { await codBlock({ data: { id: customer.id, blocked: v } }); await client.invalidateQueries({ queryKey: ["customers"] }); toast.success(v ? "Cash on delivery blocked for this customer." : "Cash on delivery allowed again."); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not update."); } finally { setBusy(false); } }} /></label>
    </div>}
    <h3 className="mt-6 text-sm font-semibold">Order history</h3>
    {orders.isPending ? <Loader2 className="mt-3 animate-spin text-primary" /> : orders.error ? <p className="mt-2 text-sm text-destructive">{orders.error.message}</p>
      : !orders.data?.length ? <p className="mt-2 text-sm text-muted-foreground">No orders.</p>
      : <ul className="mt-2 divide-y divide-border text-sm">{orders.data.map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>#{o.order_number} · {new Date(o.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}<span className="block text-xs text-muted-foreground">{o.order_items.map(i => `${i.quantity} × ${i.title}`).join(", ")}</span></span><span className="flex items-center gap-2">{formatMoney(o.total)}<Badge variant={statusVariant(o.status)}>{STATUS_LABELS[o.status as OrderStatus]}</Badge></span></li>)}</ul>}
    <div className="mt-8 flex flex-wrap gap-2">
      {!erased && <Button variant="outline" className="text-destructive" onClick={() => setConfirm(true)}><ShieldX />Erase personal details</Button>}
      <Button variant="outline" className="text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={() => setConfirmDelete(true)}>Delete customer</Button>
    </div>
    <AlertDialog open={confirm} onOpenChange={setConfirm}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Erase {customer.name}'s personal details?</AlertDialogTitle><AlertDialogDescription>Their name, phone, email, address, notes and tags are removed from this customer and all their orders. Order amounts stay for your records. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); doErase(); }}>{busy && <Loader2 className="animate-spin" />}Erase</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Delete customer {customer.name}?</AlertDialogTitle><AlertDialogDescription>This removes the customer profile permanently. Past order amounts and records remain intact.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" onClick={e => { e.preventDefault(); doDelete(); }}>{busy && <Loader2 className="animate-spin" />}Delete permanently</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

export function CustomersWorkspace() {
  const list = useServerFn(listCustomers);
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["customers"], queryFn: () => list() });
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState<CustomerSegment | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rows = useMemo(() => (data ?? []).map(c => ({ ...c, segment: customerSegment({ ...c, total_spent: Number(c.total_spent) }) })), [data]);
  const q = search.trim().toLowerCase();
  const shown = rows.filter(c => (segment === "all" || c.segment === segment) && (!q || `${c.name} ${c.phone ?? ""} ${c.email ?? ""} ${c.tags.join(" ")}`.toLowerCase().includes(q)));
  const selected = rows.find(c => c.id === selectedId) ?? null;

  function exportCsv() {
    const csv = toCsv([["Name", "Phone", "Email", "City", "State", "PIN", "Orders", "Total spent (INR)", "Segment", "Tags", "First order", "Last order"], ...shown.map(c => {
      const a = (c.address ?? {}) as ShippingAddress;
      return [c.name, c.phone, c.email, a.city, a.state, a.pincode, c.order_count, Number(c.total_spent).toFixed(2), SEGMENT_LABELS[c.segment], c.tags.join("; "), c.first_order_at?.slice(0, 10), c.last_order_at?.slice(0, 10)];
    })]);
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`; link.click();
    URL.revokeObjectURL(url);
  }

  if (isPending) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8" aria-busy="true" aria-label="Loading customers">
        <div className="space-y-2">
          <div className="sv-skel h-4 w-28" />
          <div className="sv-skel h-8 w-44" />
        </div>
        <div className="mt-6 flex gap-2">
          <div className="sv-skel h-9 w-72 rounded-xl" />
          <div className="sv-skel h-9 w-24 rounded-xl" />
        </div>
        <div className="mt-5 space-y-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sv-skel h-16 w-full rounded-2xl" />
          ))}
        </div>
      </main>
    );
  }
  if (error) return <div role="alert" className="mx-auto max-w-xl p-10 text-center"><p className="text-red-300">{error.message}</p><Button className="mt-4" variant="outline" onClick={() => refetch()}><RefreshCw />Try again</Button></div>;
  return <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold tracking-widest text-[#8EB69B]">CUSTOMERS</p><h1 className="font-display text-3xl font-semibold text-white">Customers</h1></div><Button variant="outline" disabled={!shown.length} onClick={exportCsv}><Download />Export CSV</Button></div>
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8EB69B]" /><Input aria-label="Search customers" placeholder="Name, phone, email or tag" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by segment">{(["all", "new", "repeat", "vip", "inactive", "erased"] as const).map(s => <Button key={s} size="sm" variant={segment === s ? "default" : "ghost"} onClick={() => setSegment(s)}>{s === "all" ? "All" : SEGMENT_LABELS[s]}<span className="text-xs opacity-70">{s === "all" ? rows.length : rows.filter(c => c.segment === s).length}</span></Button>)}</div>
    </div>
    <p className="mt-2 text-xs text-[#8EB69B]">VIP: 5+ orders or ₹10,000+ spent · Repeat: 2+ orders · Inactive: no order in 90 days</p>
    {!rows.length ? (
      <div className="sv-empty-box mt-6">
        <div className="sv-empty-icon">
          <Users className="size-6" />
        </div>
        <p className="text-base font-semibold text-white">No customers yet</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#8EB69B]">
          Customer profiles, spend totals, and VIP/Repeat segments appear here automatically after their first order.
        </p>
      </div>
    )
      : !shown.length ? (
        <div className="sv-empty-box mt-6 py-8">
          <div className="sv-empty-icon !size-11">
            <Search className="size-5" />
          </div>
          <p className="text-sm font-semibold text-white">No customers match this search or segment</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => { setSearch(""); setSegment("all"); }}>Reset filters</Button>
        </div>
      )
      : <ul className="mt-4 divide-y divide-[#8EB69B]/15 overflow-hidden rounded-2xl border border-[#8EB69B]/20 bg-gradient-to-br from-[#163832]/55 to-[#0B2B26]/80 backdrop-blur-md">{shown.map(c => <li key={c.id}><button type="button" onClick={() => setSelectedId(c.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left transition-colors hover:bg-[#235347]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8EB69B]">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium text-white">{c.name}</span><span className="block text-xs text-[#8EB69B]">{c.phone ? `+91 ${c.phone}` : "—"}{c.last_order_at ? ` · last order ${new Date(c.last_order_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}` : ""}</span></span>
          <span className="text-sm text-[#8EB69B]">{c.order_count} order{c.order_count === 1 ? "" : "s"}</span>
          <span className="font-semibold text-[#DAF1DE]">{formatMoney(c.total_spent)}</span>
          <Badge variant={c.segment === "vip" ? "default" : c.segment === "erased" ? "outline" : "secondary"}>{SEGMENT_LABELS[c.segment]}</Badge>
        </button></li>)}</ul>}
    <Sheet open={!!selected} onOpenChange={open => !open && setSelectedId(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">{selected && <CustomerDetail customer={selected} onClose={() => setSelectedId(null)} />}</SheetContent>
    </Sheet>
  </main>;
}
