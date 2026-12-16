import { createFileRoute, Link } from "@tanstack/react-router";
import { Megaphone, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, EmptyState, Field, PageHeader, panel, Stat, StatusBadge, ToggleRow, type Tone } from "@/components/dash";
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
import { Textarea } from "@/components/ui/textarea";
import { inr, num } from "@/lib/format";
import { pageHead } from "@/lib/head";

const channels = ["WhatsApp", "Email", "SMS", "Instagram"] as const;
type Channel = (typeof channels)[number];
type Status = "Live" | "Paused" | "Scheduled" | "Draft";
type Campaign = { id: string; name: string; channel: Channel; status: Status; reach: number; revenue: number };

const statusTone: Record<Status, Tone> = { Live: "good", Paused: "warn", Scheduled: "neutral", Draft: "neutral" };

export const Route = createFileRoute("/_dashboard/marketing")({
  head: () => pageHead("Marketing", "Reach your customers on WhatsApp, email, SMS and Instagram."),
  component: Marketing,
});

function Marketing() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [channel, setChannel] = useState<"All" | Channel>("All");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", channel: "WhatsApp" as Channel, message: "" });
  const [auto, setAuto] = useState({ cart: false, review: false, cod: false });

  const rows = campaigns.filter((c) => channel === "All" || c.channel === channel);

  const toggle = (c: Campaign) => {
    const next: Status = c.status === "Live" ? "Paused" : "Live";
    setCampaigns((list) => list.map((x) => (x.id === c.id ? { ...x, status: next } : x)));
    toast.info(next === "Live" ? `"${c.name}" marked active` : `"${c.name}" paused`);
  };

  const columns: Column<Campaign>[] = [
    {
      header: "Campaign",
      cell: (c) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{c.name}</span>
          <span className="block text-muted-foreground">{c.channel}</span>
        </span>
      ),
    },
    { header: "Status", cell: (c) => <StatusBadge tone={statusTone[c.status]}>{c.status}</StatusBadge> },
    { header: "Reached", cell: (c) => (c.reach ? num(c.reach) : "—") },
    { header: "Sales", cell: (c) => (c.revenue ? inr(c.revenue) : "—") },
    {
      header: "Action",
      align: "right",
      cell: (c) => (
        <Button size="sm" variant="outline" onClick={() => toggle(c)}>
          {c.status === "Live" ? "Pause" : c.status === "Paused" ? "Resume" : "Activate"}
        </Button>
      ),
    },
  ];

  const totalRevenue = campaigns.reduce((s, c) => s + c.revenue, 0);
  const totalReach = campaigns.reduce((s, c) => s + c.reach, 0);
  const liveCount = campaigns.filter((c) => c.status === "Live").length;

  return (
    <div className="space-y-6">
      <PageHeader title="Marketing" description="Bring customers back with timely updates and campaigns.">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New campaign
        </Button>
      </PageHeader>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Sales from campaigns" value={inr(totalRevenue)} />
        <Stat label="People reached" value={num(totalReach)} />
        <Stat label="Live campaigns" value={String(liveCount)} />
        <Stat label="WhatsApp read rate" value="—" note="Requires WhatsApp Cloud" />
      </section>

      <Chips label="Filter by channel" options={["All", ...channels] as const} value={channel} onChange={setChannel} />

      <section className={`${panel} overflow-hidden`}>
        <DataList
          rows={rows}
          columns={columns}
          rowKey={(c) => c.id}
          empty={
            <EmptyState
              icon={Megaphone}
              title={channel === "All" ? "No campaigns yet" : `No ${channel} campaigns yet`}
              description="Start a campaign draft or connect WhatsApp Cloud to message customers."
            >
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setCreating(true)}>New campaign</Button>
                <Button asChild variant="outline">
                  <Link to="/whatsapp">Open WhatsApp</Link>
                </Button>
              </div>
            </EmptyState>
          }
        />
      </section>

      <section className={`${panel} px-4 py-2 sm:px-6`}>
        <h2 className="pt-3 font-semibold">Automatic WhatsApp messages</h2>
        <div className="divide-y divide-border">
          <ToggleRow
            id="auto-cart"
            title="Abandoned cart reminder"
            description="Sent 1 hour after someone leaves without paying."
            checked={auto.cart}
            onChange={(v) => {
              setAuto({ ...auto, cart: v });
              toast.info("Connect WhatsApp Cloud API to send automatic reminders.");
            }}
          />
          <ToggleRow
            id="auto-cod"
            title="COD order confirmation"
            description="Ask the customer to confirm before you ship."
            checked={auto.cod}
            onChange={(v) => {
              setAuto({ ...auto, cod: v });
              toast.info("Connect WhatsApp Cloud API to send automatic confirmations.");
            }}
          />
          <ToggleRow
            id="auto-review"
            title="Review request"
            description="Sent 3 days after delivery."
            checked={auto.review}
            onChange={(v) => {
              setAuto({ ...auto, review: v });
              toast.info("Connect WhatsApp Cloud API to send review requests.");
            }}
          />
        </div>
      </section>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New campaign</DialogTitle>
            <DialogDescription>It is saved as a draft until you send it.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setCampaigns((list) => [
                {
                  id: `m${list.length + 1}`,
                  name: form.name.trim() || "Untitled campaign",
                  channel: form.channel,
                  status: "Draft",
                  reach: 0,
                  revenue: 0,
                },
                ...list,
              ]);
              setForm({ name: "", channel: "WhatsApp", message: "" });
              setCreating(false);
              toast.success("Campaign draft saved");
            }}
          >
            <Field id="campaign-name" label="Campaign name">
              <Input id="campaign-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Weekend sale" />
            </Field>
            <Field id="campaign-channel" label="Channel">
              <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v as Channel })}>
                <SelectTrigger id="campaign-channel" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {channels.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="campaign-message" label="Message">
              <Textarea id="campaign-message" rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Write your customer message…" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit">Save draft</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
