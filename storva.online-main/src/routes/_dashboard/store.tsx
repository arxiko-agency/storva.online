import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, ExternalLink, Loader2, Paintbrush } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { toast } from "sonner";

import { ErrorState, Field, PageHeader, panel, StatusBadge, ToggleRow } from "@/components/dash";
import { DeviceToggle, StorePreview, type Device, type PreviewContent } from "@/components/store-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveStorefrontUrls } from "@/lib/domain-rules";
import { pageHead } from "@/lib/head";
import { getThemeEditor, publishTheme, saveThemeDraft } from "@/lib/theme.functions";
import { SECTION_LABELS, type Theme } from "@/lib/theme-rules";
import { cn } from "@/lib/utils";

// Quick brand-colour choices. They write to the real theme's primary colour.
const accents = [
  { name: "Forest", hex: "#0f3d2e" },
  { name: "Terracotta", hex: "#b4532a" },
  { name: "Indigo", hex: "#3730a3" },
  { name: "Charcoal", hex: "#1f2937" },
] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;

const themeEditorOptions = queryOptions({
  queryKey: ["theme-editor"],
  queryFn: () => getThemeEditor(),
});
type EditorData = Awaited<ReturnType<typeof getThemeEditor>>;

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export const Route = createFileRoute("/_dashboard/store")({
  head: () => pageHead("Online store", "Change the colours, sections and announcement on your storefront."),
  loader: ({ context }) => context.queryClient.ensureQueryData(themeEditorOptions),
  errorComponent: StoreError,
  component: OnlineStorePage,
});

function StoreError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <ErrorState
      title="Unable to load your online store"
      description={errorMessage(error, "Please try again.")}
      onRetry={() => router.invalidate()}
    />
  );
}

function OnlineStorePage() {
  const { data } = useSuspenseQuery(themeEditorOptions);
  return <OnlineStore data={data} />;
}

type Form = {
  primary: string;
  announcement: string;
  sections: Record<string, boolean>;
};

function formFromTheme(theme: Theme): Form {
  return {
    primary: theme.colors.primary,
    announcement: theme.header.announcement.enabled ? theme.header.announcement.text : "",
    sections: Object.fromEntries(theme.sections.map((s) => [s.id, s.enabled])),
  };
}

/** Applies the form on top of the real saved draft so every other design setting is preserved. */
function themeFromForm(base: Theme, form: Form): Theme {
  const text = form.announcement.trim();
  return {
    ...base,
    colors: { ...base.colors, primary: form.primary },
    header: {
      ...base.header,
      announcement: { ...base.header.announcement, enabled: text.length > 0, text },
    },
    sections: base.sections.map((s) => ({ ...s, enabled: form.sections[s.id] ?? s.enabled })),
  };
}

