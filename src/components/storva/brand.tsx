import { cn } from "@/lib/utils";
import storvaMarkWhite from "@/assets/storva-mark-white.png";

export function Logo({ tone = "default", showWordmark = true }: { tone?: "default" | "inverse"; showWordmark?: boolean }) {
  return (
    <a
      href="/landing#top"
      className="group inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#163832]"
      aria-label="STORVA home"
    >
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center select-none rounded-xl transition-transform duration-200 group-hover:scale-105",
          tone === "default"
            ? "size-9 bg-gradient-to-br from-[#235347] via-[#163832] to-[#0B2B26] p-1.5 shadow-[0_8px_18px_-8px_rgba(5,31,32,0.55),inset_0_1px_0_rgba(255,255,255,0.22)] ring-1 ring-[#163832]/15 sm:size-10 sm:p-2"
            : "size-9 bg-white/15 p-1.5 ring-1 ring-[#DAF1DE]/30 backdrop-blur",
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
            "font-display text-lg font-extrabold tracking-tight whitespace-nowrap",
            tone === "inverse" ? "text-white" : "text-[#051F20]",
          )}
        >
          STORVA
        </span>
      )}
    </a>
  );
}

export function Eyebrow({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "inverse" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]",
        tone === "inverse"
          ? "border border-[#8EB69B]/30 bg-[#163832]/65 text-[#DAF1DE]"
          : "border border-[#163832]/12 bg-[#DAF1DE]/70 text-[#163832]",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", tone === "inverse" ? "bg-[#8EB69B]" : "bg-[#235347]")} />
      {children}
    </span>
  );
}
