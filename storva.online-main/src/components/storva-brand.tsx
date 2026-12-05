import storvaMarkWhite from "@/assets/storva-mark-white.png";
import { cn } from "@/lib/utils";

export function Brand({ tone = "default", showWordmark = true }: { tone?: "default" | "inverse"; showWordmark?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 select-none whitespace-nowrap">
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-xl",
          tone === "inverse"
            ? "size-9 bg-gradient-to-br from-[#235347] to-[#163832] p-1.5 ring-1 ring-[#8EB69B]/35 shadow-[0_8px_18px_-8px_rgba(0,0,0,0.65)]"
            : "size-9 bg-gradient-to-br from-[#235347] to-[#163832] p-1.5 shadow-sm ring-1 ring-[#8EB69B]/30",
        )}
      >
        <img
          src={storvaMarkWhite}
          alt=""
          aria-hidden="true"
          width={512}
          height={512}
          draggable={false}
          decoding="async"
          className="h-full w-full select-none object-contain"
        />
      </span>
      {showWordmark && (
        <span
          className={cn(
            "font-display text-[17px] font-extrabold tracking-tight whitespace-nowrap",
            tone === "inverse" ? "text-white" : "text-[#051F20]",
          )}
        >
          STORVA
        </span>
      )}
    </span>
  );
}
