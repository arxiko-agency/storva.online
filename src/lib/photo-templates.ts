/*
 * To add a template:
 * 1) drop the screenshot in src/assets/templates
 * 2) add a config object
 * 3) pick sections and crop rectangles.
 */
import type { PhotoTemplate } from "@/lib/photo-templates-types";
import { fashionFootwearTemplates } from "@/lib/templates/fashion-footwear";
import { homeFoodTemplates } from "@/lib/templates/home-and-food";
import { skincareTemplates } from "@/lib/templates/skincare-beauty";
import { techGroceryOtherTemplates } from "@/lib/templates/tech-grocery-other";

export type {
  CropRect,
  PhotoContactDetails,
  PhotoFooterColumn,
  PhotoMediaOverride,
  PhotoSampleProduct,
  PhotoSectionConfig,
  PhotoSectionItem,
  PhotoSectionKind,
  PhotoSocialLinks,
  PhotoTemplate,
  PhotoTemplateCategory,
  PhotoTemplateStyle,
  PhotoTemplateTier,
} from "@/lib/photo-templates-types";
export {
  clonePhotoTemplate,
  ensureGoogleFontsLoaded,
  extractFontFamily,
  PHOTO_TEMPLATE_CATEGORIES,
} from "@/lib/photo-templates-types";

export const PHOTO_TEMPLATES: PhotoTemplate[] = [
  ...skincareTemplates,
  ...fashionFootwearTemplates,
  ...homeFoodTemplates,
  ...techGroceryOtherTemplates,
];
