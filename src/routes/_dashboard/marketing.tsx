import { createFileRoute } from "@tanstack/react-router";
import { Megaphone, Plus } from "lucide-react";
import { useState } from "react";

import { Chips, demo, EmptyState, Field, PageHeader, panel, Stat, StatusBadge, ToggleRow, type Tone } from "@/components/dash";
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

// ---- Mock data -------------------------------------------------------------

const channels = ["WhatsApp", "Email", "SMS", "Instagram"] as const;
type Channel = (typeof channels)[number];
type Status = "Live" | "Paused" | "Scheduled" | "Draft";
type Campaign = { id: string; name: string; channel: Channel; status: Status; reach: number; revenue: number };

const statusTone: Record<Status, Tone> = { Live: "good", Paused: "warn", Scheduled: "neutral", Draft: "neutral" };

const initialCampaigns: Campaign[] = [
  { id: "m1", name: "Diwali gifting — 10% off", channel: "WhatsApp", status: "Live", reach: 2840, revenue: 86400 },
  { id: "m2", name: "New arrivals: block-print dohars", channel: "Instagram", status: "Live", reach: 18900, revenue: 41200 },
  { id: "m3", name: "You left something in your cart", channel: "WhatsApp", status: "Paused", reach: 412, revenue: 22750 },
  { id: "m4", name: "Year-end sale teaser", channel: "Email", status: "Scheduled", reach: 6420, revenue: 0 },
  { id: "m5", name: "Restock alert: Terracotta Planter", channel: "SMS", status: "Draft", reach: 0, revenue: 0 },
];

// ---- Page ------------------------------------------------------------------

export const Route = createFileRoute("/_dashboard/marketing")({
  head: () => pageHead("Marketing", "Reach Field & Hearth customers on WhatsApp, email, SMS and Instagram."),
  component: Marketing,
});

function Marketing() {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [channel, setChannel] = useState<"All" | Channel>("All");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", channel: "WhatsApp" as Channel, message: "" });
  const [auto, setAuto] = useState({ cart: true, review: false, cod: true });

  const rows = campaigns.filter((c) => channel === "All" || c.channel === channel);

  const toggle = (c: Campaign) => {
    const next: Status = c.status === "Live" ? "Paused" : "Live";
    setCampaigns((list) => list.map((x) => (x.id === c.id ? { ...x, status: next } : x)));
    demo(next === "Live" ? `"${c.name}" is live (demo)` : `"${c.name}" paused (demo)`);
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
          {c.status === "Live" ? "Pause" : c.status === "Paused" ? "Resume" : "Send now"}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Marketing" description="Bring customers back with messages they actually read.">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New campaign
        </Button>
      </PageHeader>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Sales from campaigns" value={inr(campaigns.reduce((s, c) => s + c.revenue, 0))} />
        <Stat label="People reached" value={num(campaigns.reduce((s, c) => s + c.reach, 0))} />
        <Stat label="Live campaigns" value={String(campaigns.filter((c) => c.status === "Live").length)} />
        <Stat label="WhatsApp read rate" value="92%" />
      </section>

      <Chips label="Filter by channel" options={["All", ...channels] as const} value={channel} onChange={setChannel} />

      <section className={`${panel} overflow-hidden`}>
        <DataList
          rows={rows}
          columns={columns}
          rowKey={(c) => c.id}
          empty={
            <EmptyState icon={Megaphone} title={`No ${channel} campaigns yet`} description="Start one to reach your customers on this channel.">
              <Button onClick={() => setCreating(true)}>New campaign</Button>
            </EmptyState>
          }
        />
      </section>

      <section className={`${panel} px-4 py-2 sm:px-6`}>
        <h2 className="pt-3 font-semibold">Automatic WhatsApp messages</h2>
        <div className="divide-y divide-border">
          <ToggleRow id="auto-cart" title="Abandoned cart reminder" description="Sent 1 hour after someone leaves without paying." checked={auto.cart} onChange={(v) => { setAuto({ ...auto, cart: v }); demo(); }} />
          <ToggleRow id="auto-cod" title="COD order confirmation" description="Ask the customer to confirm before you ship." checked={auto.cod} onChange={(v) => { setAuto({ ...auto, cod: v }); demo(); }} />
          <ToggleRow id="auto-review" title="Review request" description="Sent 3 days after delivery." checked={auto.review} onChange={(v) => { setAuto({ ...auto, review: v }); demo(); }} />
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
              setCampaigns((list) => [{ id: `m${list.length + 1}`, name: form.name.trim() || "Untitled campaign", channel: form.channel, status: "Draft", reach: 0, revenue: 0 }, ...list]);
              setForm({ name: "", channel: "WhatsApp", message: "" });
              setCreating(false);
              demo("Campaign saved as draft (demo)");
            }}
          >
            <Field id="campaign-name" label="Campaign name">
              <Input id="campaign-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Pongal offer" />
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
              <Textarea id="campaign-message" rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Namaste! Our new collection is here…" />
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
