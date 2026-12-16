import { createContext, useContext, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Palette, Sparkles, Wand2 } from "lucide-react";
import storvaAiRobot from "@/assets/storva-ai-robot.webp";
import { useAccount } from "@/components/account";
import { GiftCodeDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getAiCreditsSummary } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";

export const DemoActions = createContext({
  openGift: () => {},
  openAI: () => {},
  openUpgrade: (_feature?: string) => {},
});
export const useDemoActions = () => useContext(DemoActions);

export function GiftDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return <GiftCodeDialog open={open} onOpenChange={onOpenChange} />;
}

const aiShortcuts = [
  {
    title: "Product descriptions & SEO",
    description: "Generate storefront copy, Hindi/regional translations, and metadata in STORVA AI.",
    to: "/ai-studio" as const,
    icon: Wand2,
    cta: "Open STORVA AI",
  },
  {
    title: "Theme & storefront layout",
    description: "Customize sections, colors, and mobile layout in the Store Editor.",
    to: "/design" as const,
    icon: Palette,
    cta: "Edit Store",
  },
];

type CreditsState = {
  planName: string;
  aiStudioAllowed: boolean;
  isUnlimitedAi: boolean;
  aiCreditsRemaining: number | null;
  aiCreditsMonthly: number | null;
};

export function AssistantSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { user } = useAccount();
  const [credits, setCredits] = useState<CreditsState | null>(null);
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );

  useEffect(() => {
    if (!open || !user || !hasSupabaseEnv) {
      if (!user) setCredits(null);
      return;
    }
    let active = true;
    void getAiCreditsSummary()
      .then((res) => {
        if (!active || !res) return;
        setCredits({
          planName: res.planName,
          aiStudioAllowed: res.aiStudioAllowed,
          isUnlimitedAi: res.isUnlimitedAi,
          aiCreditsRemaining: res.aiCreditsRemaining,
          aiCreditsMonthly: res.aiCreditsMonthly,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, user, hasSupabaseEnv]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col sm:max-w-md">
        <SheetHeader className="pr-6">
          <SheetTitle className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border bg-secondary p-1">
              <img
                src={storvaAiRobot}
                width={512}
                height={512}
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-full rounded-full object-contain"
              />
            </span>
            <span>STORVA AI Assistant</span>
          </SheetTitle>
          <SheetDescription>Write listings, generate copy, and customize your store.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-3 overflow-y-auto py-2">
          {aiShortcuts.map((item) => (
            <div key={item.to} className="rounded-xl border bg-surface p-4">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-forest-soft text-forest">
                  <item.icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                  <Button asChild size="sm" variant="outline" className="mt-3">
                    <Link to={item.to} onClick={() => onOpenChange(false)}>
                      {item.cta}
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border bg-secondary/40 p-4">
          {!user ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">Sign in to check your plan and AI credits.</p>
              <Button asChild size="sm" className="bg-forest text-primary-foreground">
                <Link to="/auth" onClick={() => onOpenChange(false)}>
                  Sign in
                </Link>
              </Button>
            </div>
          ) : credits && !credits.aiStudioAllowed ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{credits.planName} plan</p>
                <p className="text-xs text-muted-foreground">Upgrade to unlock STORVA AI tools.</p>
              </div>
              <Button asChild size="sm" className="bg-forest text-primary-foreground">
                <Link to="/billing" onClick={() => onOpenChange(false)}>
                  <Sparkles className="size-3.5" />
                  Upgrade
                </Link>
              </Button>
            </div>
          ) : credits ? (
            <p className="text-xs text-muted-foreground">
              {credits.planName} plan ·{" "}
              {credits.isUnlimitedAi
                ? "Unlimited AI credits"
                : `${credits.aiCreditsRemaining ?? 0} of ${credits.aiCreditsMonthly ?? 0} AI credits remaining this month`}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Loading AI plan details…</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AssistantFab({ onClick, hidden = false }: { onClick: () => void; hidden?: boolean }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div
        aria-hidden={hidden}
        className={cn(
          "fixed right-3 bottom-[calc(106px+env(safe-area-inset-bottom))] z-40 transition-[opacity,transform] duration-200 lg:right-6 lg:bottom-6 sv-float-gentle",
          hidden && "pointer-events-none scale-90 opacity-0",
        )}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onClick}
              tabIndex={hidden ? -1 : undefined}
              aria-label="Open STORVA AI Assistant"
              className="relative flex size-11 lg:size-14 cursor-pointer items-center justify-center rounded-full border border-forest/35 bg-surface p-1 shadow-[0_10px_26px_-8px_rgba(5,31,32,0.45),0_0_0_1px_rgba(22,56,50,0.2)] transition-[transform,border-color,box-shadow] duration-200 hover:scale-[1.08] hover:border-forest/60 hover:shadow-[0_10px_26px_-8px_rgba(5,31,32,0.45),0_0_0_6px_rgba(22,56,50,0.08)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <img
                src={storvaAiRobot}
                width={44}
                height={44}
                loading="lazy"
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-full rounded-full object-contain drop-shadow-[0_2px_4px_rgba(5,31,32,0.35)]"
              />
            </button>
          </TooltipTrigger>
          <TooltipContent side="left">STORVA AI Assistant</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
