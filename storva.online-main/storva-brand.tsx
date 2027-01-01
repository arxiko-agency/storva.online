import storvaMarkWhite from "@/assets/storva-mark-white.png";
import { cn } from "@/lib/utils";

export function Brand({ tone = "default", showWordmark = true }: { tone?: "default" | "inverse"; showWordmark?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 select-none whitespace-nowrap">
      <span
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#163832] p-1.5",
          tone === "inverse" && "bg-[#163832]",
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
        <span className="text-[16px] font-bold tracking-tight whitespace-nowrap text-[#1A1A1A]">
          STORVA
        </span>
      )}
    </span>
  );
}
