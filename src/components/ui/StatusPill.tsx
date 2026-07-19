// Status is never colour-alone — always carries a word (spec §7 accessibility).
type Tone = "good" | "warn" | "critical" | "neutral" | "vacant";

const tones: Record<Tone, string> = {
  good: "bg-good-bg text-good-text",
  warn: "bg-warn-bg text-warn-text",
  critical: "bg-crit-bg text-crit-text",
  neutral: "bg-neutral-bg text-neutral-text",
  vacant: "bg-vacant-bg text-vacant-text",
};

const statusTone: Record<string, Tone> = {
  paid: "good",
  verified: "good",
  resolved: "good",
  active: "good",
  partial: "warn",
  notice: "warn",
  in_progress: "warn",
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

export function StatusPill({ status, tone }: { status: string; tone?: Tone }) {
  const t = tone ?? statusTone[status] ?? "neutral";
  const label = status.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${tones[t]}`}
    >
      {label}
    </span>
  );
}
