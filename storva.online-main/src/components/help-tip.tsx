import { HelpCircle } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Touch-friendly (?) help tooltip popover (>= 44px touch target). */
export function HelpTip({
  label,
  tip,
  className,
}: {
  label: string;
  tip: string;
  className?: string | undefined;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={tip}
          aria-label={`Help: ${label}`}
          className={cn(
            "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:size-7",
            className,
          )}
        >
          <HelpCircle className="size-4 sm:size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-64 p-2.5 text-xs leading-relaxed">
        <p className="font-semibold text-foreground">{label}</p>
        <p className="mt-0.5 text-muted-foreground">{tip}</p>
      </PopoverContent>
    </Popover>
  );
}
