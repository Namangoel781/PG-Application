// Small shared primitives: EmptyState, Skeleton, Banner, OrgBadge, FilterChips, BedTile.
import type { Bed, BedStatus } from "@/lib/types";

export function EmptyState({
  icon = "📦",
  title,
  hint,
  action,
}: {
  icon?: string;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface px-6 py-12 text-center">
      <div className="text-3xl">{icon}</div>
      <div className="mt-3 text-sm font-semibold text-ink">{title}</div>
      {hint && <div className="mt-1 max-w-sm text-sm text-ink-2">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-neutral-bg ${className}`} />;
}

export function Banner({
  children,
  tone = "info",
}: {
  children: React.ReactNode;
  tone?: "info" | "demo";
}) {
  return (
    <div
      className={`rounded-lg px-4 py-2.5 text-sm font-semibold ${
        tone === "demo" ? "bg-warn-bg text-warn-text" : "bg-accent-soft text-accent-deep"
      }`}
    >
      {children}
    </div>
  );
}

export function OrgBadge({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="flex items-center gap-2">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-8 w-8 rounded-lg object-cover" />
      ) : (
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-xs font-bold text-white">
          {initials}
        </div>
      )}
      <span className="truncate text-sm font-bold text-ink">{name}</span>
    </div>
  );
}

export interface Chip {
  key: string;
  label: string;
  count?: number;
}

export function FilterChips({
  chips,
  active,
  onChange,
}: {
  chips: Chip[];
  active: string;
  onChange: (k: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((c) => (
        <button
          key={c.key}
          onClick={() => onChange(c.key)}
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            active === c.key
              ? "border-accent bg-accent-soft text-accent-deep"
              : "border-line bg-surface text-ink-2 hover:bg-bg"
          }`}
        >
          {c.label}
          {c.count !== undefined && <span className="ml-1 opacity-70">{c.count}</span>}
        </button>
      ))}
    </div>
  );
}

const bedTileCls: Record<BedStatus, string> = {
  occupied: "bg-accent text-white border-accent",
  vacant: "bg-vacant-bg text-vacant-text border-dashed border-vacant-text/50",
  notice: "bg-warn-bg text-warn-text border-warn-text/40",
  blocked: "bg-neutral-bg text-neutral-text border-neutral-text/30",
};

export function BedTile({ bed, onClick }: { bed: Bed; onClick?: () => void }) {
  const shortLabel = bed.label.split("-").pop();
  return (
    <button
      onClick={onClick}
      title={`${bed.label} · ${bed.status}`}
      className={`flex h-[34px] w-[34px] items-center justify-center rounded-md border text-xs font-bold transition hover:brightness-105 ${bedTileCls[bed.status]}`}
      style={bed.status === "blocked" ? { backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(0,0,0,0.06) 4px, rgba(0,0,0,0.06) 8px)" } : undefined}
    >
      {shortLabel}
    </button>
  );
}
