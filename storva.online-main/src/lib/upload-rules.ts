// Pure rules for product/design image uploads. No browser or Supabase imports, so they are easy to test.

export const IMAGE_BUCKET_NAME = "product-images";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const TYPE_BY_EXTENSION: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/** The MIME type to upload with. Some phones and browsers leave `file.type` empty, so fall back to the extension only then. */
export function resolveImageType(file: { type: string; name?: string }): string | null {
  if (IMAGE_TYPES[file.type]) return file.type;
  if (!file.type) {
    const ext = file.name?.split(".").pop()?.toLowerCase();
    if (ext && TYPE_BY_EXTENSION[ext]) return TYPE_BY_EXTENSION[ext] ?? null;
  }
  return null;
}

export function imageProblem(file: { type: string; size: number; name?: string }) {
  if (!resolveImageType(file)) return "Use a JPG, PNG, WebP or GIF image.";
  if (file.size === 0) return "This file is empty. Choose another image.";
  if (file.size > MAX_IMAGE_BYTES) return "Images can be at most 5 MB.";
  return null;
}

export type UploadErrorKind = "validation" | "config" | "auth" | "permission" | "network" | "server" | "aborted";

export class UploadError extends Error {
  kind: UploadErrorKind;
  status: number | undefined;
  /** Technical reason for developers (shown under "Technical details", logged to the console). */
  detail: string | undefined;
  /** Whether trying the same file again can help. */
  retryable: boolean;
  constructor(kind: UploadErrorKind, message: string, opts: { status?: number | undefined; detail?: string | undefined; retryable?: boolean | undefined } = {}) {
    super(message);
    this.name = "UploadError";
    this.kind = kind;
    this.status = opts.status;
    this.detail = opts.detail;
    this.retryable = opts.retryable ?? (kind !== "validation" && kind !== "auth");
  }
}

/** Storage answers with JSON like {"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy"}. */
export function parseStorageBody(body: string | undefined): { statusCode?: number | undefined; message: string } {
  if (!body) return { message: "" };
  try {
    const json = JSON.parse(body) as { statusCode?: string | number; message?: string; error?: string };
    const code = Number(json.statusCode);
    return { statusCode: Number.isFinite(code) && code > 0 ? code : undefined, message: String(json.message ?? json.error ?? "") };
  } catch {
    return { message: body.slice(0, 300) };
  }
}

/** Turns a failed storage response (or no response at all, status 0) into one clear, typed error. */
export function classifyStorageFailure(input: { status: number; body?: string }): UploadError {
  const parsed = parseStorageBody(input.body);
  const status = parsed.statusCode ?? input.status;
  const text = parsed.message.toLowerCase();
  const detail = parsed.message || undefined;

  if (input.status === 0) {
    return new UploadError("network", "Check your internet connection.", { status: 0, detail: "The request never reached the storage service (offline, blocked, or the project URL is wrong).", retryable: true });
  }
  if (/row-level security|violates|not authorized|forbidden/.test(text) || status === 403) {
    return new UploadError("permission", "You don't have permission to upload this image.", { status, detail: detail ?? `The upload policy rejected the file. Check the owner-folder policies on storage.objects (migration 0009).`, retryable: false });
  }
  if (/bucket not found/.test(text) || status === 404) {
    return new UploadError("config", "Image storage is not set up.", { status, detail: `Storage bucket "${IMAGE_BUCKET_NAME}" was not found. Apply migration 0013_seed_plans_and_single_signup_trigger.sql, which creates it.`, retryable: true });
  }
  if (status === 401 || /jwt|invalid token|token.*expired|expired/.test(text)) {
    return new UploadError("auth", "Sign in again to upload images.", { status, detail, retryable: false });
  }
  if (status === 413 || /exceed|too large|maximum allowed size/.test(text)) {
    return new UploadError("validation", "Images can be at most 5 MB.", { status, detail, retryable: false });
  }
  if (status === 415 || /mime type|not supported|invalid.*type/.test(text)) {
    return new UploadError("validation", "Use a JPG, PNG, WebP or GIF image.", { status, detail, retryable: false });
  }
  return new UploadError("server", "The upload did not complete.", { status, detail, retryable: true });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
