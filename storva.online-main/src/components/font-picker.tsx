import { Check, ChevronDown, Crown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { HelpTip } from "@/components/help-tip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tEditor, type EditorLocale } from "@/lib/i18n";
import {
  extractFontFamilyName,
  FONT_CATALOG,
  FONT_GROUPS,
  type FontGroup,
  type FontMeta,
} from "@/lib/plan-features";
import { cn } from "@/lib/utils";

let catalogFontsInjected = false;
const loadedSingleFonts = new Set<string>();

export function ensureSelectedFontLoaded(fontName: string) {
  if (catalogFontsInjected || typeof document === "undefined") return;
  const meta = FONT_CATALOG.find((f) => f.name.toLowerCase() === fontName.toLowerCase());
  if (!meta || loadedSingleFonts.has(meta.name)) return;
  loadedSingleFonts.add(meta.name);
  const id = `storva-font-${meta.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${meta.googleSpec}&display=swap`;
  document.head.appendChild(link);
}

export function ensureCatalogFontsLoaded() {
  if (catalogFontsInjected || typeof document === "undefined") return;
  const id = "storva-catalog-google-fonts";
  if (document.getElementById(id)) {
    catalogFontsInjected = true;
    return;
  }
  const specs = FONT_CATALOG.map((f) => `family=${f.googleSpec}`).join("&");
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${specs}&display=swap`;
  document.head.appendChild(link);
  catalogFontsInjected = true;
}

export function FontPicker({
  id,
  label,
  helperText,
  tip,
  value,
  valueFormat = "stack",
  onChange,
  plan = "Free",
  onUpgrade,
  locale = "en",
}: {
  id?: string;
  label: string;
  helperText?: string | undefined;
  tip?: string | undefined;
  value: string;
  valueFormat?: "stack" | "name";
  onChange: (nextValue: string) => void;
  plan?: "Free" | "Growth" | "Pro";
  onUpgrade?: ((feature: string) => void) | undefined;
  locale?: EditorLocale;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<"All" | FontGroup>("All");

  const currentName = extractFontFamilyName(value);
  const selectedMeta: FontMeta =
    FONT_CATALOG.find((f) => f.name.toLowerCase() === currentName.toLowerCase()) ??
    FONT_CATALOG[0]!;

  useEffect(() => {
    ensureSelectedFontLoaded(selectedMeta.name);
  }, [selectedMeta.name]);

  useEffect(() => {
    if (open) {
      ensureCatalogFontsLoaded();
    }
  }, [open]);

  const isFreePlan = plan === "Free";
  const selectedIsPremiumLocked = isFreePlan && selectedMeta.tier !== "free";

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groupsToShow = groupFilter === "All" ? FONT_GROUPS : [groupFilter];
    return groupsToShow
      .map((grp) => ({
        group: grp,
        fonts: FONT_CATALOG.filter(
          (f) =>
            f.group === grp &&
            (!q ||
              f.name.toLowerCase().includes(q) ||
              f.group.toLowerCase().includes(q)),
        ),
      }))
      .filter((g) => g.fonts.length > 0);
  }, [groupFilter, search]);

  return (
    <div className="space-y-1.5 rounded-xl border bg-surface p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <label htmlFor={fieldId} className="block text-xs font-semibold text-foreground">
              {label}
            </label>
            {tip ? <HelpTip label={label} tip={tip} className="-my-1" /> : null}
          </div>
          {helperText ? (
            <p className="text-[11px] text-muted-foreground">{helperText}</p>
          ) : null}
        </div>
        {selectedMeta.tier !== "free" ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
            <Crown className="size-2.5" /> Premium
          </span>
        ) : null}
      </div>

      <button
        id={fieldId}
        type="button"
        aria-expanded={open}
        aria-label={`${label}: ${selectedMeta.name}`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left transition-colors hover:border-foreground/30",
          open && "border-forest ring-1 ring-forest/30",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold" style={{ fontFamily: selectedMeta.stack }}>
              {selectedMeta.name}
            </span>
            <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {selectedMeta.group}
            </span>
          </div>
          <p
            className="truncate text-xs text-muted-foreground"
            style={{ fontFamily: selectedMeta.stack }}
          >
            {selectedMeta.sample}
          </p>
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {selectedIsPremiumLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-950">
          <span className="inline-flex items-center gap-1 font-medium">
            <Crown className="size-3 text-amber-700" />
            Premium – upgrade to publish
          </span>
          {onUpgrade ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 border-amber-400/70 bg-white px-2 text-[10px] font-semibold text-amber-950 hover:bg-amber-100"
              onClick={() => onUpgrade(`${selectedMeta.name} font`)}
            >
              Upgrade
            </Button>
          ) : null}
        </div>
      ) : null}

      {open ? (
        <div className="space-y-2 rounded-lg border bg-background p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={`Search ${label}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fonts…"
              className="h-8 pl-8 text-xs"
            />
          </div>

          <div
            role="group"
            aria-label="Filter font category"
            className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5"
          >
            {(["All", ...FONT_GROUPS] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={cn(
                  "min-h-11 shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition-colors sm:min-h-8",
                  groupFilter === g
                    ? "bg-forest text-primary-foreground"
                    : "bg-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                {g}
              </button>
            ))}
          </div>

          <div
            role="listbox"
            aria-label={`${label} options`}
            data-locale={locale}
            className="max-h-64 space-y-2 overflow-y-auto pr-0.5"
          >
            {filteredGroups.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No fonts match &ldquo;{search}&rdquo;
              </p>
            ) : (
              filteredGroups.map(({ group, fonts }) => (
                <div key={group} className="space-y-1">
                  <p className="sticky top-0 z-10 bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group}
                  </p>
                  {fonts.map((font) => {
                    const active = font.name.toLowerCase() === selectedMeta.name.toLowerCase();
                    const isPaidFont = font.tier !== "free";
                    return (
                      <button
                        key={font.name}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(valueFormat === "name" ? font.name : font.stack);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                          active
                            ? "border-forest bg-forest-soft/50"
                            : "border-transparent bg-surface hover:border-border hover:bg-secondary/40",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="truncate text-xs font-semibold text-foreground"
                              style={{ fontFamily: font.stack }}
                            >
                              {font.name}
                            </span>
                            {isPaidFont ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-900">
                                <Crown className="size-2.5" /> Premium
                              </span>
                            ) : null}
                          </div>
                          <p
                            className="truncate text-xs text-muted-foreground"
                            style={{ fontFamily: font.stack }}
                          >
                            {font.sample}
                          </p>
                        </div>
                        {active ? (
                          <Check className="size-4 shrink-0 text-forest" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
