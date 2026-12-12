import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { demo, EmptyState, Field, PageHeader, panel, Stat, StatusBadge, type Tone } from "@/components/dash";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { pageHead } from "@/lib/head";

type TemplateStatus = "Approved" | "Pending" | "Rejected";
type MessageStatus = "Draft" | "Delivered" | "Sent" | "Failed";

type WaTemplate = {
  id: string;
  name: string;
  language: string;
  category: string;
  status: TemplateStatus;
  body: string;
};

type WaHistory = {
  id: string;
  recipient: string;
  template: string;
  status: MessageStatus;
  time: string;
};

const templateTone: Record<TemplateStatus, Tone> = {
  Approved: "good",
  Pending: "warn",
  Rejected: "bad",
};

const msgTone: Record<MessageStatus, Tone> = {
  Draft: "warn",
  Delivered: "good",
  Sent: "info",
  Failed: "bad",
};

const initialTemplates: WaTemplate[] = [
  {
    id: "t1",
    name: "order_confirmation_v1",
    language: "English",
    category: "Utility",
    status: "Approved",
    body: "Hi {{1}}, your order {{2}} from Field & Hearth is confirmed!",
  },
  {
    id: "t2",
    name: "shipment_dispatched",
    language: "English",
    category: "Utility",
    status: "Approved",
    body: "Good news {{1}} — order {{2}} has shipped with AWB {{3}}.",
  },
  {
    id: "t3",
    name: "festive_dohar_drop",
    language: "English",
    category: "Marketing",
    status: "Pending",
    body: "Hi {{1}}, our new Block-print Dohar collection is now live.",
  },
];

const initialHistory: WaHistory[] = [
  { id: "m0", recipient: "Ananya Iyer (+91 98450 12345)", template: "order_confirmation_v1", status: "Draft", time: "Just now" },
  { id: "m1", recipient: "Ananya Iyer (+91 98450 12345)", template: "order_confirmation_v1", status: "Delivered", time: "4 min ago" },
  { id: "m2", recipient: "Rohan Mehta (+91 98200 55512)", template: "order_confirmation_v1", status: "Sent", time: "2 hrs ago" },
  { id: "m3", recipient: "Karthik Reddy (+91 90030 44190)", template: "shipment_dispatched", status: "Delivered", time: "Yesterday" },
  { id: "m4", recipient: "Vikram Joshi (+91 98140 77231)", template: "order_confirmation_v1", status: "Failed", time: "2 days ago" },
];

const callbacks = [
  { event: "message.delivered", detail: "wamid.HBgMOTE5ODQ1MDEyMzQ1 · Ananya Iyer", time: "4 min ago" },
  { event: "template.approved", detail: "shipment_dispatched approved by Meta", time: "Yesterday" },
];

export const Route = createFileRoute("/_dashboard/whatsapp")({
  head: () =>
    pageHead("WhatsApp", "WhatsApp Cloud API readiness, templates, compose drafts and delivery logs."),
  component: WhatsAppPage,
});

