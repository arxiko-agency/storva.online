import { createFileRoute } from "@tanstack/react-router";
import { Wallet } from "lucide-react";
import { useState } from "react";

import { demo, EmptyState, Field, PageHeader, panel, Stat, StatusBadge, ToggleRow, type Tone } from "@/components/dash";
import { DataList, type Column } from "@/components/data-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr } from "@/lib/format";
import { pageHead } from "@/lib/head";

// ---- Mock data -------------------------------------------------------------

type Payout = { id: string; date: string; amount: number; orders: number; status: "Settled" | "Processing" };
const payoutTone: Record<Payout["status"], Tone> = { Settled: "good", Processing: "warn" };

const payouts: Payout[] = [
  { id: "PO-2291", date: "11 Dec 2026", amount: 18420, orders: 14, status: "Processing" },
  { id: "PO-2290", date: "10 Dec 2026", amount: 22760, orders: 19, status: "Settled" },
  { id: "PO-2289", date: "9 Dec 2026", amount: 15980, orders: 12, status: "Settled" },
  { id: "PO-2288", date: "8 Dec 2026", amount: 19340, orders: 16, status: "Settled" },
];

const methodList = [
  { key: "upi", title: "UPI", description: "Google Pay, PhonePe, Paytm and any UPI app. No fee." },
  { key: "cards", title: "Cards & netbanking (Razorpay)", description: "Credit and debit cards, netbanking, wallets. 2% per payment." },
  { key: "cod", title: "Cash on delivery", description: "Collected by the courier and paid out with your shipments." },
  { key: "emi", title: "EMI & pay later", description: "Card EMI and pay-later through Razorpay." },
] as const;
type MethodKey = (typeof methodList)[number]["key"];

// ---- Page ------------------------------------------------------------------

export const Route = createFileRoute("/_dashboard/payments")({
  head: () => pageHead("Payments", "Choose how Field & Hearth customers pay — UPI, COD and Razorpay — and track payouts."),
  component: Payments,
});

function Payments() {
  const [methods, setMethods] = useState<Record<MethodKey, boolean>>({ upi: true, cards: true, cod: true, emi: false });
  const [connected, setConnected] = useState(true);
  const [cod, setCod] = useState({ fee: "49", max: "5000" });

  const columns: Column<Payout>[] = [
    {
      header: "Payout",
      cell: (p) => (
        <span className="block min-w-0">
          <span className="block font-medium">{p.id}</span>
          <span className="block text-muted-foreground">{p.date}</span>
        </span>
      ),
    },
    { header: "Orders", cell: (p) => p.orders },
    { header: "Status", cell: (p) => <StatusBadge tone={payoutTone[p.status]}>{p.status}</StatusBadge> },
    { header: "Amount", align: "right", cell: (p) => <span className="font-medium">{inr(p.amount)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description="How customers pay you, and when the money reaches your bank.">
        <Button onClick={() => demo()}>Save changes</Button>
      </PageHeader>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Next payout" value={inr(18420)} note="Arrives tomorrow" />
        <Stat label="Settled this month" value={inr(412600)} />
        <Stat label="COD to collect" value={inr(34850)} />
        <Stat label="Payment success" value="96.4%" />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className={`${panel} min-w-0 px-4 py-2 sm:px-6`}>
          <h2 className="pt-3 font-semibold">Payment methods</h2>
          <div className="divide-y divide-border">
            {methodList.map((m) => (
              <ToggleRow
                key={m.key}
                id={`method-${m.key}`}
                title={m.title}
                description={m.description}
                checked={methods[m.key]}
                onChange={(v) => {
                  setMethods({ ...methods, [m.key]: v });
                  demo(`${m.title} ${v ? "turned on" : "turned off"} (demo)`);
                }}
              />
            ))}
          </div>
        </section>

        <div className="min-w-0 space-y-6">
          <section className={`${panel} p-4 sm:p-6`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="font-semibold">Razorpay</h2>
              <StatusBadge tone={connected ? "good" : "neutral"}>{connected ? "Connected" : "Not connected"}</StatusBadge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {connected ? "Payouts go to HDFC Bank ••4421 every working day." : "Connect Razorpay to accept cards, netbanking and UPI."}
            </p>
            <Button
              variant="outline"
              className="mt-4 w-full"
              onClick={() => {
                setConnected(!connected);
                demo(connected ? "Razorpay disconnected (demo)" : "Razorpay connected (demo)");
              }}
            >
              {connected ? "Disconnect" : "Connect Razorpay"}
            </Button>
          </section>

          <section className={`${panel} space-y-4 p-4 sm:p-6`}>
            <h2 className="font-semibold">Cash on delivery rules</h2>
            <Field id="cod-fee" label="Extra COD charge (₹)" hint="Added at checkout when a customer picks COD.">
              <Input id="cod-fee" type="number" min="0" inputMode="numeric" disabled={!methods.cod} value={cod.fee} onChange={(e) => setCod({ ...cod, fee: e.target.value })} />
            </Field>
            <Field id="cod-max" label="Largest COD order (₹)" hint={`Orders above ${inr(Number(cod.max) || 0)} must be prepaid.`}>
              <Input id="cod-max" type="number" min="0" inputMode="numeric" disabled={!methods.cod} value={cod.max} onChange={(e) => setCod({ ...cod, max: e.target.value })} />
            </Field>
          </section>
        </div>
      </div>

      <section className={`${panel} overflow-hidden`}>
        <h2 className="px-4 py-4 font-semibold sm:px-5">Recent payouts</h2>
        <div className="border-t border-border">
          <DataList
            rows={payouts}
            columns={columns}
            rowKey={(p) => p.id}
            empty={<EmptyState icon={Wallet} title="No payouts yet" description="Your first payout appears here after your first paid order." />}
          />
        </div>
      </section>
    </div>
  );
}
