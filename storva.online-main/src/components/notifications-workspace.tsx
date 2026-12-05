import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, CheckCheck, Trash2, Send, RefreshCw, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listNotifications, markNotificationsRead, clearNotifications, listDeliveries, deliverNow, retryDelivery } from "@/lib/notifications.functions";

const KIND: Record<string, string> = {
  new_order: "New order alert",
  order_status: "Customer order update",
  low_stock: "Low stock alert",
  order_cancelled: "Cancelled order",
  payment_update: "Payment update",
  subscription_expiry: "Subscription alert",
  store_activity: "Store activity",
  daily_summary: "Daily summary",
};
const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  queued: { label: "Waiting to retry", variant: "secondary" }, sending: { label: "Sending", variant: "secondary" }, sent: { label: "Sent", variant: "outline" },
  failed: { label: "Failed", variant: "destructive" }, skipped: { label: "Not sent", variant: "secondary" },
};
const when = (s: string) => new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function NotificationsWorkspace() {
  const list = useServerFn(listNotifications), mark = useServerFn(markNotificationsRead), clear = useServerFn(clearNotifications), log = useServerFn(listDeliveries), now = useServerFn(deliverNow), retry = useServerFn(retryDelivery);
  const client = useQueryClient();
  const inbox = useQuery({ queryKey: ["notifications"], queryFn: () => list() });
  const deliveries = useQuery({ queryKey: ["deliveries"], queryFn: () => log() });
  const [busy, setBusy] = useState("");
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); await Promise.all([client.invalidateQueries({ queryKey: ["notifications"] }), client.invalidateQueries({ queryKey: ["deliveries"] })]); toast.success(ok); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(""); }
  }
  return <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-medium text-primary">NOTIFICATIONS</p><h1 className="font-display text-3xl font-semibold">Notifications</h1></div><Button variant="outline" asChild><Link to="/settings">Notification settings</Link></Button></div>
    <Tabs defaultValue="inbox" className="mt-6">
      <TabsList><TabsTrigger value="inbox">Inbox</TabsTrigger><TabsTrigger value="log">Delivery log</TabsTrigger></TabsList>
      <TabsContent value="inbox" className="mt-4">
        <div className="mb-3 flex gap-2"><Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("read", () => mark({ data: {} }), "All marked as read.")}><CheckCheck />Mark all read</Button><Button size="sm" variant="ghost" disabled={!!busy} onClick={() => run("clear", () => clear(), "Read notifications cleared.")}><Trash2 />Clear read</Button></div>
        {inbox.isPending ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => <div key={i} className="sv-skel h-16 w-full rounded-2xl" />)}
          </div>
        ) : inbox.error ? <p role="alert" className="text-red-300">{inbox.error.message} <Button size="sm" variant="outline" onClick={() => inbox.refetch()}><RefreshCw />Retry</Button></p>
          : !inbox.data.length ? (
            <div className="sv-empty-box">
              <div className="sv-empty-icon">
                <Mail className="size-6" />
              </div>
              <p className="text-base font-semibold text-white">No notifications yet</p>
              <p className="mt-1 text-sm text-[#8EB69B]">New order alerts and low-stock notifications appear here automatically.</p>
            </div>
          )
          : <ul className="divide-y divide-[#8EB69B]/15 overflow-hidden rounded-2xl border border-[#8EB69B]/20 bg-gradient-to-br from-[#163832]/55 to-[#0B2B26]/80 backdrop-blur-md">{inbox.data.map(n => <li key={n.id} className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-[#235347]/35 ${n.read_at ? "" : "bg-[#235347]/45"}`}><div><p className="font-medium text-white">{n.title}</p><p className="text-sm text-[#8EB69B]">{n.body}</p></div><div className="flex items-center gap-2"><time className="text-xs text-[#8EB69B]">{when(n.created_at)}</time>{n.link && <Button size="sm" variant="ghost" asChild><Link to={n.link as "/orders"}>Open</Link></Button>}</div></li>)}</ul>}
      </TabsContent>
      <TabsContent value="log" className="mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[#8EB69B]">Emails and WhatsApp messages. Failed sends retry automatically up to 5 times; a job checks every hour.</p><Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("now", () => now(), "Queue checked.")}>{busy === "now" ? <Loader2 className="animate-spin" /> : <Send />}Send due now</Button></div>
        {deliveries.isPending ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Loading delivery log">
            {[0, 1, 2].map((i) => <div key={i} className="sv-skel h-16 w-full rounded-2xl" />)}
          </div>
        ) : deliveries.error ? <p role="alert" className="text-red-300">{deliveries.error.message} <Button size="sm" variant="outline" onClick={() => deliveries.refetch()}><RefreshCw />Retry</Button></p>
          : !deliveries.data.length ? (
            <div className="sv-empty-box">
              <div className="sv-empty-icon">
                <Send className="size-5" />
              </div>
              <p className="text-base font-semibold text-white">Nothing sent yet</p>
              <p className="mt-1 text-sm text-[#8EB69B]">Automated order confirmation emails and WhatsApp logs will show here.</p>
            </div>
          )
          : <ul className="divide-y divide-[#8EB69B]/15 overflow-hidden rounded-2xl border border-[#8EB69B]/20 bg-gradient-to-br from-[#163832]/55 to-[#0B2B26]/80 backdrop-blur-md">{deliveries.data.map(d => { const s = STATUS[d.status] ?? { label: d.status, variant: "secondary" as const }; return <li key={d.id} className="grid gap-1 px-4 py-3.5 transition-colors hover:bg-[#235347]/35 sm:grid-cols-[1fr_auto]">
              <div className="min-w-0"><p className="flex items-center gap-2 font-medium">{d.channel === "email" ? <Mail className="size-4 text-muted-foreground" /> : <MessageCircle className="size-4 text-muted-foreground" />}{KIND[d.kind] ?? d.kind}</p><p className="truncate text-sm text-muted-foreground">{d.subject}{d.recipient ? ` → ${d.recipient}` : " → you"}</p>{d.last_error && <p className="text-xs text-destructive">{d.last_error}</p>}</div>
              <div className="flex items-center gap-2 sm:justify-end"><Badge variant={s.variant}>{s.label}</Badge><span className="text-xs text-muted-foreground">{d.sent_at ? when(d.sent_at) : d.status === "queued" ? `next try ${when(d.next_attempt_at)}` : when(d.created_at)}{d.attempts > 1 ? ` · ${d.attempts} tries` : ""}</span>{(d.status === "failed" || d.status === "skipped") && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(`retry-${d.id}`, () => retry({ data: { id: d.id } }), "Retry attempted. Check the log for the result.")}>{busy === `retry-${d.id}` ? <Loader2 className="animate-spin" /> : <RefreshCw />}Retry</Button>}</div>
            </li>; })}</ul>}
      </TabsContent>
    </Tabs>
  </main>;
}
