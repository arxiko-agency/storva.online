import { lazy, Suspense, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, Sparkles, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getThemeEditor } from "@/lib/theme.functions";

const LazyAiDesignPanel = lazy(() =>
  import("@/components/ai-design-panel").then((m) => ({ default: m.AiDesignPanel })),
);

/**
 * STORVA AI Help modal opened from the sidebar "AI Help" item (no floating corner button).
 */
export function StorvaAiAssistant({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const loadTheme = useServerFn(getThemeEditor);

  const editorQuery = useQuery({
    queryKey: ["theme-editor"],
    queryFn: () => loadTheme(),
    enabled: open,
    staleTime: 0,
    refetchOnMount: "always",
  });

  useEffect(() => {
    if (!open) return;
    void Promise.all([
      client.invalidateQueries({ queryKey: ["ai-design-sessions"] }),
      client.invalidateQueries({ queryKey: ["ai-credits"] }),
    ]);
  }, [open, client]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] w-[96vw] overflow-y-auto rounded-xl border border-[#E3E3E3] bg-white text-[#1A1A1A] shadow-lg sm:max-w-2xl">
        <DialogHeader className="flex flex-row items-center gap-3 space-y-0 border-b border-[#E3E3E3] pb-3.5 pr-8">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] text-[#1A1A1A]">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 text-left">
            <DialogTitle className="text-base font-semibold text-[#1A1A1A]">
              STORVA AI Help
            </DialogTitle>
            <DialogDescription className="text-xs text-[#616161]">
              Describe layout changes, match a screenshot, or refine your storefront.
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="sm"
            asChild
            className="rounded-lg bg-[#1A1A1A] text-white hover:bg-[#303030]"
            onClick={() => onOpenChange(false)}
          >
            <Link to="/design">
              Edit Store <ExternalLink className="size-3" />
            </Link>
          </Button>
        </DialogHeader>

        {editorQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#616161]">
            <Loader2 className="size-4 animate-spin text-[#1A1A1A]" />
            Loading your store design…
          </div>
        ) : editorQuery.error || !editorQuery.data ? (
          <div role="alert" className="grid gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs">
            <p className="font-medium text-[#991B1B]">
              {editorQuery.error?.message ?? "Could not load your store theme right now."}
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => void editorQuery.refetch()}>
                Try again
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
                <X className="size-3.5" /> Close
              </Button>
            </div>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#616161]">
                <Loader2 className="size-4 animate-spin text-[#1A1A1A]" />
                Loading AI assistant…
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
  );
}
