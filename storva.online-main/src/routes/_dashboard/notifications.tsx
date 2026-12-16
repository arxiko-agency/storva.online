import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, CheckCheck, RefreshCw, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAccount } from "@/components/account";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  panel,
  StatusBadge,
  ToggleRow,
  type Tone,
} from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { pageHead } from "@/lib/head";
import {
  clearNotifications,
  deliverNow,
  getNotificationPrefs,
  listDeliveries,
  listNotifications,
  markNotificationsRead,
  retryDelivery,
  saveNotificationPrefs,
  type Prefs,
} from "@/lib/notifications.functions";
import { cn } from "@/lib/utils";

type InboxRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

type DeliveryRow = {
  id: string;
  channel: string;
  kind: string;
  recipient: string;
  subject: string;
  status: string;
  attempts: number;
  next_attempt_at: string | null;
  last_error: string | null;
  sent_at: string | null;
  created_at: string;
};

function deliveryTone(status: string): Tone {
  const s = status.toLowerCase();
  if (s === "sent" || s === "delivered") return "good";
  if (s === "failed" || s === "bounced") return "bad";
  return "warn";
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const DEFAULT_PREFS: Prefs = {
  orderAlerts: true,
  newOrderInApp: true,
  lowStockInApp: true,
  lowStockEmail: false,
  lowStockThreshold: 5,
  dailySummaryEmail: false,
  customerEmailUpdates: true,
  customerWhatsappUpdates: false,
};

export const Route = createFileRoute("/_dashboard/notifications")({
  head: () =>
    pageHead("Notifications", "Inbox alerts, Email/WhatsApp delivery log and notification preferences."),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { user } = useAccount();
  const qc = useQueryClient();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const enabled = Boolean(user && hasSupabaseEnv);

  const [opened, setOpened] = useState<InboxRow | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);

  const inboxQuery = useQuery({
    queryKey: ["notifications-inbox"],
    queryFn: () => listNotifications(),
    enabled,
    retry: false,
  });

  const logQuery = useQuery({
    queryKey: ["notifications-deliveries"],
    queryFn: () => listDeliveries(),
    enabled,
    retry: false,
  });

  const prefsQuery = useQuery({
    queryKey: ["notifications-prefs"],
    queryFn: () => getNotificationPrefs(),
    enabled,
    retry: false,
  });

  useEffect(() => {
    if (prefsQuery.data?.prefs) {
      setPrefs(prefsQuery.data.prefs);
    }
  }, [prefsQuery.data]);

  const markReadMutation = useMutation({
    mutationFn: (ids?: string[]) => markNotificationsRead({ data: ids ? { ids } : {} }),
    onSuccess: (_res, ids) => {
      void qc.invalidateQueries({ queryKey: ["notifications-inbox"] });
      if (!ids) toast.success("All notifications marked read");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not update notifications"),
  });

  const clearReadMutation = useMutation({
    mutationFn: () => clearNotifications(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications-inbox"] });
      toast.success("Cleared read notifications");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not clear notifications"),
  });

  const deliverNowMutation = useMutation({
    mutationFn: () => deliverNow(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications-deliveries"] });
      toast.success("Checked queued deliveries");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not dispatch deliveries"),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => retryDelivery({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications-deliveries"] });
      toast.success("Delivery retried");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not retry delivery"),
  });

  const savePrefsMutation = useMutation({
    mutationFn: (next: Prefs) => saveNotificationPrefs({ data: next }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications-prefs"] });
      toast.success("Notification preference saved");
    },
    onError: (err) => {
      if (prefsQuery.data?.prefs) setPrefs(prefsQuery.data.prefs);
      toast.error(err instanceof Error ? err.message : "Could not save preference");
    },
  });

  const inbox = (inboxQuery.data ?? []) as InboxRow[];
  const unreadCount = inbox.filter((i) => !i.read_at).length;
  const logs = (logQuery.data ?? []) as DeliveryRow[];

  const togglePref = (key: keyof Omit<Prefs, "lowStockThreshold">, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    savePrefsMutation.mutate(next);
  };

  const logColumns: Column<DeliveryRow>[] = [
    { header: "Channel", cell: (r) => <StatusBadge>{r.channel}</StatusBadge> },
    {
      header: "Recipient",
      cell: (r) => (
        <div>
          <p className="font-medium">{r.recipient}</p>
          <p className="text-xs text-muted-foreground">{r.subject}</p>
          {r.last_error ? (
            <p className="mt-1 font-mono text-[11px] text-danger">{r.last_error}</p>
          ) : null}
        </div>
      ),
    },
    {
      header: "Status",
      cell: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={deliveryTone(r.status)}>{r.status}</StatusBadge>
          <p className="text-[11px] text-muted-foreground">
            {r.attempts} {r.attempts === 1 ? "try" : "tries"}
          </p>
        </div>
      ),
    },
    {
      header: "Time",
      cell: (r) => (
        <span className="text-muted-foreground">{formatDate(r.sent_at ?? r.created_at)}</span>
      ),
    },
    {
      header: "Action",
      align: "right",
      stop: true,
      cell: (r) =>
        r.status.toLowerCase() === "failed" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={retryMutation.isPending}
            onClick={() => retryMutation.mutate(r.id)}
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
        description="Inbox alerts, Email/WhatsApp delivery log and notification preferences."
      />

      {!user ? (
        <section className={panel}>
          <EmptyState
            icon={Bell}
            title="Sign in to view notifications"
            description="Order alerts, low-stock notices, and delivery logs appear here."
          >
            <Button asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
          </EmptyState>
        </section>
      ) : (
        <Tabs defaultValue="inbox" className="min-w-0">
          <div className="no-scrollbar overflow-x-auto pb-1">
            <TabsList className="w-max">
              <TabsTrigger value="inbox">Inbox ({unreadCount})</TabsTrigger>
              <TabsTrigger value="log">Delivery log</TabsTrigger>
              <TabsTrigger value="settings">Notification settings</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="inbox" className="space-y-4">
            {inboxQuery.isError ? (
              <ErrorState
                title="Could not load notifications"
                description={
                  inboxQuery.error instanceof Error
                    ? inboxQuery.error.message
                    : "Please try again."
                }
                onRetry={() => void inboxQuery.refetch()}
              />
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={unreadCount === 0 || markReadMutation.isPending}
                onClick={() => markReadMutation.mutate(undefined)}
              >
                <CheckCheck className="size-4" /> Mark all read
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={inbox.every((i) => !i.read_at) || clearReadMutation.isPending}
                onClick={() => clearReadMutation.mutate()}
              >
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
                        !item.read_at && "bg-forest-soft",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <Bell className="mt-1 size-4 shrink-0 text-forest" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{item.title}</p>
                          <p className="text-sm text-muted-foreground">{item.body}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDate(item.created_at)}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!item.read_at) {
                            markReadMutation.mutate([item.id]);
                          }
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
                Delivery attempts for order alerts and customer emails.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={deliverNowMutation.isPending}
                onClick={() => deliverNowMutation.mutate()}
              >
                <Send className="size-3.5" /> Send due now
              </Button>
            </div>
            <section className={`${panel} overflow-hidden`}>
              <DataList
                rows={logs}
                columns={logColumns}
                rowKey={(r) => r.id}
                loading={logQuery.isLoading}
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
            <section className={`${panel} divide-y px-5`}>
              <ToggleRow
                id="notif-order-alerts"
                title="Order alerts"
                description="Send email and in-app alerts whenever a customer places an order."
                checked={prefs.orderAlerts}
                onChange={(v) => togglePref("orderAlerts", v)}
              />
              <ToggleRow
                id="notif-new-order-inapp"
                title="New order inbox alerts"
                description="Show new order events in your dashboard notifications."
                checked={prefs.newOrderInApp}
                onChange={(v) => togglePref("newOrderInApp", v)}
              />
              <ToggleRow
                id="notif-low-stock-inapp"
                title="Low-stock inbox alerts"
                description={`Warn when product inventory falls below ${prefs.lowStockThreshold} units.`}
                checked={prefs.lowStockInApp}
                onChange={(v) => togglePref("lowStockInApp", v)}
              />
              <ToggleRow
                id="notif-low-stock-email"
                title="Low-stock emails"
                description="Email inventory alerts when stock runs low."
                checked={prefs.lowStockEmail}
                onChange={(v) => togglePref("lowStockEmail", v)}
              />
              <ToggleRow
                id="notif-daily-summary"
                title="Daily summary email"
                description="Receive a daily digest of orders and revenue."
                checked={prefs.dailySummaryEmail}
                onChange={(v) => togglePref("dailySummaryEmail", v)}
              />
              <ToggleRow
                id="notif-customer-email"
                title="Customer order emails"
                description="Send confirmation and shipping emails to buyers."
                checked={prefs.customerEmailUpdates}
                onChange={(v) => togglePref("customerEmailUpdates", v)}
              />
              <ToggleRow
                id="notif-customer-whatsapp"
                title="Customer WhatsApp updates"
                description="Send automated WhatsApp status updates when configured."
                checked={prefs.customerWhatsappUpdates}
                onChange={(v) => togglePref("customerWhatsappUpdates", v)}
              />
            </section>
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={opened !== null} onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{opened?.title}</DialogTitle>
            <DialogDescription>{formatDate(opened?.created_at)}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{opened?.body}</p>
          {opened?.link ? (
            <Button asChild size="sm" className="mt-2 w-fit bg-forest text-primary-foreground">
              <Link to={opened.link} onClick={() => setOpened(null)}>
                Open details →
              </Link>
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