function WhatsAppPage() {
  const [connected, setConnected] = useState(true);
  const [checklist, setChecklist] = useState([
    { label: "Business account", ok: true },
    { label: "Phone number", ok: true },
    { label: "Catalog", ok: false },
    { label: "Webhook", ok: true },
  ]);

  const [templates, setTemplates] = useState(initialTemplates);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({
    name: "",
    language: "English",
    category: "Utility",
    body: "Hi {{1}}, thank you for shopping with Field & Hearth!",
  });

  const [draft, setDraft] = useState({
    recipient: "+91 98450 12345",
    order: "#1048 · Ananya Iyer",
    product: "Block-print Dohar",
    type: "Order update",
    message: "Hi Ananya, your Block-print Dohar (Order #1048) is packed and ready to ship.",
  });

  const [history, setHistory] = useState(initialHistory);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | MessageStatus>("All");

  const filteredHistory = history.filter(
    (h) =>
      (statusFilter === "All" || h.status === statusFilter) &&
      (!search.trim() ||
        h.recipient.toLowerCase().includes(search.toLowerCase()) ||
        h.template.toLowerCase().includes(search.toLowerCase())),
  );

  const columns: Column<WaHistory>[] = [
    { header: "Recipient", cell: (h) => <span className="font-medium">{h.recipient}</span> },
    { header: "Template", cell: (h) => <span className="font-mono text-xs">{h.template}</span> },
    { header: "Status", cell: (h) => <StatusBadge tone={msgTone[h.status]}>{h.status}</StatusBadge> },
    { header: "Time", cell: (h) => <span className="text-muted-foreground">{h.time}</span> },
    {
      header: "Action",
      align: "right",
      stop: true,
      cell: (h) =>
        h.status === "Draft" ? (
          <div className="inline-flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-7 bg-forest px-2.5 text-xs text-primary-foreground"
              onClick={() => {
                setHistory((prev) =>
                  prev.map((x) => (x.id === h.id ? { ...x, status: "Sent", time: "Just now" } : x)),
                );
                demo("Draft message sent (demo)");
              }}
            >
              <Send className="size-3" /> Send
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-danger"
              onClick={() => {
                setHistory((prev) => prev.filter((x) => x.id !== h.id));
                demo("Draft deleted");
              }}
            >
              <Trash2 className="size-3" /> Delete draft
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  const draftsCount = history.filter((h) => h.status === "Draft").length;
  const deliveredCount = history.filter((h) => h.status === "Delivered" || h.status === "Sent").length;
  const failedCount = history.filter((h) => h.status === "Failed").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Automate order confirmations, templates and customer updates."
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" /> Private store messages
        </span>
      </PageHeader>

      <section className="rounded-xl border border-forest/20 bg-forest-soft p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest text-primary-foreground">
              <MessageCircle className="size-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-foreground">Field &amp; Hearth WhatsApp Cloud</h2>
                <StatusBadge tone={connected ? "good" : "warn"}>
                  {connected ? "Connected" : "Setup pending"}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                Verified sender +91 98450 67890 · Green-tick ready · Quality rating High
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-surface"
            onClick={() => demo("Refreshed Cloud API telemetry from Meta (demo)")}
          >
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Drafts" value={String(draftsCount)} note="Ready to review or send" />
        <Stat label="Delivered / read" value={String(deliveredCount)} note="Meta delivery receipts" />
        <Stat label="Failed" value={String(failedCount)} note="Needs retry or opt-in" />
        <Stat label="Received callbacks" value={String(callbacks.length)} note="Live webhook events" />
      </section>

      <Tabs defaultValue="connection" className="min-w-0">
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="connection">Connection &amp; readiness</TabsTrigger>
            <TabsTrigger value="templates">Templates ({templates.length})</TabsTrigger>
            <TabsTrigger value="compose">Compose a draft</TabsTrigger>
            <TabsTrigger value="history">Message history</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="connection" className="space-y-6">
          <section className={`${panel} p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Meta WhatsApp Cloud readiness</h2>
                <p className="text-xs text-muted-foreground">
                  {connected ? "Connected · +91 98450 67890" : "Not connected yet"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="bg-forest text-primary-foreground"
                  onClick={() => {
                    setConnected(true);
                    setChecklist((list) => list.map((c) => ({ ...c, ok: true })));
                    demo("WhatsApp connected (demo)");
                  }}
                >
                  <MessageCircle className="size-4" /> Connect WhatsApp
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setChecklist((list) =>
                      list.map((c) => (c.label === "Catalog" ? { ...c, ok: true } : c)),
                    );
                    demo("Catalog synced (demo)");
                  }}
                >
                  Sync catalog now
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => demo("Refreshed status from Meta (demo)")}
                >
                  <RefreshCw className="size-3.5" /> Refresh from Meta
                </Button>
              </div>
            </div>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-center gap-2.5 rounded-lg border p-3 text-sm">
                  {item.ok ? (
                    <CheckCircle2 className="size-4 shrink-0 text-forest" />
                  ) : (
                    <AlertTriangle className="size-4 shrink-0 text-warning" />
                  )}
                  <span className="font-medium">{item.label}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 grid gap-3 rounded-xl border bg-secondary/20 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">WABA Business ID</dt>
                <dd className="mt-0.5 font-mono font-medium">waba_2948102914</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Phone Number ID</dt>
                <dd className="mt-0.5 font-mono font-medium">pn_10928374651</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Display number</dt>
                <dd className="mt-0.5 font-medium">+91 98450 67890</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Quality rating</dt>
                <dd className="mt-0.5 font-medium text-forest">GREEN (High)</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Messaging tier</dt>
                <dd className="mt-0.5 font-medium">1,000 / 24h</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Catalog sync ID</dt>
                <dd className="mt-0.5 font-mono font-medium">cat_8841209</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Webhook endpoint</dt>
                <dd className="mt-0.5 font-mono font-medium text-forest">Verified ✓</dd>
              </div>
            </dl>
          </section>

          <section className={`${panel} p-5`}>
            <h2 className="font-semibold">Recent callbacks</h2>
            <ul className="mt-3 divide-y text-sm">
              {callbacks.map((c, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-mono text-xs font-medium">{c.event}</p>
                    <p className="text-xs text-muted-foreground">{c.detail}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{c.time}</span>
                </li>
              ))}
            </ul>
          </section>
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              className="bg-forest text-primary-foreground"
              onClick={() => setTplOpen(true)}
            >
              <Plus className="size-4" /> New template draft
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((t) => (
              <section key={t.id} className={`${panel} p-5`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-medium">{t.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.language} · {t.category}
                    </p>
                  </div>
                  <StatusBadge tone={templateTone[t.status]}>{t.status}</StatusBadge>
                </div>
                <p className="mt-3 rounded-lg bg-secondary/60 p-3 text-xs leading-relaxed">
                  {t.body}
                </p>
              </section>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="compose">
          <section className={`${panel} max-w-2xl space-y-4 p-5`}>
            <h2 className="font-semibold">Compose a draft</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="wa-recip" label="Recipient">
                <Input
                  id="wa-recip"
                  value={draft.recipient}
                  onChange={(e) => setDraft({ ...draft, recipient: e.target.value })}
                />
              </Field>
              <Field id="wa-type" label="Message type">
                <Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v })}>
                  <SelectTrigger id="wa-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Order update">Order update</SelectItem>
                    <SelectItem value="Product showcase">Product showcase</SelectItem>
                    <SelectItem value="Payment reminder">Payment reminder</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="wa-order" label="Order">
                <Select value={draft.order} onValueChange={(v) => setDraft({ ...draft, order: v })}>
                  <SelectTrigger id="wa-order">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="#1048 · Ananya Iyer">#1048 · Ananya Iyer</SelectItem>
                    <SelectItem value="#1047 · Rohan Mehta">#1047 · Rohan Mehta</SelectItem>
                    <SelectItem value="#1046 · Fatima Sheikh">#1046 · Fatima Sheikh</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="wa-prod" label="Store product">
                <Select value={draft.product} onValueChange={(v) => setDraft({ ...draft, product: v })}>
                  <SelectTrigger id="wa-prod">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Block-print Dohar">Block-print Dohar</SelectItem>
                    <SelectItem value="Brass Diya Set">Brass Diya Set</SelectItem>
                    <SelectItem value="Mango Wood Tray">Mango Wood Tray</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field id="wa-msg" label="Message">
              <Textarea
                id="wa-msg"
                rows={4}
                value={draft.message}
                onChange={(e) => setDraft({ ...draft, message: e.target.value })}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                setHistory((prev) => [
                  {
                    id: `m-${Date.now()}`,
                    recipient: draft.recipient,
                    template: draft.type.toLowerCase().replaceAll(" ", "_"),
                    status: "Draft",
                    time: "Just now",
                  },
                  ...prev,
                ]);
                demo("Draft saved locally (demo)");
              }}
              >
                Save draft
              </Button>
              <Button
                type="button"
                className="bg-forest text-primary-foreground"
                onClick={() => {
                  setHistory((prev) => [
                    {
                      id: `m-${Date.now()}`,
                      recipient: draft.recipient,
                      template: draft.type.toLowerCase().replaceAll(" ", "_"),
                      status: "Sent",
                      time: "Just now",
                    },
                    ...prev,
                  ]);
                  demo("Message sent (demo)");
                }}
              >
                <Send className="size-4" /> Send
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-danger"
                onClick={() => {
                  setDraft({ ...draft, message: "" });
                  demo("Draft cleared");
                }}
              >
                <Trash2 className="size-4" /> Delete draft
              </Button>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="history" className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search message history"
                placeholder="Search recipient or template…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-surface pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "All" | MessageStatus)}
            >
              <SelectTrigger aria-label="Filter status" className="w-36 bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All statuses</SelectItem>
                <SelectItem value="Draft">Draft</SelectItem>
                <SelectItem value="Delivered">Delivered</SelectItem>
                <SelectItem value="Sent">Sent</SelectItem>
                <SelectItem value="Failed">Failed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <section className={`${panel} overflow-hidden`}>
            <DataList
              rows={filteredHistory}
              columns={columns}
              rowKey={(h) => h.id}
              empty={
                <EmptyState
                  icon={MessageCircle}
                  title="No messages match"
                  description="Try clearing your search or status filter."
                >
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("All");
                    }}
                  >
                    Reset filters
                  </Button>
                </EmptyState>
              }
            />
          </section>
        </TabsContent>
      </Tabs>

      <Dialog open={tplOpen} onOpenChange={setTplOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New template draft</DialogTitle>
            <DialogDescription>
              Use {"{{1}}"}, {"{{2}}"} placeholders for dynamic customer and order details.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setTemplates((prev) => [
                {
                  id: `t-${Date.now()}`,
                  name: tplForm.name.trim() || "custom_template_v1",
                  language: tplForm.language,
                  category: tplForm.category,
                  status: "Pending",
                  body: tplForm.body,
                },
                ...prev,
              ]);
              setTplOpen(false);
              demo("Template draft saved (demo)");
            }}
          >
            <Field id="tpl-name" label="Template name">
              <Input
                id="tpl-name"
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="e.g. cod_confirmation"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="tpl-lang" label="Language">
                <Select
                  value={tplForm.language}
                  onValueChange={(v) => setTplForm({ ...tplForm, language: v })}
                >
                  <SelectTrigger id="tpl-lang">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="English">English</SelectItem>
                    <SelectItem value="Hindi">Hindi</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="tpl-cat" label="Category">
                <Select
                  value={tplForm.category}
                  onValueChange={(v) => setTplForm({ ...tplForm, category: v })}
                >
                  <SelectTrigger id="tpl-cat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Utility">Utility</SelectItem>
                    <SelectItem value="Marketing">Marketing</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field id="tpl-body" label="Body">
              <Textarea
                id="tpl-body"
                rows={3}
                value={tplForm.body}
                onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTplOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-forest text-primary-foreground">
                Save template draft
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
