// Status is never colour-alone — always carries a word (spec §7 accessibility).
type Tone = "good" | "warn" | "critical" | "neutral" | "vacant" | "indigo";

const tones: Record<Tone, { badge: string; dot: string }> = {
  good: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
    dot: "bg-emerald-500",
  },
  warn: {
    badge: "bg-amber-50 text-amber-700 border-amber-200/60",
    dot: "bg-amber-500",
  },
  critical: {
    badge: "bg-rose-50 text-rose-700 border-rose-200/60",
    dot: "bg-rose-500",
  },
  neutral: {
    badge: "bg-slate-100 text-slate-700 border-slate-200/60",
    dot: "bg-slate-400",
  },
  vacant: {
    badge: "bg-green-50 text-green-700 border-green-200/60",
    dot: "bg-green-500",
  },
  indigo: {
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200/60",
    dot: "bg-indigo-500",
  },
};

const statusTone: Record<string, Tone> = {
  paid: "good",
  verified: "good",
  resolved: "good",
  active: "good",
  approved: "good",
  partial: "warn",
  notice: "warn",
  in_progress: "warn",
  pending: "warn",
  claimed: "warn",
  overdue: "critical",
  open: "critical",
  rejected: "critical",
  draft: "neutral",
  blocked: "neutral",
  archived: "neutral",
  sent: "neutral",
  vacant: "vacant",
  occupied: "good",
};

export function StatusPill({
  status,
  label,
  tone,
  children,
}: {
  status?: string;
  label?: string;
  tone?: Tone;
  children?: React.ReactNode;
}) {
  const effectiveStatus = status ?? label ?? (typeof children === "string" ? children : "neutral");
  const t = tone ?? statusTone[effectiveStatus] ?? "neutral";
  const displayLabel = children ?? (label || effectiveStatus.replace(/_/g, " "));
  const style = tones[t];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize border shadow-2xs ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span>{displayLabel}</span>
    </span>
  );
}
