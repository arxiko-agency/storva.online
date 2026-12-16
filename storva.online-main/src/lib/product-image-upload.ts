import { supabase } from "@/integrations/supabase/client";

/** Browser-side upload of a product photo to the private `product-images` bucket (own folder only). */
export const PRODUCT_IMAGE_BUCKET = "product-images";
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

async function matchesImageMagicBytes(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 4) return false;
  // Block HTML/SVG payloads disguised with an image extension/MIME
  const prefix = String.fromCharCode(...head.slice(0, 6)).trimStart().toLowerCase();
  if (prefix.startsWith("<")) return false;

  if (file.type === "image/jpeg") {
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  if (file.type === "image/png") {
    return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  }
  if (file.type === "image/gif") {
    return head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x38;
  }
  if (file.type === "image/webp") {
    return (
      head.length >= 12 &&
      head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
      head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
    );
  }
  return false;
}

export async function uploadProductImage(file: File): Promise<{ path: string; size: number }> {
  const ext = EXT[file.type];
  if (!ext) throw new Error("Use a JPG, PNG, WebP or GIF photo.");
  if (file.size <= 0 || file.size > PRODUCT_IMAGE_MAX_BYTES) throw new Error("Photos can be up to 5 MB.");
  if (!(await matchesImageMagicBytes(file))) {
    throw new Error("File contents do not match a valid JPG, PNG, WebP or GIF image.");
  }
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) throw new Error("Please sign in again to upload photos.");
  const path = `${data.user.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error("Could not upload the photo. Check your connection and try again.");
  return { path, size: file.size };
}

/** Best-effort removal of a photo that was uploaded but never attached to a saved product. */
export async function discardUploadedImage(path: string): Promise<void> {
  try {
    await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove([path]);
  } catch {
    /* nothing to clean up if the request fails */
  }
}
