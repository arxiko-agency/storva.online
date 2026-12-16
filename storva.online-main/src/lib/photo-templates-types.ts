export type PhotoTemplateCategory =
  | "Skincare & Beauty"
  | "Fashion"
  | "Home & Living"
  | "Food & Cafe"
  | "Electronics"
  | "Kids & Toys"
  | "Jewellery"
  | "Footwear"
  | "Grocery"
  | "Sports & Fitness"
  | "Books & Stationery"
  | "Other";

export type PhotoTemplateTier = "free" | "growth" | "pro";

export type CropRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type PhotoSectionKind =
  | "announcement"
  | "header"
  | "hero"
  | "trust"
  | "categories"
  | "products"
  | "split-banner"
  | "editorial"
  | "testimonials"
  | "journal"
  | "text"
  | "gallery"
  | "contact"
  | "newsletter"
  | "footer";

export type PhotoSectionItem = {
  label: string;
  sub?: string;
  price?: number;
  imageSlot?: string;
  customUrl?: string;
  badge?: string;
  featured?: boolean;
};

export type PhotoSectionConfig = {
  id: string;
  kind: PhotoSectionKind;
  title: string;
  subtitle?: string;
  badge?: string;
  ctaLabel?: string;
  layout?: string;
  imageSlot?: string;
  items?: PhotoSectionItem[];
  visible: boolean;
};

export type PhotoSampleProduct = {
  id: string;
  name: string;
  price: number;
  compareAt?: number;
  description?: string;
  category?: string;
  stock?: number;
  featured?: boolean;
  isSample?: boolean;
  rating?: number;
  reviews?: number;
  badge?: string;
  imageSlot: string;
  customImage?: string;
  hiddenSample?: boolean;
  alt?: string;
  focalX?: number;
  focalY?: number;
  fromCatalogId?: string;
};

export function isProductSample(p: PhotoSampleProduct): boolean {
  if (p.fromCatalogId) return false;
  if (typeof p.isSample === "boolean") return p.isSample;
  return true;
}

export type PhotoTemplateStyle = {
  accent: string;
  accentSoft: string;
  background: string;
  surface?: string;
  text: string;
  mutedText?: string;
  buttonBg?: string;
  buttonText?: string;
  darkSectionBg?: string;
  headingFont: string;
  bodyFont: string;
  titleSizePx?: number;
  textSizePx?: number;
  radius: number;
  buttonShape: "square" | "rounded" | "pill";
};

export type PhotoMediaOverride = {
  url?: string;
  cleared?: boolean;
  alt?: string;
  focalX?: number;
  focalY?: number;
};

export type PhotoSocialLinks = {
  facebook?: string;
  instagram?: string;
  x?: string;
  youtube?: string;
  pinterest?: string;
  tiktok?: string;
};

export type PhotoContactDetails = {
  email?: string;
  phone?: string;
  address?: string;
};

export type PhotoFooterColumn = {
  title: string;
  links: string[];
};

export type PhotoTemplate = {
  id: string;
  name: string;
  category: PhotoTemplateCategory;
  tier: PhotoTemplateTier;
  sourceFile: string;
  aspectRatio: number;
  isNew?: boolean;
  isPopular?: boolean;
  thumbnail: string;
  style: PhotoTemplateStyle;
  sections: PhotoSectionConfig[];
  sampleProducts: PhotoSampleProduct[];
  imageCrops: Record<string, CropRect>;
  features: string[];
  customMedia?: Record<string, PhotoMediaOverride>;
  headerLogoUrl?: string;
  footerColumns?: PhotoFooterColumn[];
  socialLinks?: PhotoSocialLinks;
  contact?: PhotoContactDetails;
  activeCollection?: string;
};

export const PHOTO_TEMPLATE_CATEGORIES: PhotoTemplateCategory[] = [
  "Skincare & Beauty",
  "Fashion",
  "Home & Living",
  "Food & Cafe",
  "Electronics",
  "Kids & Toys",
  "Jewellery",
  "Footwear",
  "Grocery",
  "Sports & Fitness",
  "Books & Stationery",
  "Other",
];

const GOOGLE_FONT_FAMILIES: Record<string, string> = {
  "Playfair Display": "Playfair+Display:wght@400;500;600;700",
  "Cormorant Garamond": "Cormorant+Garamond:wght@400;500;600;700",
  Fraunces: "Fraunces:wght@400;500;600;700",
  "DM Sans": "DM+Sans:wght@400;500;600;700",
  "Plus Jakarta Sans": "Plus+Jakarta+Sans:wght@400;500;600;700",
  "Space Grotesk": "Space+Grotesk:wght@400;500;600;700",
  Syne: "Syne:wght@500;600;700",
  Outfit: "Outfit:wght@400;500;600;700",
  Manrope: "Manrope:wght@400;500;600;700",
  "Work Sans": "Work+Sans:wght@400;500;600;700",
  Poppins: "Poppins:wght@400;500;600;700",
  Inter: "Inter:wght@400;500;600;700",
  Rubik: "Rubik:wght@400;500;600;700",
  "Nunito Sans": "Nunito+Sans:wght@400;500;600;700",
  Merriweather: "Merriweather:wght@400;700",
  Lora: "Lora:wght@400;500;600;700",
  Montserrat: "Montserrat:wght@400;500;600;700",
  Manjari: "Manjari:wght@400;700",
  "Noto Sans Malayalam": "Noto+Sans+Malayalam:wght@400;500;600;700",
};

