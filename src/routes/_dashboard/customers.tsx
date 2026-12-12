import { createFileRoute } from "@tanstack/react-router";
import {
  Download,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";

import {
  Chips,
  demo,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";

type Segment = "New" | "Repeat" | "High value" | "Inactive";
type FilterSegment = "All" | Segment | "COD-blocked" | "Erased";
type OrderHistoryItem = { id: string; date: string; total: number; status: string };
type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  notes: string;
  erased?: boolean;
  orders: number;
  spend: number;
  since: string;
  lastOrder: string;
  tags: string[];
  segment: Segment;
  codBlocked: boolean;
  history: OrderHistoryItem[];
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

const initialCustomers: Customer[] = [
  {
    id: "c1",
    name: "Ananya Iyer",
    phone: "+91 98450 12345",
    email: "ananya.iyer@gmail.com",
    city: "Bengaluru",
    address: "14, 3rd Cross, Indiranagar, Bengaluru, Karnataka 560038",
    notes: "Prefers evening deliveries and gift-wrapped packaging.",
    orders: 12,
    spend: 28640,
    since: "Jan 2025",
    lastOrder: "4 min ago",
    tags: ["VIP", "Festive"],
    segment: "High value",
    codBlocked: false,
    history: [
      { id: "#1048", date: "11 Dec", total: 3398, status: "Paid" },
      { id: "#1032", date: "24 Nov", total: 4998, status: "Delivered" },
    ],
  },
  {
    id: "c2",
    name: "Rohan Mehta",
    phone: "+91 98200 55512",
    email: "rohan.mehta@outlook.com",
    city: "Mumbai",
    address: "204 Sea Breeze, Bandra West, Mumbai, Maharashtra 400050",
    notes: "Checks UPI confirmation before COD.",
    orders: 4,
    spend: 6180,
    since: "Jun 2026",
    lastOrder: "2 hrs ago",
    tags: ["COD"],
    segment: "Repeat",
    codBlocked: false,
    history: [{ id: "#1047", date: "11 Dec", total: 1299, status: "Pending" }],
  },
  {
    id: "c3",
    name: "Fatima Sheikh",
    phone: "+91 99000 31876",
    email: "fatima.s@gmail.com",
    city: "Hyderabad",
    address: "8-2-293, Jubilee Hills, Hyderabad, Telangana 500033",
    notes: "Frequent buyer of home fragrance bundles.",
    orders: 7,
    spend: 11420,
    since: "Mar 2026",
    lastOrder: "Yesterday",
    tags: ["Home scent"],
    segment: "Repeat",
    codBlocked: false,
    history: [{ id: "#1046", date: "10 Dec", total: 1098, status: "Confirmed" }],
  },
  {
    id: "c4",
    name: "Karthik Reddy",
    phone: "+91 90030 44190",
    email: "karthik.r@yahoo.in",
    city: "Chennai",
    address: "22 Cathedral Road, Gopalapuram, Chennai, Tamil Nadu 600086",
    notes: "",
    orders: 1,
    spend: 749,
    since: "Dec 2026",
    lastOrder: "3 days ago",
    tags: ["First order"],
    segment: "New",
    codBlocked: false,
    history: [{ id: "#1045", date: "08 Dec", total: 749, status: "Delivered" }],
  },
  {
    id: "c5",
    name: "Vikram Joshi",
    phone: "+91 98140 77231",
    email: "vikram.j@gmail.com",
    city: "Jaipur",
    address: "19 MI Road, C-Scheme, Jaipur, Rajasthan 302001",
    notes: "2 RTO incidents — COD disabled.",
    orders: 3,
    spend: 3200,
    since: "Oct 2026",
    lastOrder: "5 days ago",
    tags: ["RTO risk"],
    segment: "Repeat",
    codBlocked: true,
    history: [{ id: "#1021", date: "06 Dec", total: 1200, status: "Cancelled" }],
  },
  {
    id: "c6",
    name: "Arjun Nair",
    phone: "+91 94470 60218",
    email: "arjun.nair@gmail.com",
    city: "Kochi",
    address: "41 Marine Drive, Ernakulam, Kochi, Kerala 682031",
    notes: "Wholesale-sized gift orders during Onam.",
    orders: 9,
    spend: 21350,
    since: "Aug 2025",
    lastOrder: "1 week ago",
    tags: ["VIP"],
    segment: "High value",
    codBlocked: false,
    history: [{ id: "#1018", date: "03 Dec", total: 2499, status: "Delivered" }],
  },
  {
    id: "c7",
    name: "Meera Subramanian",
    phone: "+91 98401 22890",
    email: "meera.sub@gmail.com",
    city: "Coimbatore",
    address: "12 Race Course Rd, Coimbatore, Tamil Nadu 641018",
    notes: "Last ordered 104 days ago.",
    orders: 2,
    spend: 3180,
    since: "Apr 2025",
    lastOrder: "104 days ago",
    tags: ["Win-back"],
    segment: "Inactive",
    codBlocked: false,
    history: [{ id: "#0912", date: "28 Aug", total: 1590, status: "Delivered" }],
  },
];

export const Route = createFileRoute("/_dashboard/customers")({
  head: () =>
    pageHead(
      "Customers",
      "See who buys from Field & Hearth, what they spend, and manage COD controls.",
    ),
  component: Customers,
});

function Customers() {
  const [customers, setCustomers] = useState(initialCustomers);
  const [segment, setSegment] = useState<FilterSegment>("All");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", city: "" });
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewState, setViewState] = useState<"Default" | "Loading" | "Empty" | "Error">("Default");
  const [editDraft, setEditDraft] = useState({
    name: "",
    phone: "",
    email: "",
    tags: "",
    notes: "",
  });

  const openCustomerSheet = (c: Customer) => {
    setOpenId(c.id);
    setEditDraft({
      name: c.name,
      phone: c.phone,
      email: c.email,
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

  const toggleCodBlock = (id: string, blocked: boolean) => {
    setCustomers((list) => list.map((c) => (c.id === id ? { ...c, codBlocked: blocked } : c)));
    demo(blocked ? "COD blocked for customer (demo)" : "COD re-enabled (demo)");
  };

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

  const columns: Column<Customer>[] = [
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
      cell: (c) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Menu for ${c.name}`}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => openCustomerSheet(c)}>View details</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleCodBlock(c.id, !c.codBlocked)}>
              {c.codBlocked ? "Allow COD" : "Block COD"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => demo(`WhatsApp opened for ${c.name} (demo)`)}>
              Message on WhatsApp
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description={`${num(totalCount)} customers across ${new Set(customers.map((c) => c.city)).size} cities · Demo data`}
      >
        <Button variant="outline" onClick={exportCsv}>
          <Download className="size-4" /> Export CSV
        </Button>
        <Button onClick={() => setAdding(true)} className="bg-forest text-primary-foreground">
          <Plus className="size-4" /> Add customer
        </Button>
        <Select
          value={viewState}
          onValueChange={(v) => setViewState(v as "Default" | "Loading" | "Empty" | "Error")}
        >
          <SelectTrigger aria-label="List preview state" className="w-28 bg-surface text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["Default", "Loading", "Empty", "Error"] as const).map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Total customers" value={num(totalCount)} />
        <Stat label="Repeat rate" value={`${repeatPct}%`} />
        <Stat label="Avg. lifetime value" value={inr(avgLtv)} />
      </section>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Chips label="Segment" options={segments} value={segment} onChange={setSegment} />
          <p className="text-[11px] text-muted-foreground">
            VIP: 5+ orders or ₹10,000+ · Repeat: 2+ orders · Inactive: 90d+
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search customers"
              placeholder="Search by name, phone, email or city…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="bg-surface pl-9"
            />
          </div>
          {(segment !== "All" || query !== "") && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSegment("All");
                setQuery("");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>
      </div>

      {viewState === "Loading" ? (
        <div className={`${panel} space-y-3 p-5`}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : viewState === "Error" ? (
        <ErrorState
          title="Unable to load customers"
          description="We couldn't fetch your customer directory."
          onRetry={() => setViewState("Default")}
        />
      ) : (
        <section className={`${panel} overflow-hidden`}>
          <DataList
            rows={viewState === "Empty" ? [] : rows}
            columns={columns}
            rowKey={(c) => c.id}
            rowLabel={(c) => `Open ${c.name}`}
            onRowClick={openCustomerSheet}
            empty={
              <EmptyState
                icon={Users}
                title={viewState === "Empty" || customers.length === 0 ? "No customers yet" : "No customers match"}
                description={
                  viewState === "Empty" || customers.length === 0
                    ? "Customers appear here automatically after their first order."
                    : "Try a different segment or search term."
                }
              >
                <Button
                  variant="outline"
                  onClick={() => {
                    setSegment("All");
                    setQuery("");
                    setViewState("Default");
                  }}
                >
                  Reset filters
                </Button>
              </EmptyState>
            }
          />
        </section>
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
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => demo(`WhatsApp chat opened with ${open.name} (demo)`)}
                  >
                    <MessageCircle className="size-3.5" /> Message on WhatsApp
                  </Button>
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
                  {open.history.length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">No orders recorded yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y text-xs">
                      {open.history.map((h) => (
                        <li key={h.id} className="flex items-center justify-between py-2">
                          <span>
                            <span className="font-medium">{h.id}</span> · {h.date}
                          </span>
                          <span className="flex items-center gap-2">
                            <StatusBadge>{h.status}</StatusBadge>
                            <span className="font-medium">{inr(h.total)}</span>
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
                  <p className="mt-2 text-sm">{open.address}</p>
                </div>

                <form
                  className="space-y-3 rounded-xl border p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsedTags = editDraft.tags
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean);
                    setCustomers((list) =>
                      list.map((c) =>
                        c.id === open.id
                          ? {
                              ...c,
                              name: editDraft.name.trim() || c.name,
                              phone: editDraft.phone.trim() || c.phone,
                              email: editDraft.email.trim() || c.email,
                              tags: parsedTags,
                              notes: editDraft.notes,
                            }
                          : c,
                      ),
                    );
                    demo("Customer details saved (demo)");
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
                  <Button type="submit" size="sm" className="bg-forest text-primary-foreground">
                    Save customer
                  </Button>
                </form>

                <div className="rounded-xl border px-4">
                  <ToggleRow
                    id="block-cod"
                    title="Block cash on delivery"
                    description="Only allow prepaid UPI or card orders at checkout."
                    checked={open.codBlocked}
                    onChange={(v) => toggleCodBlock(open.id, v)}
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
        confirmLabel="Erase details"
        onConfirm={() => {
          if (!open) return;
          setCustomers((list) =>
            list.map((c) =>
              c.id === open.id
                ? {
                    ...c,
                    name: "Anonymised customer",
                    phone: "—",
                    email: "erased@redacted.local",
                    city: "—",
                    address: "—",
                    notes: "",
                    erased: true,
                  }
                : c,
            ),
          );
          setConfirmErase(false);
          demo("Personal details erased (demo)");
        }}
      />

      <ConfirmDestructiveDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete customer ${open?.name ?? ""}?`}
        description="This permanently removes the customer profile from your demo list."
        confirmLabel="Delete customer"
        onConfirm={() => {
          if (!open) return;
          setCustomers((list) => list.filter((c) => c.id !== open.id));
          setOpenId(null);
          setConfirmDelete(false);
          demo("Customer deleted (demo)");
        }}
      />

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add customer</DialogTitle>
            <DialogDescription>Save someone who ordered over phone or WhatsApp.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const name = form.name.trim() || "New customer";
              setCustomers((list) => [
                {
                  id: `c${Date.now()}`,
                  name,
                  phone: form.phone.trim() || "+91 90000 00000",
                  email: "—",
                  city: form.city.trim() || "—",
                  address: form.city.trim() || "India",
                  notes: "",
                  orders: 0,
                  spend: 0,
                  since: "Dec 2026",
                  lastOrder: "Just now",
                  tags: ["New"],
                  segment: "New",
                  codBlocked: false,
                  history: [],
                },
                ...list,
              ]);
              setForm({ name: "", phone: "", city: "" });
              setAdding(false);
              demo(`${name} added (demo)`);
            }}
          >
            <Field id="customer-name" label="Name">
              <Input
                id="customer-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Neha Gupta"
              />
            </Field>
            <Field id="customer-phone" label="Mobile number">
              <Input
                id="customer-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98XXX XXXXX"
              />
            </Field>
            <Field id="customer-city" label="City">
              <Input
                id="customer-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="e.g. Jaipur"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-forest text-primary-foreground">
                Add customer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
