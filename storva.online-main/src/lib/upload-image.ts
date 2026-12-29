import { supabase } from "@/integrations/supabase/client";
import { IMAGE_BUCKET_NAME, IMAGE_TYPES, UploadError, classifyStorageFailure, imageProblem, resolveImageType } from "./upload-rules";

export { MAX_IMAGE_BYTES, imageProblem, UploadError } from "./upload-rules";

export type UploadOptions = {
  /** Called with 0..1 as the browser sends the file. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

/**
 * Uploads an image into the signed-in merchant's own folder of the private product-images bucket and returns its
 * storage path. This is a real upload (the same storage endpoint supabase-js uses), sent with XMLHttpRequest because
 * fetch cannot report upload progress. Every failure is thrown as an UploadError with a clear `kind`.
 */
export async function uploadImage(file: File, options: UploadOptions = {}): Promise<string> {
  const problem = imageProblem(file);
  if (problem) throw new UploadError("validation", problem);
  const contentType = resolveImageType(file) as string;

  const baseUrl = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  const apiKey = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "");
  if (!baseUrl || !apiKey || /YOUR_|not-configured/i.test(`${baseUrl} ${apiKey}`)) {
    throw new UploadError("config", "Image storage is not set up.", { detail: "VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY are missing or still placeholders in .env. Fill them in and restart the dev server.", retryable: true });
  }

  // getSession reads (and refreshes, if needed) the saved session without an extra network round trip.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new UploadError("auth", "Sign in again to upload images.");

  // Row-level security only allows paths that start with the merchant's own user id.
  const path = `${session.user.id}/${crypto.randomUUID()}.${IMAGE_TYPES[contentType]}`;
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file.type === contentType ? file : new File([file], file.name, { type: contentType }));

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    const done = (fn: () => void) => { options.signal?.removeEventListener("abort", onAbort); fn(); };

    xhr.open("POST", `${baseUrl}/storage/v1/object/${IMAGE_BUCKET_NAME}/${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    xhr.setRequestHeader("apikey", apiKey);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.timeout = 120_000;
    xhr.upload.onprogress = e => { if (e.lengthComputable && e.total > 0) options.onProgress?.(Math.min(1, e.loaded / e.total)); };
    xhr.onload = () => done(() => {
      if (xhr.status >= 200 && xhr.status < 300) { options.onProgress?.(1); resolve(); }
      else reject(classifyStorageFailure({ status: xhr.status, body: xhr.responseText }));
    });
    xhr.onerror = () => done(() => reject(classifyStorageFailure({ status: 0 })));
    xhr.ontimeout = () => done(() => reject(new UploadError("network", "The upload took too long.", { status: 0, detail: "Timed out after 120 seconds.", retryable: true })));
    xhr.onabort = () => done(() => reject(new UploadError("aborted", "Upload cancelled.", { retryable: true })));

    if (options.signal?.aborted) { done(() => reject(new UploadError("aborted", "Upload cancelled.", { retryable: true }))); return; }
    xhr.send(body);
  });
  return path;
}
