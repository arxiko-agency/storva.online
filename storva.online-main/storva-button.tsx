import type { ComponentProps, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Clean Shopify-admin button system using dashboard design tokens.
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
  "gap-2 rounded-lg font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A] focus-visible:ring-offset-2 disabled:opacity-50 motion-reduce:transition-none";

const TONE: Record<StorvaTone, string> = {
  primary:
    "border border-[#1A1A1A] bg-[#163832] text-white shadow-xs hover:bg-[#235347]",
  secondary:
    "border border-[#E3E3E3] bg-white text-[#1A1A1A] shadow-2xs hover:bg-[#F6F6F7] hover:border-[#C9CCCF]",
  upload:
    "border border-[#E3E3E3] bg-white text-[#1A1A1A] shadow-2xs hover:bg-[#F6F6F7] hover:border-[#C9CCCF]",
  cancel:
    "border border-transparent bg-transparent text-[#616161] hover:bg-[#F1F2F4] hover:text-[#1A1A1A]",
  danger:
    "border border-transparent bg-transparent text-[#991B1B] hover:bg-[#FEE2E2]",
};

const LOADING: Partial<Record<StorvaTone, string>> = {
  primary: "disabled:opacity-80",
  secondary: "disabled:opacity-80",
  upload: "disabled:opacity-80",
};

const SIZE = {
  default: "h-11 px-4 text-sm sm:h-9",
  sm: "h-10 px-3 text-[13px] sm:h-8",
  icon: "size-11 p-0 sm:size-9",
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
