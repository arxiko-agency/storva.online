import { AlertTriangle, Sparkles } from "lucide-react";
import { useState } from "react";

import { HelpTip } from "@/components/help-tip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { tEditor, type EditorLocale, type I18nKey } from "@/lib/i18n";
import {
  matchingSizePreset,
  STYLE_COLOR_PRESETS,
  TEXT_SIZE_PRESETS,
  TITLE_SIZE_PRESETS,
  type FontSizePresetKey,
  type StyleColorPreset,
} from "@/lib/plan-features";
import { contrastRatio, readableHeroHeadingColor } from "@/lib/theme-rules";
import { cn } from "@/lib/utils";

export type StyleFocusTarget = "accent" | "hero" | "background" | "surface" | "text" | null;

export type StyleColorValues = {
  accent: string;
  accentSoft: string;
  background: string;
  surface: string;
  text: string;
  muted?: string | undefined;
};

function SizeControlRow({
  label,
  helperText,
  tip,
  valuePx,
  minPx,
  maxPx,
  presets,
  locale,
  onChange,
}: {
  label: string;
  helperText: string;
  tip: string;
  valuePx: number;
  minPx: number;
  maxPx: number;
  presets: Record<FontSizePresetKey, { label: string; px: number }>;
  locale: EditorLocale;
  onChange: (nextPx: number) => void;
}) {
  const matched = matchingSizePreset(valuePx, presets);
  const [showCustomSlider, setShowCustomSlider] = useState(matched === "custom");

  const labelKeyMap: Record<FontSizePresetKey, I18nKey> = {
    small: "sizeSmall",
    medium: "sizeMedium",
    large: "sizeLarge",
    xlarge: "sizeXlarge",
  };

  return (
    <div className="space-y-2 rounded-xl border bg-surface p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1">
            <p className="text-xs font-semibold text-foreground">{label}</p>
            <HelpTip label={label} tip={tip} className="-my-1" />
          </div>
          <p className="text-[11px] text-muted-foreground">{helperText}</p>
        </div>
        <span className="shrink-0 rounded-md bg-secondary px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
          {valuePx}px
        </span>
      </div>

      <div
        role="group"
        aria-label={`${label} presets`}
        className="grid grid-cols-4 gap-1 rounded-lg bg-secondary p-1"
      >
        {(["small", "medium", "large", "xlarge"] as const).map((k) => {
          const item = presets[k];
          const active = !showCustomSlider && matched === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                setShowCustomSlider(false);
                onChange(item.px);
              }}
              className={cn(
                "min-h-11 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors sm:min-h-9",
                active
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tEditor(locale, labelKeyMap[k])}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowCustomSlider((v) => !v)}
          className={cn(
            "min-h-11 text-[11px] font-medium underline-offset-2 hover:underline sm:min-h-8",
            showCustomSlider || matched === "custom" ? "text-forest" : "text-muted-foreground",
          )}
        >
          {showCustomSlider
            ? tEditor(locale, "hideCustomSlider")
            : tEditor(locale, "customSizeSlider")}
        </button>
        <span className="text-[10px] text-muted-foreground">
          {minPx}px – {maxPx}px
        </span>
      </div>

      {showCustomSlider || matched === "custom" ? (
        <div className="py-2">
          <Slider
            aria-label={`${label} custom pixels`}
            min={minPx}
            max={maxPx}
            step={1}
            value={[valuePx]}
            onValueChange={([v]) => onChange(v ?? valuePx)}
          />
        </div>
      ) : null}
    </div>
  );
}

export function FontSizeControls({
  titleSizePx,
  textSizePx,
  onTitleSizeChange,
  onTextSizeChange,
  locale = "en",
}: {
  titleSizePx: number;
  textSizePx: number;
  onTitleSizeChange: (px: number) => void;
  onTextSizeChange: (px: number) => void;
  locale?: EditorLocale;
}) {
  return (
    <div className="space-y-2.5">
      <SizeControlRow
        label={tEditor(locale, "titleSizeLabel")}
        helperText={tEditor(locale, "titleSizeHelper")}
        tip={tEditor(locale, "titleSizeTip")}
        valuePx={titleSizePx}
        minPx={18}
        maxPx={48}
        presets={TITLE_SIZE_PRESETS}
        locale={locale}
        onChange={onTitleSizeChange}
      />
      <SizeControlRow
        label={tEditor(locale, "textSizeLabel")}
        helperText={tEditor(locale, "textSizeHelper")}
        tip={tEditor(locale, "textSizeTip")}
        valuePx={textSizePx}
        minPx={12}
        maxPx={22}
        presets={TEXT_SIZE_PRESETS}
        locale={locale}
        onChange={onTextSizeChange}
      />
    </div>
  );
}

const COLOR_FIELDS: {
  key: keyof Pick<StyleColorValues, "accent" | "accentSoft" | "background" | "surface" | "text">;
  target: Exclude<StyleFocusTarget, null>;
  labelKey: I18nKey;
  helperKey: I18nKey;
  tipKey: I18nKey;
}[] = [
  {
    key: "accent",
    target: "accent",
    labelKey: "accentColorLabel",
    helperKey: "accentColorHelper",
    tipKey: "accentColorTip",
  },
  {
    key: "accentSoft",
    target: "hero",
    labelKey: "heroColorLabel",
    helperKey: "heroColorHelper",
    tipKey: "heroColorTip",
  },
  {
    key: "background",
    target: "background",
    labelKey: "bgColorLabel",
    helperKey: "bgColorHelper",
    tipKey: "bgColorTip",
  },
  {
    key: "surface",
    target: "surface",
    labelKey: "surfaceColorLabel",
    helperKey: "surfaceColorHelper",
    tipKey: "surfaceColorTip",
  },
  {
    key: "text",
    target: "text",
    labelKey: "textColorLabel",
    helperKey: "textColorHelper",
    tipKey: "textColorTip",
  },
];

function computeBestAutoTextColor(colors: StyleColorValues): { text: string; muted: string } {
  const candidates = ["#111827", "#ffffff"];
  const score = (candidate: string) =>
    Math.min(
      contrastRatio(candidate, colors.background),
      contrastRatio(candidate, colors.surface),
    );
  const best = score(candidates[0]!) >= score(candidates[1]!) ? candidates[0]! : candidates[1]!;
  return {
    text: best,
    muted: best === "#ffffff" ? "#cbd5e1" : "#4b5563",
  };
}

export function StyleColorControls({
  colors,
  onChange,
  onFocusTarget,
  idPrefix = "style",
  locale = "en",
}: {
  colors: StyleColorValues;
  onChange: (patch: Partial<StyleColorValues>) => void;
  onFocusTarget?: ((target: StyleFocusTarget) => void) | undefined;
  idPrefix?: string;
  locale?: EditorLocale;
}) {
  const bgContrast = contrastRatio(colors.text, colors.background);
  const cardContrast = contrastRatio(colors.text, colors.surface);
  const minContrast = Math.min(bgContrast, cardContrast);
  const hasLowContrast = minContrast < 4.5;
  const heroAutoContrastNeeded =
    contrastRatio(colors.text, colors.accentSoft) < 4.5 &&
    readableHeroHeadingColor(colors.accentSoft, colors.text) !== colors.text;

  const isPresetActive = (p: StyleColorPreset) =>
    p.accent.toLowerCase() === colors.accent.toLowerCase() &&
    p.accentSoft.toLowerCase() === colors.accentSoft.toLowerCase() &&
    p.background.toLowerCase() === colors.background.toLowerCase() &&
    p.text.toLowerCase() === colors.text.toLowerCase();

  return (
    <div className="space-y-3">
      <div className="space-y-1.5 rounded-xl border bg-surface p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            {tEditor(locale, "quickColorThemes")}
          </p>
          <HelpTip
            label={tEditor(locale, "quickColorThemes")}
            tip={tEditor(locale, "quickColorThemesTip")}
            className="-my-1"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-0.5 sm:grid-cols-3">
          {STYLE_COLOR_PRESETS.map((preset) => {
            const active = isPresetActive(preset);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onChange({
                    accent: preset.accent,
                    accentSoft: preset.accentSoft,
                    background: preset.background,
                    surface: preset.surface,
                    text: preset.text,
                    muted: preset.muted,
                  });
                  onFocusTarget?.("hero");
                }}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs font-medium transition-colors",
                  active
                    ? "border-forest bg-forest-soft/50 text-foreground ring-1 ring-forest/30"
                    : "bg-background text-foreground hover:border-foreground/30",
                )}
              >
                <span className="flex shrink-0 -space-x-1">
                  <span
                    className="size-3.5 rounded-full border border-black/15"
                    style={{ backgroundColor: preset.accentSoft }}
                  />
                  <span
                    className="size-3.5 rounded-full border border-black/15"
                    style={{ backgroundColor: preset.accent }}
                  />
                </span>
                <span className="truncate">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {hasLowContrast ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">{tEditor(locale, "lowContrastWarning")}</p>
              <p className="text-[11px] text-amber-900">
                Contrast ratio is {minContrast.toFixed(1)}:1 (recommended 4.5:1 or higher).
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 border-amber-400 bg-white text-xs font-semibold text-amber-950 hover:bg-amber-100"
            onClick={() => {
              const best = computeBestAutoTextColor(colors);
              onChange(best);
              onFocusTarget?.("text");
            }}
          >
            <Sparkles className="size-3.5 text-amber-700" />
            {tEditor(locale, "autoFixTextColor")}
          </Button>
        </div>
      ) : heroAutoContrastNeeded ? (
        <p className="rounded-lg bg-secondary/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          Hero banner titles automatically switch to high-contrast ink so headings stay easy to read on your banner color.
        </p>
      ) : null}

      <div className="space-y-2">
        {COLOR_FIELDS.map((item) => {
          const val = colors[item.key];
          const inputId = `${idPrefix}-${item.key}`;
          const labelText = tEditor(locale, item.labelKey);
          const helperText = tEditor(locale, item.helperKey);
          const tipText = tEditor(locale, item.tipKey);
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-xl border bg-surface px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-0.5">
                  <label htmlFor={inputId} className="block truncate text-xs font-semibold text-foreground">
                    {labelText}
                  </label>
                  <HelpTip label={labelText} tip={tipText} className="-my-1" />
                </div>
                <p className="truncate text-[10.5px] text-muted-foreground">{helperText}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <input
                  id={inputId}
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : "#14532d"}
                  onFocus={() => onFocusTarget?.(item.target)}
                  onClick={() => onFocusTarget?.(item.target)}
                  onChange={(e) => {
                    onFocusTarget?.(item.target);
                    onChange({ [item.key]: e.target.value });
                  }}
                  className="size-11 shrink-0 cursor-pointer appearance-none rounded-md border bg-transparent p-0.5 sm:size-9 [&::-moz-color-swatch]:rounded-[5px] [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-[5px] [&::-webkit-color-swatch]:border-0"
                />
                <Input
                  aria-label={`${labelText} hex`}
                  value={val}
                  onFocus={() => onFocusTarget?.(item.target)}
                  onChange={(e) => onChange({ [item.key]: e.target.value })}
                  className="h-11 w-[88px] font-mono text-xs uppercase sm:h-9"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
