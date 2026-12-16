import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { toast } from "sonner";

import { EmptyState, Field, PageHeader, panel, Stat, StatusBadge, type Tone } from "@/components/dash";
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
import {
  deleteWhatsappDraft,
  getWhatsappOverview,
  saveWhatsappDraft,
  saveWhatsappTemplate,
  sendWhatsappDraft,
  syncWhatsappCatalog,
  syncWhatsappTemplates,
} from "@/lib/whatsapp.functions";
import { pageHead } from "@/lib/head";

type Purpose = "general" | "product" | "order_confirmation" | "payment_confirmation" | "order_status";

const stateTone = (s: string): Tone => {
  const k = s.toLowerCase();
  if (k === "approved" || k === "delivered" || k === "read") return "good";
  if (k === "accepted" || k === "sent") return "info";
  if (k === "failed" || k === "rejected") return "bad";
  return "warn";
};

export const Route = createFileRoute("/_dashboard/whatsapp")({
  head: () =>
    pageHead("WhatsApp", "WhatsApp Cloud API readiness, templates, compose drafts and delivery logs."),
  component: WhatsAppPage,
});

function WhatsAppPage() {
  const qc = useQueryClient();
  const overviewQuery = useQuery({
    queryKey: ["whatsapp-overview"],
    queryFn: () => getWhatsappOverview(),
    retry: false,
  });

  const [tplOpen, setTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({
    name: "",
    language: "en_US",
    category: "UTILITY" as "UTILITY" | "MARKETING" | "AUTHENTICATION",
    body: "",
  });

  const [draft, setDraft] = useState({
    recipient: "",
    orderId: "none",
    purpose: "order_status" as Purpose,
    body: "",
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["whatsapp-overview"] });

  const syncTemplatesMut = useMutation({
    mutationFn: () => syncWhatsappTemplates(),
    onSuccess: async (res) => {
      await invalidate();
      toast.success(`Synced ${res.count} templates from Meta`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not sync templates."),
  });

  const syncCatalogMut = useMutation({
    mutationFn: () => syncWhatsappCatalog(),
    onSuccess: async () => {
      await invalidate();
      toast.success("Catalog synced to WhatsApp");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not sync catalog."),
  });

  const saveDraftMut = useMutation({
    mutationFn: async (sendImmediately: boolean) => {
      const cleanRecipient = draft.recipient.replace(/\D/g, "");
      const saved = await saveWhatsappDraft({
        data: {
          recipient: cleanRecipient,
          body: draft.body,
          purpose: draft.purpose,
          orderId: draft.orderId !== "none" ? draft.orderId : null,
        },
      });
      if (sendImmediately && saved?.id) {
        await sendWhatsappDraft({ data: { id: saved.id } });
      }
      return { sendImmediately };
    },
    onSuccess: async (res) => {
      await invalidate();
      setDraft({ recipient: "", orderId: "none", purpose: "order_status", body: "" });
      toast.success(res.sendImmediately ? "Message submitted to WhatsApp" : "Draft saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save draft."),
  });

  const sendDraftMut = useMutation({
    mutationFn: (id: string) => sendWhatsappDraft({ data: { id } }),
    onSuccess: async () => {
      await invalidate();
      toast.success("Message submitted to WhatsApp");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send message."),
  });

  const deleteDraftMut = useMutation({
    mutationFn: (id: string) => deleteWhatsappDraft({ data: { id } }),
    onSuccess: async () => {
      await invalidate();
      toast.success("Draft deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete draft."),
  });

  const saveTemplateMut = useMutation({
    mutationFn: () =>
      saveWhatsappTemplate({
        data: {
          name: tplForm.name.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"),
          language: tplForm.language,
          category: tplForm.category,
          body: tplForm.body,
        },
      }),
    onSuccess: async () => {
      await invalidate();
      setTplOpen(false);
      setTplForm({ name: "", language: "en_US", category: "UTILITY", body: "" });
      toast.success("Template saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save template."),
  });

  const data = overviewQuery.data;
  const connection = data?.connection ?? null;
  const connected = Boolean(connection?.state === "active" && data?.configured);
  const messages = data?.messages ?? [];
  const templates = data?.templates ?? [];
  const deliveries = data?.deliveries ?? [];
  const orders = data?.orders ?? [];
  const products = data?.products ?? [];

  const filteredHistory = messages.filter((m) => {
    if (statusFilter !== "All" && m.state.toLowerCase() !== statusFilter.toLowerCase()) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.recipient.toLowerCase().includes(q) ||
      m.purpose.toLowerCase().includes(q) ||
      m.body.toLowerCase().includes(q)
    );
  });

  type MsgRow = (typeof messages)[number];

  const columns: Column<MsgRow>[] = [
    { header: "Recipient", cell: (h) => <span className="font-medium">+{h.recipient}</span> },
    { header: "Purpose", cell: (h) => <span className="font-mono text-xs">{h.purpose}</span> },
    {
      header: "Status",
      cell: (h) => <StatusBadge tone={stateTone(h.state)}>{h.state}</StatusBadge>,
    },
    {
      header: "Created",
      cell: (h) => (
        <span className="text-muted-foreground">
          {new Date(h.created_at).toLocaleDateString("en-IN")}
        </span>
      ),
    },
    {
      header: "Action",
      align: "right",
      stop: true,
      cell: (h) =>
        h.state === "draft" ? (
          <div className="inline-flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-7 bg-forest px-2.5 text-xs text-primary-foreground"
              disabled={sendDraftMut.isPending}
              onClick={() => sendDraftMut.mutate(h.id)}
            >
              <Send className="size-3" /> Send
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-danger"
              disabled={deleteDraftMut.isPending}
              onClick={() => deleteDraftMut.mutate(h.id)}
            >
              <Trash2 className="size-3" /> Delete
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  const draftsCount = messages.filter((m) => m.state === "draft").length;
  const deliveredCount = messages.filter((m) => ["delivered", "read", "sent", "accepted"].includes(m.state)).length;
  const failedCount = messages.filter((m) => m.state === "failed" || m.state === "unresolved").length;

  const checklist = [
    { label: "Cloud API env", ok: Boolean(data?.configured) },
    { label: "Store phone active", ok: connection?.state === "active" },
    { label: "Catalog synced", ok: Boolean(connection?.catalog_synced_at) },
    { label: "Webhook events", ok: deliveries.length > 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Connect WhatsApp Cloud API, manage message templates, and review delivery logs."
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" /> Private store messages
        </span>
      </PageHeader>

      {overviewQuery.isError ? (
        <section className={`${panel} border-red-200 bg-red-50/60 p-4 text-sm text-destructive`} role="alert">
          {overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : "Could not load WhatsApp settings."}
        </section>
      ) : null}

      <section className="rounded-xl border border-forest/20 bg-forest-soft p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest text-primary-foreground">
              <MessageCircle className="size-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-foreground">WhatsApp Cloud API</h2>
                <StatusBadge tone={connected ? "good" : "warn"}>
                  {overviewQuery.isLoading ? "Checking…" : connected ? "Connected" : "Not connected"}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                {connection?.display_phone_number
                  ? `Sender: ${connection.display_phone_number}`
                  : "Connect Meta WhatsApp Cloud credentials to start sending store messages."}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-surface"
            onClick={() => void overviewQuery.refetch()}
          >
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Drafts" value={String(draftsCount)} note="Ready to review or send" />
        <Stat label="Delivered / sent" value={String(deliveredCount)} note="Meta delivery receipts" />
        <Stat label="Failed" value={String(failedCount)} note="Needs retry or opt-in" />
        <Stat label="Webhook callbacks" value={String(deliveries.length)} note="Live webhook events" />
      </section>

      <Tabs defaultValue="connection" className="min-w-0">
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="connection">Connection &amp; readiness</TabsTrigger>
            <TabsTrigger value="templates">Templates ({templates.length})</TabsTrigger>
            <TabsTrigger value="compose">Compose draft</TabsTrigger>
            <TabsTrigger value="history">Message history</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="connection" className="space-y-6">
          <section className={`${panel} p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Meta WhatsApp Cloud readiness</h2>
                <p className="text-xs text-muted-foreground">
                  {connected && connection?.display_phone_number
                    ? `Active number: ${connection.display_phone_number}`
                    : "No active WhatsApp sender connected yet."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!connected || syncCatalogMut.isPending}
                  onClick={() => syncCatalogMut.mutate()}
                >
                  Sync catalog now
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!connected || syncTemplatesMut.isPending}
                  onClick={() => syncTemplatesMut.mutate()}
                >
                  <RefreshCw className="size-3.5" /> Sync templates from Meta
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
            <dl className="mt-5 grid gap-3 rounded-xl border bg-secondary/20 p-4 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Phone Number ID</dt>
                <dd className="mt-0.5 font-mono font-medium">
                  {connection?.phone_number_id || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Display number</dt>
                <dd className="mt-0.5 font-medium">
                  {connection?.display_phone_number || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last catalog sync</dt>
                <dd className="mt-0.5 font-medium">
                  {connection?.catalog_synced_at
                    ? new Date(connection.catalog_synced_at).toLocaleString("en-IN")
                    : "Never"}
                </dd>
              </div>
            </dl>
          </section>

          <section className={`${panel} p-5`}>
            <h2 className="font-semibold">Recent callbacks</h2>
            {deliveries.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">No webhook events recorded yet.</p>
            ) : (
              <ul className="mt-3 divide-y text-sm">
                {deliveries.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-mono text-xs font-medium">{c.event}</p>
                      {c.processing_error ? (
                        <p className="text-xs text-destructive">{c.processing_error}</p>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(c.received_at).toLocaleString("en-IN")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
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
          {templates.length === 0 ? (
            <section className={`${panel} p-6`}>
              <EmptyState
                icon={MessageCircle}
                title="No WhatsApp templates yet"
                description="Create a template draft or sync approved templates from Meta."
              >
                <Button onClick={() => setTplOpen(true)}>New template draft</Button>
              </EmptyState>
            </section>
          ) : (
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
                    <StatusBadge tone={stateTone(t.state)}>{t.state}</StatusBadge>
                  </div>
                  <p className="mt-3 rounded-lg bg-secondary/60 p-3 text-xs leading-relaxed">
                    {t.body || "Template body synced from Meta"}
                  </p>
                </section>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="compose">
          <section className={`${panel} max-w-2xl space-y-4 p-5`}>
            <h2 className="font-semibold">Compose a draft</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="wa-recip" label="Recipient phone (country code + digits)">
                <Input
                  id="wa-recip"
                  placeholder="919876543210"
                  value={draft.recipient}
                  onChange={(e) => setDraft({ ...draft, recipient: e.target.value })}
                />
              </Field>
              <Field id="wa-type" label="Purpose">
                <Select
                  value={draft.purpose}
                  onValueChange={(v) => setDraft({ ...draft, purpose: v as Purpose })}
                >
                  <SelectTrigger id="wa-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="order_status">Order status</SelectItem>
                    <SelectItem value="order_confirmation">Order confirmation</SelectItem>
                    <SelectItem value="payment_confirmation">Payment confirmation</SelectItem>
                    <SelectItem value="product">Product showcase</SelectItem>
                    <SelectItem value="general">General</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="wa-order" label="Link order (optional)">
                <Select
                  value={draft.orderId}
                  onValueChange={(v) => setDraft({ ...draft, orderId: v })}
                >
                  <SelectTrigger id="wa-order">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No order linked</SelectItem>
                    {orders.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.customer_name} · ₹{Number(o.total).toLocaleString("en-IN")} ({o.status})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="wa-prod" label="Insert product mention">
                <Select
                  value="none"
                  onValueChange={(v) => {
                    const prod = products.find((p) => p.id === v);
                    if (prod) {
                      setDraft((prev) => ({
                        ...prev,
                        body: prev.body
                          ? `${prev.body}\n${prod.title} — ₹${Number(prod.price).toLocaleString("en-IN")}`
                          : `${prod.title} — ₹${Number(prod.price).toLocaleString("en-IN")}`,
                      }));
                    }
                  }}
                >
                  <SelectTrigger id="wa-prod">
                    <SelectValue placeholder={products.length ? "Pick a product" : "No products yet"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field id="wa-msg" label="Message">
              <Textarea
                id="wa-msg"
                rows={4}
                placeholder="Write a customer message…"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saveDraftMut.isPending}
                onClick={() => saveDraftMut.mutate(false)}
              >
                Save draft
              </Button>
              <Button
                type="button"
                className="bg-forest text-primary-foreground"
                disabled={saveDraftMut.isPending}
                onClick={() => saveDraftMut.mutate(true)}
              >
                <Send className="size-4" /> Send
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-danger"
                onClick={() => setDraft({ recipient: "", orderId: "none", purpose: "order_status", body: "" })}
              >
                <Trash2 className="size-4" /> Clear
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
                placeholder="Search recipient, purpose, or body…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-surface pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Filter status" className="w-36 bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All statuses</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="delivered">Delivered</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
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
                  title="No messages yet"
                  description={
                    messages.length === 0
                      ? "Your saved drafts and sent WhatsApp messages will appear here."
                      : "Try clearing your search or status filter."
                  }
                >
                  {messages.length > 0 ? (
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
                  ) : null}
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
              saveTemplateMut.mutate();
            }}
          >
            <Field id="tpl-name" label="Template name (lowercase & underscores)">
              <Input
                id="tpl-name"
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="e.g. order_confirmed"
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
                    <SelectItem value="en_US">English (en_US)</SelectItem>
                    <SelectItem value="en_IN">English IN (en_IN)</SelectItem>
                    <SelectItem value="hi_IN">Hindi (hi_IN)</SelectItem>
                    <SelectItem value="ml_IN">Malayalam (ml_IN)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="tpl-cat" label="Category">
                <Select
                  value={tplForm.category}
                  onValueChange={(v) => setTplForm({ ...tplForm, category: v as "UTILITY" | "MARKETING" | "AUTHENTICATION" })}
                >
                  <SelectTrigger id="tpl-cat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTILITY">Utility</SelectItem>
                    <SelectItem value="MARKETING">Marketing</SelectItem>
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
              <Button
                type="submit"
                className="bg-forest text-primary-foreground"
                disabled={saveTemplateMut.isPending}
              >
                {saveTemplateMut.isPending ? "Saving…" : "Save template draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
