import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Download,
  MessageCircle,
  MoreHorizontal,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import {
  Chips,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  panel,
  Stat,
  StatusBadge,
  ToggleRow,
  type Tone,
} from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { setCustomerCodBlock } from "@/lib/commerce.functions";
import {
  deleteCustomer,
  eraseCustomer,
  getCustomerOrders,
  listCustomers,
  updateCustomer,
} from "@/lib/customers.functions";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";

type Segment = "New" | "Repeat" | "High value" | "Inactive";
type FilterSegment = "All" | Segment | "COD-blocked" | "Erased";

type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  addressText: string;
  notes: string;
  erased: boolean;
  orders: number;
  spend: number;
  since: string;
  lastOrder: string;
  tags: string[];
  segment: Segment;
  codBlocked: boolean;
};

const segments: readonly FilterSegment[] = [
  "All",
  "New",
  "Repeat",
  "High value",
  "Inactive",
  "COD-blocked",
  "Erased",
];

const segmentTone: Record<Segment, Tone> = {
  New: "neutral",
  Repeat: "good",
  "High value": "warn",
  Inactive: "neutral",
};

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function parseAddress(addr: unknown): { city: string; full: string } {
  if (!addr || typeof addr !== "object" || Array.isArray(addr)) {
    return { city: "—", full: "No address on file" };
  }
  const obj = addr as Record<string, unknown>;
  const city = typeof obj["city"] === "string" && obj["city"].trim() ? obj["city"].trim() : "—";
  const parts = [obj["line1"], obj["street"], obj["city"], obj["state"], obj["pin"], obj["pin_code"]]
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  return { city, full: parts.length ? parts.join(", ") : "No address on file" };
}

function deriveSegment(orders: number, spend: number, lastOrderAt: string | null): Segment {
  const daysSinceLast = lastOrderAt
    ? Math.floor((Date.now() - Date.parse(lastOrderAt)) / 86_400_000)
    : 0;
  if (orders >= 5 || spend >= 10000) return "High value";
  if (orders >= 1 && daysSinceLast >= 90) return "Inactive";
  if (orders >= 2) return "Repeat";
  return "New";
}