function OnlineStore({ data }: { data: EditorData }) {
  const cache = useQueryClient();
  const saveDraft = useServerFn(saveThemeDraft);
  const publish = useServerFn(publishTheme);

  const base = data.draft;
  const [device, setDevice] = useState<Device>("desktop");
  const [saved, setSaved] = useState<Form>(() => formFromTheme(base));
  const [form, setForm] = useState<Form>(() => formFromTheme(base));
  const [hasUnpublished, setHasUnpublished] = useState(!data.hasPublished || data.unpublishedChanges);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const colourValid = HEX.test(form.primary);
  const busy = saving || publishing;

  const slug = data.store.store_slug || "";
  const storeUrl = useMemo(() => {
    if (!slug) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return resolveStorefrontUrls({ slug, origin }).primaryUrl;
  }, [slug]);
  const storeHost = storeUrl.replace(/^https?:\/\//, "");

  const isEnabled = (type: string) => base.sections.some((s) => s.type === type && (form.sections[s.id] ?? s.enabled));
  const whatsappNumber = base.footer.socials.whatsapp;

  // The preview renders the merchant's real store name, products, hero copy and reviews.
  const content = useMemo<PreviewContent>(() => {
    const live = (type: string) => base.sections.find((s) => s.type === type && (form.sections[s.id] ?? s.enabled));
    const hero = live("hero");
    const featured = live("featured") ?? live("products");
    const review = live("testimonials")?.items.find((i) => i.body.trim());
    const pinned = featured ? data.products.filter((p) => featured.productIds.includes(p.id)) : [];
    const chosen = (pinned.length > 0 ? pinned : data.products).slice(0, 4);
    const storeName = data.store.store_name || "Your store";
    return {
      storeName,
      host: storeHost || "your-store.storva.shop",
      hero: hero ? { title: hero.title, subtitle: hero.subtitle, ctaLabel: hero.ctaLabel } : null,
      products: chosen.map((p) => ({
        id: p.id,
        name: p.title,
        price: p.price,
        imageUrl: p.image_path ? (data.images[p.image_path] ?? null) : null,
      })),
      categories: [...new Set(data.products.map((p) => p.category).filter((c): c is string => !!c))].slice(0, 4),
      testimonial: review ? { text: review.body, by: review.title || "Customer" } : null,
      footerText: base.footer.copyright || `© ${storeName}`,
    };
  }, [base, form.sections, data.products, data.images, data.store.store_name, storeHost]);

  const persist = async (mode: "draft" | "publish") => {
    if (!colourValid) {
      toast.error("Use a brand colour like #1d6b52.");
      return;
    }
    const theme = themeFromForm(base, form);
    const setBusy = mode === "draft" ? setSaving : setPublishing;
    setBusy(true);
    try {
      if (mode === "draft") {
        await saveDraft({ data: { theme } });
      } else {
        const label = `Online store update ${new Date().toLocaleDateString([], { day: "numeric", month: "short" })} ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        const res = await publish({ data: { theme, name: label.slice(0, 80) } });
        if (!res.historySaved) toast.warning("Published live, but this version could not be added to your history.");
      }
      setSaved(form);
      setHasUnpublished(mode === "draft");
      await cache.invalidateQueries({ queryKey: ["theme-editor"] });
      toast.success(mode === "draft" ? "Changes saved to your draft" : "Published to your live store");
    } catch (e) {
      toast.error(errorMessage(e, mode === "draft" ? "Could not save your changes." : "Could not publish your store."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Online store" description={slug ? storeHost : "Set your store link in Settings to go live"}>
        {storeUrl ? (
          <Button variant="outline" asChild>
            <a href={storeUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> View store
            </a>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <ExternalLink className="size-4" /> View store
          </Button>
        )}
        <Button variant="outline" disabled={busy || !dirty || !colourValid} onClick={() => persist("draft")}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : null} Save draft
        </Button>
        <Button disabled={busy || !colourValid || (!dirty && !hasUnpublished)} onClick={() => persist("publish")}>
          {publishing ? <Loader2 className="size-4 animate-spin" /> : null} Publish
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {dirty ? (
          <StatusBadge tone="warn">Unsaved changes</StatusBadge>
        ) : hasUnpublished ? (
          <StatusBadge tone="info">Saved, not published yet</StatusBadge>
        ) : (
          <StatusBadge tone="good">Live</StatusBadge>
        )}
        <Link to="/design" className="inline-flex items-center gap-1 font-medium text-forest underline-offset-4 hover:underline">
          <Paintbrush className="size-3.5" /> Open the full designer
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} p-4 sm:p-6`}>
            <h2 className="font-semibold">Brand colour</h2>
            <div role="group" aria-label="Brand colour" className="mt-4 grid grid-cols-4 gap-3">
              {accents.map((a) => {
                const active = form.primary.toLowerCase() === a.hex;
                return (
                  <button
                    key={a.name}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setForm({ ...form, primary: a.hex })}
                    className="min-w-0 rounded-lg text-center text-xs"
                  >
                    <span
                      className="flex aspect-square items-center justify-center rounded-lg text-primary-foreground"
                      style={{ backgroundColor: a.hex }}
                    >
                      {active ? <Check className="size-4" /> : null}
                    </span>
                    <span className="mt-1.5 block truncate text-muted-foreground">{a.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-center gap-2">
              <input
                type="color"
                aria-label="Custom brand colour"
                value={colourValid ? form.primary : "#0f3d2e"}
                onChange={(e) => setForm({ ...form, primary: e.target.value })}
                className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
              />
              <Input
                aria-label="Brand colour hex"
                value={form.primary}
                onChange={(e) => setForm({ ...form, primary: e.target.value.trim() })}
                maxLength={7}
                className={cn("h-9 w-28 font-mono text-xs uppercase", !colourValid && "border-danger")}
              />
              {!colourValid ? <span className="text-xs text-danger">Use a colour like #1d6b52</span> : null}
            </div>
          </section>

          <section className={`${panel} p-4 sm:p-6`}>
            <Field id="announcement" label="Announcement bar" hint="Leave empty to hide the bar.">
              <Input
                id="announcement"
                value={form.announcement}
                maxLength={140}
                onChange={(e) => setForm({ ...form, announcement: e.target.value })}
              />
            </Field>
          </section>

          <section className={`${panel} px-4 py-2 sm:px-6`}>
            <h2 className="pt-3 font-semibold">Home page sections</h2>
            {base.sections.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                Your storefront has no sections yet. Add some in the{" "}
                <Link to="/design" className="font-medium text-forest underline-offset-4 hover:underline">
                  designer
                </Link>
                .
              </p>
            ) : (
              <div className="divide-y divide-border">
                {base.sections.map((s) => (
                  <ToggleRow
                    key={s.id}
                    id={`section-${s.id}`}
                    title={s.title.trim() || SECTION_LABELS[s.type]}
                    description={SECTION_LABELS[s.type]}
                    checked={form.sections[s.id] ?? s.enabled}
                    onChange={(v) => setForm({ ...form, sections: { ...form.sections, [s.id]: v } })}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <section className={`${panel} min-w-0 self-start p-4 sm:p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Preview</h2>
            <DeviceToggle device={device} onChange={setDevice} />
          </div>
          <div className="mt-5" style={{ "--preview-accent": colourValid ? form.primary : "#0f3d2e" } as CSSProperties}>
            <StorePreview
              device={device}
              accent="bg-[var(--preview-accent)]"
              announcement={form.announcement.trim()}
              showHero={isEnabled("hero")}
              showFeatured={isEnabled("featured") || isEnabled("products")}
              showTestimonials={isEnabled("testimonials")}
              showWhatsApp={whatsappNumber.length > 0}
              content={content}
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            This preview shows your saved store name, products, section text and reviews. Edit text and products in the designer.
          </p>
        </section>
      </div>
    </div>
  );
}
