import { z } from "zod";
import {
  FONT_OPTIONS,
  PRESETS,
  SECTION_LABELS,
  SECTION_TYPES,
  applyPreset,
  newId,
  safeHref,
  sectionSchema,
  themeSchema,
  type SectionType,
  type Theme,
  type ThemeSection,
} from "./theme-rules";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const short = (max: number) => z.string().trim().max(max);
const safeLink = short(300).refine((v) => v === "" || safeHref(v) !== null, "Unsafe link");
const presetKeys = Object.keys(PRESETS);

export const uploadedAssetSchema = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/),
  target: z.enum(["hero", "banner", "logo"]),
});

export const aiDesignRequestSchema = z.object({
  sessionId: z.string().uuid().optional(),
  message: z.string().trim().min(1, "Describe what you want to change.").max(2000),
  currentTheme: themeSchema,
  previewOnly: z.boolean().optional().default(true),
  referenceImage: z
    .string()
    .max(7_000_000)
    .refine((v) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v), "Upload a JPEG, PNG or WebP image.")
    .optional(),
  uploadedAsset: uploadedAssetSchema.optional(),
});
export type AiDesignRequest = z.infer<typeof aiDesignRequestSchema>;

export const aiDesignPatchSchema = z.object({
  preset: z.string().refine((k) => presetKeys.includes(k), "Unknown theme preset").optional(),
  colors: z.object({
    primary: hex.optional(),
    secondary: hex.optional(),
    background: hex.optional(),
    surface: hex.optional(),
    text: hex.optional(),
    muted: hex.optional(),
    accent: hex.optional(),
  }).optional(),
  fonts: z.object({
    heading: z.enum(FONT_OPTIONS).optional(),
    body: z.enum(FONT_OPTIONS).optional(),
    scale: z.enum(["compact", "balanced", "editorial"]).optional(),
    productTitleSize: z.enum(["sm", "base", "lg"]).optional(),
    productTitleWeight: z.enum(["medium", "semibold", "bold"]).optional(),
  }).optional(),
  radius: z.enum(["none", "small", "large"]).optional(),
  layout: z.object({
    sectionSpacing: z.enum(["compact", "normal", "airy"]).optional(),
    shadow: z.enum(["none", "soft", "elevated"]).optional(),
    animation: z.enum(["none", "fade", "slide"]).optional(),
  }).optional(),
  header: z.object({
    style: z.enum(["classic", "centered", "minimal"]).optional(),
    showLogo: z.boolean().optional(),
    showStoreName: z.boolean().optional(),
    logoSize: z.enum(["sm", "md", "lg"]).optional(),
    logoPosition: z.enum(["left", "center"]).optional(),
    sticky: z.boolean().optional(),
    showSearch: z.boolean().optional(),
    showCart: z.boolean().optional(),
    announcement: z.object({
      enabled: z.boolean().optional(),
      text: short(140).optional(),
      href: safeLink.optional(),
    }).optional(),
  }).optional(),
  grid: z.object({
    layout: z.enum(["grid", "carousel", "list"]).optional(),
    cardDensity: z.enum(["compact", "comfortable"]).optional(),
    columnsDesktop: z.number().int().min(2).max(5).optional(),
    columnsMobile: z.number().int().min(1).max(2).optional(),
    cardStyle: z.enum(["bordered", "shadow", "flat"]).optional(),
    imageShape: z.enum(["square", "portrait", "landscape"]).optional(),
    imageFit: z.enum(["cover", "contain"]).optional(),
    imageBackground: z.union([z.literal(""), hex]).optional(),
    priceStyle: z.enum(["default", "accent", "pill"]).optional(),
    buttonStyle: z.enum(["solid", "outline", "soft"]).optional(),
    buttonShape: z.enum(["theme", "pill", "square"]).optional(),
    buttonColor: z.union([z.literal(""), hex]).optional(),
    hoverEffect: z.enum(["none", "lift", "zoom", "glow"]).optional(),
    showSaleBadge: z.boolean().optional(),
    titleLines: z.number().int().min(1).max(3).optional(),
    perPage: z.number().int().min(4).max(48).optional(),
  }).optional(),
  sections: z.object({
    hero: z.object({
      title: short(120).optional(),
      subtitle: short(240).optional(),
      ctaLabel: short(40).optional(),
      ctaHref: safeLink.optional(),
    }).optional(),
    banner: z.object({
      enabled: z.boolean().optional(),
      title: short(120).optional(),
      body: short(2000).optional(),
      ctaLabel: short(40).optional(),
      ctaHref: safeLink.optional(),
    }).optional(),
    sectionVisibility: z.record(z.string().max(40), z.boolean()).optional(),
    sectionOrder: z.array(z.string().max(40)).max(20).optional(),
    addSections: z.array(z.object({
      type: z.enum(SECTION_TYPES),
      title: short(120).optional(),
      subtitle: short(240).optional(),
      body: short(2000).optional(),
      ctaLabel: short(40).optional(),
      ctaHref: safeLink.optional(),
    })).max(3).optional(),
  }).optional(),
});
export type AiDesignPatch = z.infer<typeof aiDesignPatchSchema>;

export const aiDesignResponseSchema = z.object({
  summary: z.string().trim().min(1).max(1200),
  changes: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
  patch: aiDesignPatchSchema.default({}),
});
export type AiDesignResponse = z.infer<typeof aiDesignResponseSchema>;

type DefinedFields<T extends Record<string, unknown>> = {
  [K in keyof T]?: Exclude<T[K], undefined>;
};

function stripUndefined<T extends Record<string, unknown>>(obj?: T): DefinedFields<T> {
  if (!obj) return {};
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as DefinedFields<T>;
}

