import { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";

const styles: Record<Variant, string> = {
  primary: "bg-accent text-white hover:brightness-95 hover:shadow-md hover:shadow-accent/10 border border-transparent",
  secondary: "bg-surface text-ink border border-line hover:bg-bg hover:shadow-sm",
  ghost: "bg-transparent text-accent-deep hover:bg-accent-soft border border-transparent",
  danger: "bg-crit-text text-white hover:brightness-110 border border-transparent",
  success: "bg-good-text text-white hover:brightness-110 border border-transparent",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
}

export function Button({ variant = "primary", loading, children, className = "", disabled, ...rest }: Props) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none min-h-[40px] ${styles[variant]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
