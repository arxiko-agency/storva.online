import { useEffect, useRef, useState, type DragEvent } from "react";
import { AlertCircle, Check, Loader2, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { ProductImage } from "@/components/product-preview";
import { StorvaButton } from "@/components/storva-button";
import { optimizeImageForUpload } from "@/lib/optimize-image";
import { uploadImage } from "@/lib/upload-image";
import { UploadError, formatBytes, imageProblem } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";

type Props = {
  /** True when the product currently has an image (a saved one, or one uploaded in this session). */
  hasImage: boolean;
  /** What to show for the current image: a signed link for a saved image, or a local blob link for one just uploaded. */
  imageUrl: string | null;
  /** Called only after the file has really been stored. `path` is the storage path to save on the product. */
  onUploaded: (path: string, previewUrl: string) => void;
  onRemove: () => void;
  onBusyChange?: (busy: boolean) => void;
};

type InFlight = { file: File; preview: string; progress: number };
type Failure = { error: UploadError; file: File | null };

export function ProductImageUploader({ hasImage, imageUrl, onUploaded, onRemove, onBusyChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [inFlight, setInFlight] = useState<InFlight | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef<string | null>(null);
  // An upload can finish after the merchant has kept typing, so always call the newest callback, never a stale one.
  const latest = useRef({ imageUrl, onUploaded });
  latest.current = { imageUrl, onUploaded };

  useEffect(() => { onBusyChange?.(inFlight !== null); }, [inFlight !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { controller.current?.abort(); if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  async function start(file: File) {
    controller.current?.abort();
    if (previewRef.current) { URL.revokeObjectURL(previewRef.current); previewRef.current = null; }
    setFailure(null);

    const problem = imageProblem(file);
    if (problem) { setInFlight(null); setFailure({ error: new UploadError("validation", problem), file }); return; }

    const ctrl = new AbortController();
    controller.current = ctrl;
    // Compress large camera/desktop photos to max 1200px WebP in the browser before upload.
    const prepared = await optimizeImageForUpload(file);
    if (controller.current !== ctrl) return;
    // This preview only illustrates the file that is being sent. It becomes the product image after the upload succeeds.
    const preview = URL.createObjectURL(prepared);
    previewRef.current = preview;
    setInFlight({ file: prepared, preview, progress: 0 });
    try {
      const path = await uploadImage(prepared, {
        signal: ctrl.signal,
        onProgress: p => { if (controller.current === ctrl) setInFlight(cur => (cur && cur.preview === preview ? { ...cur, progress: p } : cur)); },
      });
      if (controller.current !== ctrl) return;
      const previous = latest.current.imageUrl;
      previewRef.current = null; // the product now owns this preview link
      latest.current.onUploaded(path, preview);
      setInFlight(null);
      if (previous?.startsWith("blob:")) URL.revokeObjectURL(previous);
    } catch (err) {
      if (controller.current !== ctrl) return; // cancelled or replaced by a newer file
      URL.revokeObjectURL(preview);
      previewRef.current = null;
      setInFlight(null);
      const error = err instanceof UploadError ? err : new UploadError("server", "The upload did not complete.", { detail: err instanceof Error ? err.message : String(err), retryable: true });
      if (error.kind === "aborted") return;
      console.error("[product image upload]", error.kind, error.status ?? "", error.detail ?? error.message);
      setFailure({ error, file });
    }
  }

  function cancel() {
    controller.current?.abort();
    controller.current = null;
    if (previewRef.current) { URL.revokeObjectURL(previewRef.current); previewRef.current = null; }
    setInFlight(null);
  }

  function pick(files?: FileList | null) {
    const file = files?.[0];
    if (file) void start(file);
  }

  const drop = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setDragging(true); },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); },
    onDrop: (e: DragEvent) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files); },
  };

  const pct = inFlight ? Math.round(inFlight.progress * 100) : 0;
  const isNewUpload = !!imageUrl?.startsWith("blob:");
  const chooseFile = () => input.current?.click();

  return (
    <div className="grid gap-3">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" aria-label="Product photo" onChange={e => { pick(e.target.files); e.target.value = ""; }} />

      {failure && (
        <div role="alert" className="flex gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-4">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Image upload failed</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{failure.error.message}{failure.error.kind === "network" || failure.error.kind === "server" ? " Please try again." : ""}</p>
            {failure.file && <p className="mt-1 truncate text-xs text-muted-foreground">{failure.file.name} · {formatBytes(failure.file.size)}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {failure.error.kind !== "validation" && failure.file
                ? <StorvaButton tone="primary" size="sm" icon={<RefreshCw />} onClick={() => void start(failure.file as File)}>Retry upload</StorvaButton>
                : <StorvaButton tone="upload" size="sm" icon={<Upload />} onClick={chooseFile}>Choose another image</StorvaButton>}
              <StorvaButton tone="cancel" size="sm" onClick={() => setFailure(null)}>Dismiss</StorvaButton>
            </div>
            {failure.error.kind !== "validation" && (
              <details className="mt-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">Technical details</summary>
                <p className="mt-1.5 break-words">{failure.error.kind}{failure.error.status ? ` (HTTP ${failure.error.status})` : ""}: {failure.error.detail ?? failure.error.message}</p>
              </details>
            )}
          </div>
        </div>
      )}

      {inFlight ? (
        <div className="flex items-center gap-4 rounded-2xl border border-[#8EB69B]/25 bg-[#051F20]/55 p-3.5" {...drop}>
          <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-[#163832]">
            <img src={inFlight.preview} alt="" className="size-full object-cover opacity-60" />
            <div className="absolute inset-0 grid place-items-center"><Loader2 className="size-5 animate-spin text-[#DAF1DE]" aria-hidden /></div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium text-white">{inFlight.file.name}</p>
              <span className="text-xs tabular-nums text-[#8EB69B]">{pct}%</span>
            </div>
            <p className="mt-0.5 text-xs text-[#8EB69B]">{formatBytes(inFlight.file.size)} · {pct >= 100 ? "Finishing…" : "Uploading…"}</p>
            <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#163832]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#8EB69B] to-[#DAF1DE] transition-[width] duration-150 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <StorvaButton tone="cancel" size="icon" aria-label="Cancel upload" onClick={cancel} className="shrink-0 border-transparent"><X /></StorvaButton>
        </div>
      ) : hasImage && imageUrl ? (
        <div className={cn("flex flex-col gap-4 rounded-2xl border p-3.5 transition-colors sm:flex-row sm:items-center", dragging ? "border-[#DAF1DE] bg-[#235347]/45" : "border-[#8EB69B]/22 bg-[#051F20]/50")} {...drop}>
          <ProductImage src={imageUrl} alt="Product preview" className="size-32 shrink-0 rounded-xl border border-[#8EB69B]/25" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-medium text-white">
              <span className="grid size-5 place-items-center rounded-full bg-[#235347] text-[#DAF1DE]"><Check className="size-3.5" aria-hidden /></span>
              {isNewUpload ? "Image uploaded" : "Current image"}
            </p>
            <p className="mt-1 text-xs leading-snug text-[#8EB69B]">
              {isNewUpload ? "It will appear in your shop when you save the product." : "Drop a new image here to replace it."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <StorvaButton tone="upload" icon={<Upload />} onClick={chooseFile}>Replace image</StorvaButton>
              <StorvaButton tone="danger" icon={<Trash2 />} onClick={onRemove}>Remove</StorvaButton>
            </div>
          </div>
        </div>
      ) : (
        <div
          {...drop}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed px-4 py-10 text-center transition-colors",
            dragging ? "border-[#DAF1DE] bg-[#235347]/35" : "border-[#8EB69B]/30 bg-[#051F20]/45 hover:border-[#8EB69B]/50",
          )}
        >
          <span className="mb-2 grid size-11 place-items-center rounded-2xl border border-[#8EB69B]/30 bg-[#163832] text-[#DAF1DE]"><Upload className="size-5" aria-hidden /></span>
          <p className="text-sm font-medium text-white">Drag and drop a product image here</p>
          <p className="mb-3 text-xs text-[#8EB69B]">or</p>
          <StorvaButton tone="upload" icon={<Upload />} onClick={chooseFile}>Upload image</StorvaButton>
          <p className="mt-3 text-xs text-[#8EB69B]">PNG, JPG, WebP or GIF · up to 5 MB · one image per product</p>
        </div>
      )}
    </div>
  );
      }
