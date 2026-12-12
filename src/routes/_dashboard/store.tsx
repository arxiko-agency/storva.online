import { createFileRoute } from "@tanstack/react-router";
import { Check, ExternalLink } from "lucide-react";
import { useState } from "react";

import { demo, Field, PageHeader, panel, ToggleRow } from "@/components/dash";
import { DeviceToggle, StorePreview, type Device } from "@/components/store-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

// ---- Mock data -------------------------------------------------------------

const accents = [
  { name: "Forest", className: "bg-forest" },
  { name: "Terracotta", className: "bg-theme-terracotta" },
  { name: "Indigo", className: "bg-theme-indigo" },
  { name: "Charcoal", className: "bg-theme-charcoal" },
] as const;

const sectionList = [
  { key: "hero", title: "Welcome banner", description: "The large banner at the top of your home page." },
  { key: "featured", title: "Featured products", description: "Four products you pick, shown on the home page." },
  { key: "testimonials", title: "Customer reviews", description: "A review from a happy customer." },
  { key: "whatsapp", title: "WhatsApp chat button", description: "Lets shoppers message you from any page." },
] as const;
type SectionKey = (typeof sectionList)[number]["key"];

// ---- Page ------------------------------------------------------------------

export const Route = createFileRoute("/_dashboard/store")({
  head: () => pageHead("Online store", "Change the colours, sections and announcement on your Field & Hearth storefront."),
  component: OnlineStore,
});

function OnlineStore() {
  const [device, setDevice] = useState<Device>("desktop");
  const [accent, setAccent] = useState<string>(accents[0].className);
  const [announcement, setAnnouncement] = useState("Free shipping above ₹999 · COD available");
  const [sections, setSections] = useState<Record<SectionKey, boolean>>({ hero: true, featured: true, testimonials: false, whatsapp: true });

  return (
    <div className="space-y-6">
      <PageHeader title="Online store" description="fieldandhearth.storva.shop">
        <Button variant="outline" onClick={() => demo("Opening fieldandhearth.storva.shop (demo)")}>
          <ExternalLink className="size-4" /> View store
        </Button>
        <Button onClick={() => demo("Store published (demo)")}>Publish</Button>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} p-4 sm:p-6`}>
            <h2 className="font-semibold">Brand colour</h2>
            <div role="group" aria-label="Brand colour" className="mt-4 grid grid-cols-4 gap-3">
              {accents.map((a) => (
                <button
                  key={a.name}
                  type="button"
                  aria-pressed={accent === a.className}
                  onClick={() => setAccent(a.className)}
                  className="min-w-0 rounded-lg text-center text-xs"
                >
                  <span className={cn("flex aspect-square items-center justify-center rounded-lg text-primary-foreground", a.className)}>
                    {accent === a.className ? <Check className="size-4" /> : null}
                  </span>
                  <span className="mt-1.5 block truncate text-muted-foreground">{a.name}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={`${panel} p-4 sm:p-6`}>
            <Field id="announcement" label="Announcement bar" hint="Leave empty to hide the bar.">
              <Input id="announcement" value={announcement} onChange={(e) => setAnnouncement(e.target.value)} />
            </Field>
          </section>

          <section className={`${panel} px-4 py-2 sm:px-6`}>
            <h2 className="pt-3 font-semibold">Home page sections</h2>
            <div className="divide-y divide-border">
              {sectionList.map((s) => (
                <ToggleRow key={s.key} id={`section-${s.key}`} title={s.title} description={s.description} checked={sections[s.key]} onChange={(v) => setSections({ ...sections, [s.key]: v })} />
              ))}
            </div>
          </section>
        </div>

        <section className={`${panel} min-w-0 self-start p-4 sm:p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Preview</h2>
            <DeviceToggle device={device} onChange={setDevice} />
          </div>
          <div className="mt-5">
            <StorePreview
              device={device}
              accent={accent}
              announcement={announcement.trim()}
              showHero={sections.hero}
              showFeatured={sections.featured}
              showTestimonials={sections.testimonials}
              showWhatsApp={sections.whatsapp}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
