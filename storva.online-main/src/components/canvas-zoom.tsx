import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 1.5;
export const ZOOM_STEP = 0.1;

export const clampZoom = (z: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** Measures the inner (content-box) width of a canvas stage element. */
export const contentWidth = (el: HTMLElement) => {
  const cs = getComputedStyle(el);
  return el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
};

/** Viewport height (px), kept in sync on resize / rotation. Large default keeps SSR layout unchanged. */
export function useViewportHeight() {
  const [h, setH] = useState(1000);
  useEffect(() => {
    const update = () => setH(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return h;
}

/** Extra fit factor so a device frame stays fully visible in short (landscape-phone) viewports. */
export const heightFit = (viewportH: number, baseH: number) =>
  viewportH < 520 ? Math.min(1, Math.max(0.4, (viewportH - 150) / baseH)) : 1;

/**
 * Phones show the 268px-wide iPhone frame. On narrow stages we scale it up (never past 1.3x) so the
 * storefront text is readable instead of leaving empty margins; wide stages keep the original 1x.
 */
export const phoneFrameFit = (stageWidth: number, baseW: number) =>
  stageWidth < 640 ? Math.min(1.3, Math.max(1, (stageWidth - 24) / baseW)) : 1;

const btn =
  "inline-flex size-7 touch-manipulation items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-10";

/** Zoom controls that scale only the editing canvas (never the app interface). */
export function ZoomControls({
  zoom,
  onChange,
  className,
}: {
  zoom: number;
  onChange: (next: number) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Canvas zoom"
      className={cn("inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border bg-surface p-0.5 pointer-coarse:h-11", className)}
    >
      <button
        type="button"
        aria-label="Zoom out"
        className={btn}
        disabled={zoom <= ZOOM_MIN}
        onClick={() => onChange(clampZoom(zoom - ZOOM_STEP))}
      >
        <Minus className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Reset zoom to fit"
        title="Reset zoom to fit"
        className="h-7 min-w-12 touch-manipulation rounded-md px-1.5 pointer-coarse:h-10 pointer-coarse:min-w-16 text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-secondary"
        onClick={() => onChange(1)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        className={btn}
        disabled={zoom >= ZOOM_MAX}
        onClick={() => onChange(clampZoom(zoom + ZOOM_STEP))}
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
