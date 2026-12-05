import type { ComponentProps, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The STORVA premium button system styled in the official dark-green glass palette.
 */
export type StorvaTone = "primary" | "secondary" | "upload" | "cancel" | "danger";

type ButtonProps = ComponentProps<typeof Button>;

const VARIANT: Record<StorvaTone, ButtonProps["variant"]> = {
  primary: "default",
  secondary: "outline",
  upload: "outline",
  cancel: "ghost",
  danger: "ghost",
};

const BASE =
  "gap-2 rounded-xl font-semibold transition-[background-color,border-color,color,box-shadow,transform,filter] duration-200 ease-out focus-visible:ring-[3px] active:translate-y-px active:scale-[0.985] disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0";

const TONE: Record<StorvaTone, string> = {
  primary:
    "border border-[#8EB69B]/40 bg-gradient-to-r from-[#235347] via-[#163832] to-[#0B2B26] text-white shadow-[inset_0_1px_0_rgba(218,241,222,0.22),0_10px_24px_-10px_rgba(0,0,0,0.75)] hover:brightness-115 hover:border-[#DAF1DE]/55 hover:shadow-[inset_0_1px_0_rgba(218,241,222,0.3),0_14px_28px_-10px_rgba(142,182,155,0.35)] focus-visible:ring-[#8EB69B]/45",
  secondary:
    "border border-[#8EB69B]/28 bg-[#163832]/55 text-[#DAF1DE] backdrop-blur hover:border-[#8EB69B]/55 hover:bg-[#235347]/75 hover:text-white focus-visible:ring-[#8EB69B]/35",
  upload:
    "border border-[#8EB69B]/35 bg-[#163832]/75 text-[#DAF1DE] hover:border-[#DAF1DE]/60 hover:bg-[#235347] hover:text-white focus-visible:ring-[#8EB69B]/40 [&_svg]:transition-transform hover:[&_svg]:-translate-y-0.5 motion-reduce:hover:[&_svg]:translate-y-0",
  cancel:
    "border border-[#8EB69B]/20 bg-transparent text-[#8EB69B] hover:bg-[#163832]/65 hover:text-white focus-visible:ring-[#8EB69B]/30",
  danger:
    "border border-transparent bg-transparent text-[#8EB69B] hover:bg-red-950/55 hover:text-red-200 focus-visible:ring-red-400/30",
};

const LOADING: Partial<Record<StorvaTone, string>> = {
  primary: "disabled:opacity-85",
  secondary: "disabled:opacity-85",
  upload: "disabled:opacity-85",
};

const SIZE = {
  default: "h-11 px-5 text-sm has-[>svg]:px-5 sm:h-10",
  sm: "h-10 px-3.5 text-[13px] has-[>svg]:px-3.5 sm:h-9",
  icon: "size-10 p-0 has-[>svg]:p-0 sm:size-9",
};

type Props = Omit<ButtonProps, "variant" | "size"> & {
  tone?: StorvaTone;
  size?: keyof typeof SIZE;
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
};

export function StorvaButton({
  tone = "secondary",
  size = "default",
  loading = false,
  loadingText,
  icon,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: Props) {
  return (
    <Button
      type={type}
      variant={VARIANT[tone]}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-tone={tone}
      className={cn(BASE, TONE[tone], SIZE[size], loading && LOADING[tone], className)}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : icon}
      {loading && loadingText ? loadingText : children}
    </Button>
  );
}
