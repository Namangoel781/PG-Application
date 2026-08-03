import { HTMLAttributes } from "react";

export function Card({
  children,
  className = "",
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-xl border border-line/60 bg-surface shadow-sm shadow-ink/5 transition-all duration-300 ${className}`}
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
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="caps-label">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular">{value}</div>
      {sub && <div className="mt-1 text-xs font-semibold text-ink-2">{sub}</div>}
    </Card>
  );
}
