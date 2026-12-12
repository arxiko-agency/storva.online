import { createFileRoute } from "@tanstack/react-router";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { demo, EmptyState, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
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
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";

// ---- Mock data -------------------------------------------------------------

type Zone = { name: string; areas: string; rate: number; days: string; cod: boolean };

const initialZones: Zone[] = [
  { name: "Within Bengaluru", areas: "Pincodes 560001–560110", rate: 40, days: "1–2 days", cod: true },
  { name: "South India", areas: "Karnataka, Tamil Nadu, Kerala, Andhra Pradesh, Telangana", rate: 60, days: "2–4 days", cod: true },
  { name: "Metros", areas: "Mumbai, Delhi NCR, Pune, Kolkata, Ahmedabad", rate: 80, days: "3–5 days", cod: true },
  { name: "Rest of India", areas: "All other serviceable pincodes", rate: 110, days: "5–8 days", cod: false },
];

const courierList = ["Delhivery", "Blue Dart", "DTDC", "India Post"] as const;
type Courier = (typeof courierList)[number];

// ---- Page ------------------------------------------------------------------

export const Route = createFileRoute("/_dashboard/shipping")({
  head: () => pageHead("Shipping", "Set delivery charges by zone and ship Field & Hearth orders through Shiprocket."),
  component: Shipping,
});

function Shipping() {
  const [zones, setZones] = useState(initialZones);
  const [connected, setConnected] = useState(true);
  const [couriers, setCouriers] = useState<Record<Courier, boolean>>({ Delhivery: true, "Blue Dart": true, DTDC: false, "India Post": false });
  const [freeAbove, setFreeAbove] = useState("999");
  const [pincode, setPincode] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", areas: "", rate: "" });

  const columns: Column<Zone>[] = [
    {
      header: "Zone",
      cell: (z) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{z.name}</span>
          <span className="block truncate text-muted-foreground">{z.areas}</span>
        </span>
      ),
    },
    { header: "Charge", cell: (z) => inr(z.rate) },
    { header: "Delivery time", cell: (z) => z.days },
    { header: "COD", cell: (z) => <StatusBadge tone={z.cod ? "good" : "neutral"}>{z.cod ? "Available" : "Prepaid only"}</StatusBadge> },
    {
      header: "Remove",
      align: "right",
      cell: (z) => (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Remove ${z.name}`}
          onClick={() => {
            setZones((list) => list.filter((x) => x.name !== z.name));
            demo(`${z.name} removed (demo)`);
          }}
        >
          <Trash2 className="size-4" />
        </Button>
      ),
    },
  ];

  const valid = /^\d{6}$/.test(pincode);

  return (
    <div className="space-y-6">
      <PageHeader title="Shipping" description="Where you deliver, what it costs, and who carries it.">
        <Button onClick={() => demo()}>Save changes</Button>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className={`${panel} min-w-0 overflow-hidden`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-5">
            <h2 className="font-semibold">Delivery zones</h2>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add zone
            </Button>
          </div>
          <div className="border-t border-border">
            <DataList
              rows={zones}
              columns={columns}
              rowKey={(z) => z.name}
              empty={
                <EmptyState icon={MapPin} title="No delivery zones" description="Add a zone so customers can see a delivery charge at checkout.">
                  <Button onClick={() => setAdding(true)}>Add zone</Button>
                </EmptyState>
              }
            />
          </div>
        </section>

        <div className="min-w-0 space-y-6">
          <section className={`${panel} p-4 sm:p-6`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="font-semibold">Shiprocket</h2>
              <StatusBadge tone={connected ? "good" : "neutral"}>{connected ? "Connected" : "Not connected"}</StatusBadge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {connected ? "Pickups from 14, 3rd Cross, Indiranagar, Bengaluru 560038." : "Connect Shiprocket to book pickups and print labels."}
            </p>
            <Button
              variant="outline"
              className="mt-4 w-full"
              onClick={() => {
                setConnected(!connected);
                demo(connected ? "Shiprocket disconnected (demo)" : "Shiprocket connected (demo)");
              }}
            >
              {connected ? "Disconnect" : "Connect Shiprocket"}
            </Button>
            <div className="mt-2 divide-y divide-border">
              {courierList.map((c) => (
                <ToggleRow key={c} id={`courier-${c}`} title={c} description="Offer this courier for pickups." checked={connected && couriers[c]} onChange={(v) => { setCouriers({ ...couriers, [c]: v }); demo(`${c} ${v ? "turned on" : "turned off"} (demo)`); }} />
              ))}
            </div>
          </section>

          <section className={`${panel} space-y-4 p-4 sm:p-6`}>
            <h2 className="font-semibold">Free shipping</h2>
            <Field id="free-above" label="Free delivery above (₹)" hint={`Orders of ${inr(Number(freeAbove) || 0)} or more ship free.`}>
              <Input id="free-above" type="number" min="0" inputMode="numeric" value={freeAbove} onChange={(e) => setFreeAbove(e.target.value)} />
            </Field>
          </section>

          <section className={`${panel} space-y-3 p-4 sm:p-6`}>
            <h2 className="font-semibold">Check a pincode</h2>
            <form
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setChecked(valid ? pincode : "invalid");
              }}
            >
              <Input aria-label="Pincode" inputMode="numeric" maxLength={6} placeholder="e.g. 411004" value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))} />
              <Button type="submit" variant="outline">
                Check
              </Button>
            </form>
            {checked === "invalid" ? (
              <p role="alert" className="text-sm text-destructive">
                Enter a 6-digit pincode.
              </p>
            ) : checked ? (
              <p className="text-sm text-muted-foreground">
                {checked} is serviceable · {checked.startsWith("56") ? "1–2 days, COD available" : "3–5 days, COD available"}.
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add zone</DialogTitle>
            <DialogDescription>A group of places that share one delivery charge.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const name = form.name.trim() || `Zone ${zones.length + 1}`;
              if (zones.some((z) => z.name === name)) {
                demo(`${name} already exists — pick another name`);
                return;
              }
              setZones((list) => [...list, { name, areas: form.areas.trim() || "Areas not set", rate: Number(form.rate) || 0, days: "3–5 days", cod: true }]);
              setForm({ name: "", areas: "", rate: "" });
              setAdding(false);
              demo(`${name} added (demo)`);
            }}
          >
            <Field id="zone-name" label="Zone name">
              <Input id="zone-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. North East" />
            </Field>
            <Field id="zone-areas" label="States, cities or pincodes">
              <Input id="zone-areas" value={form.areas} onChange={(e) => setForm({ ...form, areas: e.target.value })} placeholder="e.g. Assam, Meghalaya" />
            </Field>
            <Field id="zone-rate" label="Delivery charge (₹)">
              <Input id="zone-rate" type="number" min="0" inputMode="numeric" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit">Add zone</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
