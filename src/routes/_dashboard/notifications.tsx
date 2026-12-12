import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, CheckCheck, RefreshCw, Send, Trash2 } from "lucide-react";
import { useState } from "react";

import { demo, EmptyState, PageHeader, panel, StatusBadge, type Tone } from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

type InboxItem = {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  detail: string;
};

type LogStatus = "Sent" | "Failed" | "Queued";
type DeliveryRow = {
  id: string;
  channel: "Email" | "WhatsApp";
  to: string;
  subject: string;
  status: LogStatus;
  attempts: number;
  nextTry?: string;
  lastError?: string;
  time: string;
};

const logTone: Record<LogStatus, Tone> = {
  Sent: "good",
  Failed: "bad",
  Queued: "warn",
};

const initialInbox: InboxItem[] = [
  {
    id: "n1",
    title: "Order #1048 placed",
    body: "Ananya Iyer · UPI payment confirmed (₹3,398)",
    time: "4 min ago",
    read: false,
    detail: "Order #1048 for Block-print Dohar was paid via UPI. Ready to confirm and pack.",
  },
  {
    id: "n2",
    title: "Low-stock alert",
    body: "Sandalwood Candle · 4 units left",
    time: "1 hr ago",
    read: false,
    detail: "Stock fell below your 10-unit threshold. Consider restocking before the weekend.",
  },
  {
    id: "n3",
    title: "Payment received",
    body: "₹18,420 settled to your bank account",
    time: "Today, 9:10am",
    read: false,
    detail: "Razorpay payout batch #PAY-8821 settled to HDFC Bank ••••4190.",
  },
  {
    id: "n4",
    title: "WhatsApp update sent",
    body: "Order confirmation delivered to customer",
    time: "Yesterday",
    read: true,
    detail: "Template order_confirmation_v1 was delivered to +91 98200 55512.",
  },
  {
    id: "n5",
    title: "Theme published",
    body: "Your storefront theme is ready",
    time: "Yesterday",
    read: true,
    detail: "Forest Calm storefront update published to fieldandhearth.storva.shop.",
  },
];

const initialLogs: DeliveryRow[] = [
  { id: "d1", channel: "WhatsApp", to: "+91 98450 12345", subject: "Order #1048 confirmation", status: "Sent", attempts: 1, time: "4 min ago" },
  { id: "d2", channel: "Email", to: "ashraf@fieldandhearth.in", subject: "New order #1048 alert", status: "Sent", attempts: 1, time: "4 min ago" },
  {
    id: "d3",
    channel: "WhatsApp",
    to: "+91 98140 77231",
    subject: "Order #1021 update",
    status: "Failed",
    attempts: 2,
    nextTry: "Retrying in 15m",
    lastError: "131026: Message undeliverable (user has not opted in)",
    time: "1 hr ago",
  },
  { id: "d4", channel: "Email", to: "ashraf@fieldandhearth.in", subject: "Daily summary", status: "Queued", attempts: 0, nextTry: "Scheduled 6:00 PM", time: "Today" },
];

const eventRows = [
  { key: "newOrder", label: "New order" },
  { key: "lowStock", label: "Low stock" },
  { key: "paymentFailed", label: "Payment failed" },
  { key: "dailySummary", label: "Daily summary" },
] as const;
type EventKey = (typeof eventRows)[number]["key"];
type ChannelKey = "email" | "whatsapp" | "inApp";

export const Route = createFileRoute("/_dashboard/notifications")({
  head: () => pageHead("Notifications", "Store inbox, delivery log and channel notification settings."),
  component: NotificationsPage,
});

