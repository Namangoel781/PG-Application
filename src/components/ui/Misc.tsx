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
    <div className="flex gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 max-w-full">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => onChange(c.key)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 cursor-pointer ${
            active === c.key
              ? "border-accent bg-accent-soft text-accent-deep font-bold shadow-2xs"
              : "border-line bg-surface text-ink-2 hover:bg-bg"
          }`}
        >
          {c.label}
          {c.count !== undefined && <span className="ml-1 opacity-70">({c.count})</span>}
        </button>
      ))}
    </div>
  );
}

const bedTileCls: Record<BedStatus, string> = {
  occupied: "bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-indigo-700/45 shadow-sm shadow-indigo-100/50",
  vacant: "bg-emerald-50 text-emerald-700 border-dashed border-emerald-300 hover:bg-emerald-100/50 shadow-sm shadow-emerald-50/50",
  notice: "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100/50 shadow-sm shadow-amber-50/50",
  blocked: "bg-slate-100 text-slate-500 border-slate-300 shadow-sm shadow-slate-50/50 hover:bg-slate-200/50",
};

export function BedTile({ bed, onClick }: { bed: Bed; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  const shortLabel = bed.label.split("-").pop();
  const isShortTerm = (bed.status === "occupied" || bed.status === "notice") && bed.stay_type === "short_term";

  let cls = bedTileCls[bed.status];
  if (isShortTerm) {
    cls =
      "bg-gradient-to-br from-purple-600 via-fuchsia-600 to-indigo-700 text-white border-purple-400 shadow-sm shadow-purple-200/50 hover:brightness-110";
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${bed.label} · ${isShortTerm ? "⚡ Short-Term Guest" : bed.status}${
        bed.tenant_name ? ` · Resident: ${bed.tenant_name}` : ""
      }`}
      className={`relative flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 shrink-0 ${cls}`}
      style={
        bed.status === "blocked"
          ? {
              backgroundImage:
                "repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(0,0,0,0.06) 4px, rgba(0,0,0,0.06) 8px)",
            }
          : undefined
      }
    >
      {shortLabel}
      {isShortTerm && (
        <span
          className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-black text-amber-950 shadow-2xs"
          title="Short-term daily stay"
        >
          ⚡
        </span>
      )}
    </button>
  );
}