/** Extracts a JSON object from an AI reply, tolerating optional markdown code fences. */
export function extractJsonPayload(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("The AI did not return a valid customization plan.");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Deterministically applies a validated AI customization patch onto a merchant's Theme.
 * Never executes arbitrary code, never deletes products/orders/content, and validates
 * image ownership and final theme schema.
 */
export function applyAiDesignPatch(
  current: Theme,
  patch: AiDesignPatch,
  opts: { ownerId?: string; uploadedAsset?: { path: string; target: "hero" | "banner" | "logo" } } = {},
): Theme {
  if (opts.uploadedAsset && opts.ownerId && !opts.uploadedAsset.path.startsWith(`${opts.ownerId}/`)) {
    throw new Error("Uploaded asset does not belong to this store.");
  }

  let next: Theme = patch.preset ? applyPreset(current, patch.preset) : structuredClone(current);

  if (patch.colors) {
    next = { ...next, preset: patch.preset ?? "custom", colors: { ...next.colors, ...stripUndefined(patch.colors) } };
  }
  if (patch.fonts) {
    next = { ...next, fonts: { ...next.fonts, ...stripUndefined(patch.fonts) } };
  }
  if (patch.radius) {
    next = { ...next, radius: patch.radius };
  }
  if (patch.layout) {
    next = { ...next, layout: { ...next.layout, ...stripUndefined(patch.layout) } };
  }
  if (patch.header) {
    const { announcement, ...headerRest } = patch.header;
    next = {
      ...next,
      header: {
        ...next.header,
        ...stripUndefined(headerRest),
        announcement: announcement ? { ...next.header.announcement, ...stripUndefined(announcement) } : next.header.announcement,
      },
    };
  }
  if (patch.grid) {
    next = { ...next, grid: { ...next.grid, ...stripUndefined(patch.grid) } };
  }

  let sections: ThemeSection[] = next.sections.map((s) => ({ ...s }));

  if (patch.sections?.hero) {
    const hPatch = stripUndefined(patch.sections.hero);
    const idx = sections.findIndex((s) => s.type === "hero");
    if (idx >= 0) {
      sections[idx] = { ...sections[idx]!, ...hPatch, enabled: true };
    } else if (sections.length < 20) {
      sections.unshift(sectionSchema.parse({ id: newId("hero"), type: "hero", ...hPatch }));
    }
  }

  if (patch.sections?.banner) {
    const bPatch = stripUndefined(patch.sections.banner);
    const idx = sections.findIndex((s) => s.type === "banner");
    if (idx >= 0) {
      sections[idx] = { ...sections[idx]!, ...bPatch };
    } else if (sections.length < 20) {
      const insertAt = Math.min(1, sections.length);
      sections.splice(insertAt, 0, sectionSchema.parse({ id: newId("banner"), type: "banner", ...bPatch }));
    }
  }

  if (patch.sections?.addSections?.length) {
    for (const add of patch.sections.addSections) {
      if (sections.length >= 20) break;
      const created = sectionSchema.parse({
        id: newId(add.type.slice(0, 4)),
        type: add.type as SectionType,
        title: add.title ?? SECTION_LABELS[add.type],
        subtitle: add.subtitle ?? "",
        body: add.body ?? "",
        ctaLabel: add.ctaLabel ?? "",
        ctaHref: add.ctaHref ?? "",
      });
      sections.push(created);
    }
  }

  if (patch.sections?.sectionVisibility) {
    const vis = patch.sections.sectionVisibility;
    sections = sections.map((s) => {
      const byId = vis[s.id];
      const byType = vis[s.type];
      if (typeof byId === "boolean") return { ...s, enabled: byId };
      if (typeof byType === "boolean") return { ...s, enabled: byType };
      return s;
    });
  }

  if (patch.sections?.sectionOrder?.length) {
    const ordered: ThemeSection[] = [];
    const remaining = [...sections];
    for (const key of patch.sections.sectionOrder) {
      const idx = remaining.findIndex((s) => s.id === key || s.type === key);
      if (idx >= 0) {
        ordered.push(remaining.splice(idx, 1)[0]!);
      }
    }
    sections = [...ordered, ...remaining];
  }

  if (opts.uploadedAsset) {
    const { path, target } = opts.uploadedAsset;
    if (target === "logo") {
      next = { ...next, header: { ...next.header, showLogo: true, logoPath: path } };
    } else if (target === "hero") {
      const idx = sections.findIndex((s) => s.type === "hero");
      if (idx >= 0) {
        sections[idx] = { ...sections[idx]!, imagePath: path, enabled: true };
      } else if (sections.length < 20) {
        sections.unshift(sectionSchema.parse({ id: newId("hero"), type: "hero", title: "Featured collection", imagePath: path }));
      }
    } else if (target === "banner") {
      const idx = sections.findIndex((s) => s.type === "banner");
      if (idx >= 0) {
        sections[idx] = { ...sections[idx]!, imagePath: path, enabled: true };
      } else if (sections.length < 20) {
        sections.splice(Math.min(1, sections.length), 0, sectionSchema.parse({ id: newId("banner"), type: "banner", title: "Special collection", imagePath: path }));
      }
    }
  }

  next = { ...next, sections };
  return themeSchema.parse(next);
}

export const AI_DESIGN_STARTER_PROMPTS = [
  "Make my website look more premium",
  "Change my website to a dark green and white theme with smooth animations",
  "Create a luxury fashion storefront",
  "Make my product cards more attractive with hover effects",
  "Make the header smaller and minimal",
  "Create a modern 4-column product grid with pill buttons",
] as const;
