import { HTMLAttributes, ReactNode } from "react";

export function Card({
  children,
  className = "",
  hoverable = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { hoverable?: boolean }) {
  return (
    <div
      className={`rounded-2xl border border-line/70 bg-surface shadow-card transition-all duration-200 ${
        hoverable ? "hover:border-line-strong hover:shadow-card-hover" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  trend,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  trend?: { text: string; positive?: boolean };
}) {
  return (
    <Card className="p-4 sm:p-5 flex flex-col justify-between space-y-2 hoverable">
      <div className="flex items-center justify-between gap-2">
        <span className="caps-label text-ink-3 text-[11px]">{label}</span>
        {icon && (
          <div className="h-8 w-8 rounded-xl bg-accent-soft text-accent-deep flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
      </div>

      <div className="text-2xl sm:text-3xl font-bold tabular tracking-tight text-ink">
        {value}
      </div>

      {(sub || trend) && (
        <div className="flex items-center gap-1.5 text-xs text-ink-2">
          {trend && (
            <span
              className={`font-semibold px-1.5 py-0.5 rounded text-[11px] ${
                trend.positive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
              }`}
            >
              {trend.text}
            </span>
          )}
          {sub && <span className="truncate text-ink-3">{sub}</span>}
        </div>
      )}
    </Card>
  );
}
