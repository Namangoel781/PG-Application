import { ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "destructive" | "success" | "whatsapp";
type Size = "sm" | "md" | "lg";

const styles: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-sm hover:from-indigo-700 hover:to-indigo-800 hover:shadow-md hover:shadow-indigo-500/20 border border-indigo-600/30",
  secondary:
    "bg-surface text-ink border border-line hover:bg-surface-hover hover:border-line-strong hover:text-ink shadow-sm",
  ghost:
    "bg-transparent text-ink-2 hover:bg-accent-soft hover:text-accent-deep border border-transparent",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 shadow-sm border border-transparent",
  destructive:
    "bg-rose-600 text-white hover:bg-rose-700 shadow-sm border border-transparent",
  success:
    "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm border border-transparent",
  whatsapp:
    "bg-[#25D366] text-white hover:bg-[#1EBE5D] shadow-sm hover:shadow-emerald-500/20 border border-[#25D366]",
};

const sizeStyles: Record<Size, string> = {
  sm: "px-2.5 py-1 text-xs min-h-[32px] rounded-lg gap-1.5",
  md: "px-4 py-2 text-sm min-h-[38px] rounded-xl gap-2",
  lg: "px-5 py-2.5 text-base min-h-[44px] rounded-xl gap-2.5",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  children,
  className = "",
  disabled,
  ...rest
}: Props) {
  return (
    <button
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none select-none ${sizeStyles[size]} ${styles[variant]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0 text-current" />
      ) : null}
      {children}
    </button>
  );
}