function whatsappHref(phone: string, name: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const intl = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(`Hi ${name},`)}`;
}

export const Route = createFileRoute("/_dashboard/customers")({
  head: () =>
    pageHead(
      "Customers",
      "See who buys from your store, what they spend, and manage COD controls.",
    ),
  component: Customers,
});

function Customers() {
  const { user } = useAccount();
  const qc = useQueryClient();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const enabled = Boolean(user && hasSupabaseEnv);

  const [segment, setSegment] = useState<FilterSegment>("All");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editDraft, setEditDraft] = useState({
    name: "",
    phone: "",
    email: "",
    tags: "",
    notes: "",
  });

  const customersQuery = useQuery({
    queryKey: ["customers-list"],
    queryFn: () => listCustomers(),
    enabled,
    retry: false,
  });

  const customerOrdersQuery = useQuery({
    queryKey: ["customer-orders", openId],
    queryFn: () => getCustomerOrders({ data: { id: openId! } }),
    enabled: Boolean(enabled && openId),
    retry: false,
  });

  const customers: CustomerRow[] = useMemo(() => {
    return (customersQuery.data ?? []).map((raw) => {
      const addr = parseAddress(raw.address);
      const orders = Number(raw.order_count ?? 0);
      const spend = Number(raw.total_spent ?? 0);
      return {
        id: raw.id,
        name: raw.erased_at ? "Anonymised customer" : raw.name || "Customer",
        phone: raw.phone || "—",
        email: raw.email || "—",
        city: addr.city,
        addressText: addr.full,
        notes: raw.notes || "",
        erased: Boolean(raw.erased_at),
        orders,
        spend,
        since: formatDateShort(raw.first_order_at ?? raw.created_at),
        lastOrder: formatDateShort(raw.last_order_at),
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        segment: deriveSegment(orders, spend, raw.last_order_at),
        codBlocked: Boolean(raw.cod_blocked),
      };
    });
  }, [customersQuery.data]);

  const codMutation = useMutation({
    mutationFn: ({ id, blocked }: { id: string; blocked: boolean }) =>
      setCustomerCodBlock({ data: { id, blocked } }),
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: ["customers-list"] });
      toast.success(vars.blocked ? "COD blocked for customer" : "COD re-enabled for customer");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update COD status"),
  });

  const saveMutation = useMutation({
    mutationFn: (input: {
      id: string;
      name: string;
      phone: string;
      email: string;
      tags: string[];
      notes: string;
    }) => updateCustomer({ data: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["customers-list"] });
      toast.success("Customer details saved");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save customer"),
  });

  const eraseMutation = useMutation({
    mutationFn: (id: string) => eraseCustomer({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["customers-list"] });
      setConfirmErase(false);
      toast.success("Personal details erased");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not erase details"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCustomer({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["customers-list"] });
      setOpenId(null);
      setConfirmDelete(false);
      toast.success("Customer deleted");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not delete customer"),
  });

  const openCustomerSheet = (c: CustomerRow) => {
    setOpenId(c.id);
    setEditDraft({
      name: c.name,
      phone: c.phone === "—" ? "" : c.phone,
      email: c.email === "—" ? "" : c.email,
      tags: c.tags.join(", "),
      notes: c.notes,
    });
  };

  const q = query.trim().toLowerCase();
  const rows = customers.filter((c) => {
    if (segment === "COD-blocked" && !c.codBlocked) return false;
    if (segment === "Erased" && !c.erased) return false;
    if (
      segment !== "All" &&
      segment !== "COD-blocked" &&
      segment !== "Erased" &&
      c.segment !== segment
    ) {
      return false;
    }
    if (
      q &&
      !c.name.toLowerCase().includes(q) &&
      !c.city.toLowerCase().includes(q) &&
      !c.phone.includes(q) &&
      !c.email.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const open = customers.find((c) => c.id === openId) ?? null;
  const totalCount = customers.length;
  const repeatCount = customers.filter((c) => c.orders > 1).length;
  const repeatPct = totalCount ? Math.round((repeatCount / totalCount) * 100) : 0;
  const avgLtv = totalCount
    ? Math.round(customers.reduce((s, c) => s + c.spend, 0) / totalCount)
    : 0;
  const cityCount = new Set(customers.map((c) => c.city).filter((c) => c !== "—")).size;

  const exportCsv = () => {
    const csv = [
      ["Name", "Phone", "Email", "City", "Orders", "Total Spent", "Last Order", "COD Blocked"],
      ...rows.map((c) => [
        c.name,
        c.phone,
        c.email,
        c.city,
        String(c.orders),
        String(c.spend),
        c.lastOrder,
        c.codBlocked ? "Yes" : "No",
      ]),
    ]
      .map((r) => r.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "customers.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: Column<CustomerRow>[] = [
    {
      header: "Customer",
      cell: (c) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest-soft text-xs font-semibold text-forest">
            {c.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{c.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {c.phone} · {c.email}
            </span>
          </span>
        </div>
      ),
    },
    { header: "Orders", cell: (c) => num(c.orders) },
    { header: "Total spent", cell: (c) => <span className="font-medium">{inr(c.spend)}</span> },
    { header: "Last order", cell: (c) => <span className="text-muted-foreground">{c.lastOrder}</span> },
    {
      header: "Tags & status",
      cell: (c) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge tone={segmentTone[c.segment]}>{c.segment}</StatusBadge>
          {c.tags.map((t) => (
            <span key={t} className="rounded-full bg-secondary px-2 py-0.5 text-[11px]">
              {t}
            </span>
          ))}
          {c.codBlocked ? <StatusBadge tone="bad">COD-blocked</StatusBadge> : null}
        </div>
      ),
    },
    {
      header: "Actions",
      align: "right",
      stop: true,
      cell: (c) => {
        const wa = whatsappHref(c.phone, c.name);
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Menu for ${c.name}`}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openCustomerSheet(c)}>View details</DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => codMutation.mutate({ id: c.id, blocked: !c.codBlocked })}
              >
                {c.codBlocked ? "Allow COD" : "Block COD"}
              </DropdownMenuItem>
              {wa ? (
                <DropdownMenuItem asChild>
                  <a href={wa} target="_blank" rel="noreferrer">
                    Message on WhatsApp
                  </a>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description={
          totalCount > 0
            ? `${num(totalCount)} customer${totalCount === 1 ? "" : "s"} across ${cityCount || 1} ${cityCount === 1 ? "city" : "cities"}`
            : "Customers appear automatically when they place an order."
        }
      >
        <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
          <Download className="size-4" /> Export CSV
        </Button>
      </PageHeader>

      {!user ? (
        <section className={panel}>
          <EmptyState
            icon={Users}
            title="Sign in to view customers"
            description="Customer order history, segments, and COD controls appear once signed in."
          >
            <Button asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Total customers" value={num(totalCount)} />
            <Stat label="Repeat rate" value={`${repeatPct}%`} />
            <Stat label="Avg. lifetime value" value={inr(avgLtv)} />
          </section>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Chips label="Segment" options={segments} value={segment} onChange={setSegment} />
              <p className="text-[11px] text-muted-foreground">
                High value: 5+ orders or ₹10,000+ · Repeat: 2+ orders · Inactive: 90d+
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-9 min-w-56 flex-1 items-center gap-2 rounded-lg border bg-surface px-3 focus-within:ring-2 focus-within:ring-ring/50">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  aria-label="Search customers"
                  placeholder="Search by name, phone, email or city…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              {rows.length !== totalCount ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSegment("All");
                    setQuery("");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>

          {customersQuery.isError ? (
            <ErrorState
              title="Could not load customers"
              description={
                customersQuery.error instanceof Error
                  ? customersQuery.error.message
                  : "Something went wrong while fetching customers."
              }
              onRetry={() => void customersQuery.refetch()}
            />
          ) : (
            <section className={`${panel} overflow-hidden`}>
              <DataList
                rows={rows}
                columns={columns}
                rowKey={(c) => c.id}
                onRowClick={openCustomerSheet}
                loading={customersQuery.isLoading}
                empty={
                  <EmptyState
                    icon={Users}
                    title={customers.length === 0 ? "No customers yet" : "No customers match"}
                    description={
                      customers.length === 0
                        ? "Customers appear here automatically after their first order."
                        : "Try a different segment or search term."
                    }
                  >
                    {customers.length > 0 ? (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSegment("All");
                          setQuery("");
                        }}
                      >
                        Reset filters
                      </Button>
                    ) : null}
                  </EmptyState>
                }
              />
            </section>
          )}
        </>
      )}

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  {open.name}
                  {open.codBlocked ? <StatusBadge tone="bad">COD-blocked</StatusBadge> : null}
                </SheetTitle>
                <SheetDescription>
                  {open.city} · customer since {open.since}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-5 py-5 text-sm">
                <div className="rounded-xl border p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Contact info
                  </p>
                  <p className="mt-2">{open.phone}</p>
                  <p className="break-all text-muted-foreground">{open.email}</p>
                  {whatsappHref(open.phone, open.name) ? (
                    <Button asChild size="sm" variant="outline" className="mt-3">
                      <a
                        href={whatsappHref(open.phone, open.name)!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="size-3.5" /> Message on WhatsApp
                      </a>
                    </Button>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Orders</p>
                    <p className="mt-1 text-lg font-semibold">{open.orders}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Total spent</p>
                    <p className="mt-1 text-lg font-semibold">{inr(open.spend)}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Last order</p>
                    <p className="mt-1 text-sm font-semibold">{open.lastOrder}</p>
                  </div>
                </div>

                <div className="rounded-xl border p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Order history
                  </p>
                  {customerOrdersQuery.isLoading ? (
                    <p className="mt-2 text-xs text-muted-foreground">Loading orders…</p>
                  ) : (customerOrdersQuery.data ?? []).length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">No orders recorded yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y text-xs">
                      {(customerOrdersQuery.data ?? []).map((h) => (
                        <li key={h.id} className="flex items-center justify-between py-2">
                          <span>
                            <span className="font-medium">#{h.order_number}</span> ·{" "}
                            {formatDateShort(h.created_at)}
                          </span>
                          <span className="flex items-center gap-2">
                            <StatusBadge>{h.status}</StatusBadge>
                            <span className="font-medium">{inr(Number(h.total ?? 0))}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Deliver to
                  </p>
                  <p className="mt-2 text-sm">{open.addressText}</p>
                </div>

                <form
                  className="space-y-3 rounded-xl border p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsedTags = editDraft.tags
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean);
                    saveMutation.mutate({
                      id: open.id,
                      name: editDraft.name.trim() || open.name,
                      phone: editDraft.phone.trim(),
                      email: editDraft.email.trim(),
                      tags: parsedTags,
                      notes: editDraft.notes,
                    });
                  }}
                >
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Edit customer details
                  </p>
                  <Field id="cust-edit-name" label="Full name">
                    <Input
                      id="cust-edit-name"
                      value={editDraft.name}
                      onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field id="cust-edit-phone" label="Phone">
                      <Input
                        id="cust-edit-phone"
                        value={editDraft.phone}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, phone: e.target.value }))
                        }
                      />
                    </Field>
                    <Field id="cust-edit-email" label="Email">
                      <Input
                        id="cust-edit-email"
                        type="email"
                        value={editDraft.email}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, email: e.target.value }))
                        }
                      />
                    </Field>
                  </div>
                  <Field id="cust-edit-tags" label="Tags" hint="Comma-separated">
                    <Input
                      id="cust-edit-tags"
                      value={editDraft.tags}
                      onChange={(e) => setEditDraft((prev) => ({ ...prev, tags: e.target.value }))}
                      placeholder="VIP, Festive"
                    />
                  </Field>
                  <Field id="cust-edit-notes" label="Private notes">
                    <Textarea
                      id="cust-edit-notes"
                      rows={2}
                      value={editDraft.notes}
                      onChange={(e) => setEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
                      placeholder="Internal notes about delivery or preferences…"
                    />
                  </Field>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={saveMutation.isPending}
                    className="bg-forest text-primary-foreground"
                  >
                    {saveMutation.isPending ? "Saving…" : "Save customer"}
                  </Button>
                </form>

                <div className="rounded-xl border px-4">
                  <ToggleRow
                    id="block-cod"
                    title="Block cash on delivery"
                    description="Only allow prepaid UPI or card orders at checkout."
                    checked={open.codBlocked}
                    onChange={(v) => codMutation.mutate({ id: open.id, blocked: v })}
                  />
                </div>

                <div className="space-y-2 border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => setConfirmErase(true)}
                  >
                    <ShieldAlert className="size-4" /> Erase personal details
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-4" /> Delete customer
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDestructiveDialog
        open={confirmErase}
        onOpenChange={setConfirmErase}
        title={`Erase personal details for ${open?.name ?? ""}?`}
        description="Replaces name, phone, email and address with anonymised placeholders while keeping aggregate order totals."
        confirmLabel={eraseMutation.isPending ? "Erasing…" : "Erase details"}
        onConfirm={() => {
          if (open) eraseMutation.mutate(open.id);
        }}
      />

      <ConfirmDestructiveDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete customer ${open?.name ?? ""}?`}
        description="This permanently deletes the customer profile while keeping historical order records."
        confirmLabel={deleteMutation.isPending ? "Deleting…" : "Delete customer"}
        onConfirm={() => {
          if (open) deleteMutation.mutate(open.id);
        }}
      />
    </div>
  );
}
