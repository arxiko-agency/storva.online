import { lazy, Suspense, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getThemeEditor } from "@/lib/theme.functions";
import storvaAiRobot from "@/assets/storva-ai-robot.png";

const LazyAiDesignPanel = lazy(() =>
  import("@/components/ai-design-panel").then((m) => ({ default: m.AiDesignPanel })),
);

/**
 * Official STORVA AI floating button + chat drawer (Part 6).
 * Visible on the merchant dashboard, Store Design Studio, and AI Website Designer; never on customer storefronts.
 */
export function StorvaAiAssistant() {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const loadTheme = useServerFn(getThemeEditor);

  const editorQuery = useQuery({
    queryKey: ["theme-editor"],
    queryFn: () => loadTheme(),
    enabled: open,
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open STORVA AI Assistant"
        title="STORVA AI Assistant"
        className="sv-ai-fab group fixed bottom-[92px] right-3.5 z-40 flex size-12 items-center justify-center rounded-full border border-[#DAF1DE]/35 bg-gradient-to-br from-[#235347] via-[#163832] to-[#0B2B26] p-1 backdrop-blur-md transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8EB69B] sm:bottom-6 sm:right-6 sm:size-13 lg:bottom-6 print-hidden"
      >
        <img
          src={storvaAiRobot}
          alt="STORVA AI Assistant"
          width={512}
          height={512}
          loading="lazy"
          decoding="async"
          className="size-full rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.5)]"
        />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88dvh] w-[95vw] overflow-y-auto border border-[#8EB69B]/25 bg-gradient-to-br from-[#0B2B26]/95 to-[#051F20]/98 text-white shadow-2xl backdrop-blur-xl sm:max-w-xl">
          <DialogHeader className="flex flex-row items-center gap-3 space-y-0 border-b border-[#8EB69B]/20 pb-3 pr-8">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#8EB69B]/35 bg-[#163832]/85 p-1 shadow-[0_4px_14px_rgba(142,182,155,0.28)]">
              <img
                src={storvaAiRobot}
                alt="STORVA AI Assistant"
                width={64}
                height={64}
                decoding="async"
                className="size-full rounded-full object-contain"
              />
            </span>
            <div className="min-w-0 flex-1 text-left">
              <DialogTitle className="flex items-center gap-2 text-base font-semibold text-white">
                STORVA AI Assistant
              </DialogTitle>
              <DialogDescription className="text-xs text-[#8EB69B]">
                Describe layout changes, match a screenshot, or refine your storefront.
              </DialogDescription>
            </div>
            <Button type="button" variant="outline" size="sm" asChild onClick={() => setOpen(false)}>
              <Link to="/design">
                Edit Store <ExternalLink className="size-3" />
              </Link>
            </Button>
          </DialogHeader>

          {editorQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#8EB69B]">
              <Loader2 className="size-4 animate-spin text-[#DAF1DE]" />
              Loading your store design…
            </div>
          ) : editorQuery.error || !editorQuery.data ? (
            <div role="alert" className="grid gap-3 rounded-xl border border-red-400/30 bg-red-950/35 p-4 text-xs">
              <p className="font-medium text-red-200">
                {editorQuery.error?.message ?? "Could not load your store theme right now."}
              </p>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void editorQuery.refetch()}>
                  Try again
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  <X className="size-3.5" /> Close
                </Button>
              </div>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#8EB69B]">
                  <Loader2 className="size-4 animate-spin text-[#DAF1DE]" />
                  Loading STORVA AI chat…
                </div>
              }
            >
              <LazyAiDesignPanel
                currentTheme={editorQuery.data.draft}
                onApplyTheme={() => {
                  void client.invalidateQueries({ queryKey: ["theme-editor"] });
                }}
                onSignedImage={() => {
                  void client.invalidateQueries({ queryKey: ["theme-editor"] });
                }}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
