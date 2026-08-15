import type { ScoreBreakdown } from "@/lib/types";

const DIMENSIONS: { key: keyof ScoreBreakdown; label: string }[] = [
  { key: "technicalSignificance", label: "Technical Sig." },
  { key: "novelty", label: "Novelty" },
  { key: "practicalImpact", label: "Practical Impact" },
  { key: "personaAlignment", label: "Persona Align." },
  { key: "sourceQuality", label: "Source Quality" },
];

export default function ScoreBars({
  breakdown,
  compact = false,
}: {
  breakdown?: ScoreBreakdown;
  compact?: boolean;
}) {
  if (!breakdown) return null;
  return (
    <div className={`flex flex-col gap-1.5 ${compact ? "mt-2" : "mt-3"}`}>
      {DIMENSIONS.map((d) => {
        const val = breakdown[d.key] ?? 0;
        const pct = Math.max(0, Math.min(20, val)) * 5;
        return (
          <div key={d.key} className="flex items-center gap-2">
            <span className="text-[0.68rem] text-[var(--muted)] w-28 shrink-0">
              {d.label}
            </span>
            <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  background:
                    "linear-gradient(90deg, var(--cyan), var(--blue))",
                }}
              />
            </div>
            <span className="text-[0.68rem] tabular-nums text-[var(--text)] w-6 text-right">
              {val}
            </span>
          </div>
        );
      })}
    </div>
  );
}
