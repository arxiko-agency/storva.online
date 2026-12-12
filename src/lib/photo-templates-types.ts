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
  | "newsletter"
  | "footer";

export type PhotoSectionItem = {
  label: string;
  sub?: string;
  price?: number;
  imageSlot?: string;
  badge?: string;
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
