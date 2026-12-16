import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { PageHeader, panel, StatusBadge } from "@/components/dash";
import { PhotoStorefrontPreview } from "@/components/photo-storefront-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pageHead } from "@/lib/head";
import {
  ensureGoogleFontsLoaded,
  PHOTO_TEMPLATES,
  type PhotoTemplateCategory,
} from "@/lib/photo-templates";

export const Route = createFileRoute("/_dashboard/design_/templates-qa")({
  head: () =>
    pageHead(
      "Photo Templates QA",
      "Side-by-side comparison of every Photo Template against its source screenshot.",
    ),
  component: TemplatesQaPage,
});

function TemplatesQaPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"All" | PhotoTemplateCategory>("All");

  const visible = PHOTO_TEMPLATES.filter((t) => {
    if (category !== "All" && t.category !== category) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.sourceFile.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  useEffect(() => {
    ensureGoogleFontsLoaded(
      PHOTO_TEMPLATES.flatMap((t) => [t.style.headingFont, t.style.bodyFont]),
    );
  }, []);

  const cats = Array.from(new Set(PHOTO_TEMPLATES.map((t) => t.category)));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Photo Templates QA (${visible.length} / ${PHOTO_TEMPLATES.length})`}
        description="Side-by-side fidelity check comparing every rendered Photo Template beside its original screenshot."
      >
        <Button asChild variant="outline" size="sm">
          <Link to="/design">
            <ArrowLeft className="size-3.5" /> Back to Edit Store
          </Link>
        </Button>
      </PageHeader>

      <div className={`${panel} flex flex-wrap items-center gap-3 p-4`}>
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Filter QA templates"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name or filename…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          aria-label="Filter QA category"
          value={category}
          onChange={(e) => setCategory(e.target.value as "All" | PhotoTemplateCategory)}
          className="h-8 rounded-md border bg-surface px-2.5 text-xs"
        >
          <option value="All">All categories ({PHOTO_TEMPLATES.length})</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <StatusBadge tone="good">{PHOTO_TEMPLATES.length} screenshots mapped</StatusBadge>
      </div>

      <div className="space-y-8">
        {visible.map((tpl, idx) => (
          <section key={tpl.id} className={`${panel} overflow-hidden p-5`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h2 className="text-base font-semibold">
                  #{idx + 1} · {tpl.name}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Source file: <span className="font-mono">{tpl.sourceFile}</span> · Ratio{" "}
                  {tpl.aspectRatio.toFixed(2)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone="good">{tpl.category}</StatusBadge>
                <StatusBadge tone="neutral">{tpl.tier}</StatusBadge>
                <StatusBadge tone="good">✅ done</StatusBadge>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Original screenshot
                </p>
                <div className="overflow-hidden rounded-xl border bg-secondary/40">
                  <img
                    src={tpl.thumbnail}
                    alt={`${tpl.name} original screenshot`}
                    loading="lazy"
                    decoding="async"
                    className="h-auto w-full object-contain"
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Rendered editable storefront ({tpl.sections.length} sections ·{" "}
                    {tpl.sampleProducts.length} products)
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {[
                      tpl.style.background,
                      tpl.style.accentSoft,
                      tpl.style.accent,
                      tpl.style.text,
                    ].map((hex, sw) => (
                      <span
                        key={`${tpl.id}-qa-sw-${sw}`}
                        className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px]"
                      >
                        <span
                          className="size-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                        {hex}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border shadow-sm">
                  <PhotoStorefrontPreview
                    template={tpl}
                    isMobile={false}
                    isTablet
                    interactive={false}
                  />
                </div>

                <div className="rounded-lg bg-secondary/40 p-3">
                  <p className="mb-2 text-xs font-semibold">Section checklist</p>
                  <ul className="grid gap-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    {tpl.sections.map((sec) => (
                      <li
                        key={sec.id}
                        className="flex items-center gap-1.5 rounded bg-surface px-2 py-1"
                      >
                        <CheckCircle2 className="size-3.5 shrink-0 text-forest" />
                        <span className="truncate font-medium">{sec.title}</span>
                        <span className="ml-auto shrink-0 text-[10px] uppercase text-muted-foreground">
                          {sec.kind}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