export function extractFontFamily(fontStack: string): string {
  const first = fontStack.split(",")[0]?.trim() ?? "";
  return first.replace(/^['"]|['"]$/g, "");
}

export function ensureGoogleFontsLoaded(fonts: string[]): void {
  if (typeof document === "undefined") return;
  const specs = Array.from(
    new Set(
      fonts
        .map((f) => GOOGLE_FONT_FAMILIES[extractFontFamily(f)])
        .filter((x): x is string => Boolean(x)),
    ),
  );
  if (specs.length === 0) return;
  const href = `https://fonts.googleapis.com/css2?${specs.map((s) => `family=${s}`).join("&")}&display=swap`;
  let link = document.getElementById("sv-photo-template-fonts") as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement("link");
    link.id = "sv-photo-template-fonts";
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }
  if (link.href !== href) {
    link.href = href;
  }
}

export function clonePhotoTemplate(t: PhotoTemplate): PhotoTemplate {
  const clonedMedia: Record<string, PhotoMediaOverride> = {};
  if (t.customMedia) {
    for (const [k, v] of Object.entries(t.customMedia)) {
      clonedMedia[k] = { ...v };
    }
  }
  const cloned: PhotoTemplate = {
    ...t,
    style: { ...t.style },
    sections: t.sections.map((s) => {
      const next: PhotoSectionConfig = { ...s };
      if (s.items) {
        next.items = s.items.map((item) => ({ ...item }));
      }
      return next;
    }),
    sampleProducts: t.sampleProducts.map((p) => ({ ...p })),
    imageCrops: { ...t.imageCrops },
    features: [...t.features],
    customMedia: clonedMedia,
  };
  if (t.footerColumns) {
    cloned.footerColumns = t.footerColumns.map((col) => ({
      title: col.title,
      links: [...col.links],
    }));
  }
  if (t.socialLinks) {
    cloned.socialLinks = { ...t.socialLinks };
  }
  if (t.contact) {
    cloned.contact = { ...t.contact };
  }
  return cloned;
}

export type PhotoTemplateSnapshot = Pick<
  PhotoTemplate,
  | "id"
  | "name"
  | "category"
  | "tier"
  | "style"
  | "sections"
  | "sampleProducts"
  | "customMedia"
  | "headerLogoUrl"
  | "footerColumns"
  | "socialLinks"
  | "contact"
  | "activeCollection"
>;

/** Serializes editable Photo Template state into the saved theme config cleanly. */
export function toPhotoTemplateSnapshot(t: PhotoTemplate): PhotoTemplateSnapshot {
  const cloned = clonePhotoTemplate(t);
  return {
    id: cloned.id,
    name: cloned.name,
    category: cloned.category,
    tier: cloned.tier,
    style: cloned.style,
    sections: cloned.sections,
    sampleProducts: cloned.sampleProducts,
    ...(cloned.customMedia ? { customMedia: cloned.customMedia } : {}),
    ...(cloned.headerLogoUrl ? { headerLogoUrl: cloned.headerLogoUrl } : {}),
    ...(cloned.footerColumns ? { footerColumns: cloned.footerColumns } : {}),
    ...(cloned.socialLinks ? { socialLinks: cloned.socialLinks } : {}),
    ...(cloned.contact ? { contact: cloned.contact } : {}),
    ...(cloned.activeCollection ? { activeCollection: cloned.activeCollection } : {}),
  };
}

/** Hydrates a saved photo template snapshot against the built-in catalog so imageCrops & metadata stay intact. */
export function hydratePhotoTemplate(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  saved: PhotoTemplateSnapshot | Record<string, any> | undefined,
  catalog: PhotoTemplate[],
): PhotoTemplate | null {
  if (!saved || typeof saved !== "object" || !saved.id) return null;
  const snap = saved as PhotoTemplateSnapshot;
  const base = catalog.find((x) => x.id === snap.id);
  const hydrated: PhotoTemplate = {
    id: snap.id,
    name: snap.name,
    category: snap.category,
    tier: snap.tier,
    sourceFile: base?.sourceFile ?? "",
    aspectRatio: base?.aspectRatio ?? 0.65,
    thumbnail: base?.thumbnail ?? "",
    imageCrops: base ? { ...base.imageCrops } : {},
    features: base ? [...base.features] : [],
    style: { ...snap.style },
    sections: snap.sections.map((s) => ({
      ...s,
      ...(s.items ? { items: s.items.map((it) => ({ ...it })) } : {}),
    })),
    sampleProducts: snap.sampleProducts.map((p) => ({ ...p })),
    customMedia: snap.customMedia ? { ...snap.customMedia } : {},
    ...(snap.headerLogoUrl ? { headerLogoUrl: snap.headerLogoUrl } : {}),
    ...(snap.footerColumns ? { footerColumns: snap.footerColumns } : {}),
    ...(snap.socialLinks ? { socialLinks: snap.socialLinks } : {}),
    ...(snap.contact ? { contact: snap.contact } : {}),
    ...(snap.activeCollection ? { activeCollection: snap.activeCollection } : {}),
  };
  return clonePhotoTemplate(hydrated);
}