function NotificationsPage() {
  const [inbox, setInbox] = useState(initialInbox);
  const [opened, setOpened] = useState<InboxItem | null>(null);
  const [logs, setLogs] = useState(initialLogs);
  const [prefs, setPrefs] = useState<Record<EventKey, Record<ChannelKey, boolean>>>({
    newOrder: { email: true, whatsapp: true, inApp: true },
    lowStock: { email: true, whatsapp: false, inApp: true },
    paymentFailed: { email: true, whatsapp: true, inApp: true },
    dailySummary: { email: true, whatsapp: false, inApp: false },
  });

  const markAllRead = () => {
    setInbox((list) => list.map((item) => ({ ...item, read: true })));
    demo("All notifications marked read");
  };

  const clearRead = () => {
    setInbox((list) => list.filter((item) => !item.read));
    demo("Cleared read notifications");
  };

  const logColumns: Column<DeliveryRow>[] = [
    { header: "Channel", cell: (r) => <StatusBadge>{r.channel}</StatusBadge> },
    {
      header: "Recipient",
      cell: (r) => (
        <div>
          <p className="font-medium">{r.to}</p>
          <p className="text-xs text-muted-foreground">{r.subject}</p>
          {r.lastError ? (
            <p className="mt-1 font-mono text-[11px] text-danger">{r.lastError}</p>
          ) : null}
        </div>
      ),
    },
    {
      header: "Status",
      cell: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={logTone[r.status]}>{r.status}</StatusBadge>
          <p className="text-[11px] text-muted-foreground">
            {r.attempts} {r.attempts === 1 ? "try" : "tries"}
            {r.nextTry ? ` · ${r.status === "Queued" ? "Waiting to retry" : r.nextTry}` : ""}
          </p>
        </div>
      ),
    },
    { header: "Time", cell: (r) => <span className="text-muted-foreground">{r.time}</span> },
    {
      header: "Action",
      align: "right",
      stop: true,
      cell: (r) =>
        r.status === "Failed" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLogs((prev) =>
                prev.map((x) => (x.id === r.id ? { ...x, status: "Sent", time: "Just now" } : x)),
              );
              demo(`Retried ${r.channel} delivery (demo)`);
            }}
          >
            <RefreshCw className="size-3.5" /> Retry
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Inbox alerts, Email/WhatsApp delivery log and per-channel preferences."
      />

      <Tabs defaultValue="inbox" className="min-w-0">
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="inbox">Inbox ({inbox.filter((i) => !i.read).length})</TabsTrigger>
            <TabsTrigger value="log">Delivery log</TabsTrigger>
            <TabsTrigger value="settings">Notification settings</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="inbox" className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={markAllRead}>
              <CheckCheck className="size-4" /> Mark all read
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={clearRead}>
              <Trash2 className="size-4" /> Clear read
            </Button>
          </div>
          <section className={panel}>
            {inbox.length === 0 ? (
              <EmptyState
                icon={Bell}
                title="Inbox is clear"
                description="New order, stock and payout alerts will appear here."
              />
            ) : (
              <ul className="divide-y">
                {inbox.map((item) => (
                  <li
                    key={item.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-4 p-5",
                      !item.read && "bg-forest-soft",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <Bell className="mt-1 size-4 shrink-0 text-forest" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{item.title}</p>
                        <p className="text-sm text-muted-foreground">{item.body}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{item.time}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setInbox((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, read: true } : x)),
                        );
                        setOpened(item);
                      }}
                    >
                      Open
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </TabsContent>

        <TabsContent value="log" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Automatic exponential retry on failed webhooks &amp; SMTP bounces.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setLogs((prev) =>
                  prev.map((x) =>
                    x.status === "Queued"
                      ? { ...x, status: "Sent", attempts: x.attempts + 1, time: "Just now" }
                      : x,
                  ),
                );
                demo("Due queued messages dispatched (demo)");
              }}
            >
              <Send className="size-3.5" /> Send due now
            </Button>
          </div>
          <section className={`${panel} overflow-hidden`}>
            <DataList
              rows={logs}
              columns={logColumns}
              rowKey={(r) => r.id}
              empty={
                <EmptyState
                  icon={Bell}
                  title="No deliveries logged"
                  description="Email and WhatsApp delivery attempts appear here."
                />
              }
            />
          </section>
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-forest-soft/50 px-4 py-3 text-xs">
            <span>Manage merchant email routing and low-stock thresholds in Store Settings.</span>
            <Button asChild size="sm" variant="outline" className="bg-surface">
              <Link to="/settings">Open Settings →</Link>
            </Button>
          </div>
          <section className={`${panel} overflow-x-auto p-5`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-3 font-medium">Event</th>
                  <th className="py-3 text-center font-medium">Email</th>
                  <th className="py-3 text-center font-medium">WhatsApp</th>
                  <th className="py-3 text-center font-medium">In-app</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {eventRows.map((ev) => (
                  <tr key={ev.key}>
                    <td className="py-4 font-medium">{ev.label}</td>
                    {(["email", "whatsapp", "inApp"] as const).map((ch) => (
                      <td key={ch} className="py-4 text-center">
                        <div className="inline-flex justify-center">
                          <Switch
                            aria-label={`${ev.label} ${ch}`}
                            checked={prefs[ev.key][ch]}
                            onCheckedChange={(v) => {
                              setPrefs((prev) => ({
                                ...prev,
                                [ev.key]: { ...prev[ev.key], [ch]: v },
                              }));
                              demo("Preference updated (demo)");
                            }}
                          />
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </TabsContent>
      </Tabs>

      <Dialog open={opened !== null} onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{opened?.title}</DialogTitle>
            <DialogDescription>{opened?.time}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{opened?.detail}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
