import { resolveImageType } from "./upload-rules";

export const MAX_IMAGE_DIMENSION = 1200;
export const IMAGE_WEBP_QUALITY = 0.82;
const SKIP_COMPRESSION_UNDER_BYTES = 120 * 1024;

/** Computes target dimensions fitting inside `maxDim x maxDim` without upscaling. */
export function scaledImageSize(width: number, height: number, maxDim = MAX_IMAGE_DIMENSION): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxDim) return { width: Math.round(width), height: Math.round(height) };
  const ratio = maxDim / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/**
 * Resizes and re-encodes raster uploads (JPEG/PNG/WebP) to WebP up to 1200px in the browser
 * to keep storefront pages fast on 4G mobile connections. Falls back safely to `file` if
 * compression isn't supported, the file is animated/GIF, or the result isn't smaller.
 */
export async function optimizeImageForUpload(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") return file;
  const mime = resolveImageType(file);
  if (!mime || mime === "image/gif") return file;
  if (file.size <= SKIP_COMPRESSION_UNDER_BYTES) return file;

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawable = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl!;
      });
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
      drawable = img;
    }

    const { width, height } = scaledImageSize(srcWidth, srcHeight, MAX_IMAGE_DIMENSION);
    if (width === srcWidth && height === srcHeight && mime === "image/webp" && file.size <= 350 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(drawable, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", IMAGE_WEBP_QUALITY),
    );
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "product";
    return new File([blob], `${baseName}.webp`, { type: "image/webp", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
