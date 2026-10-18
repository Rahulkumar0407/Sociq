"use client";

import { Gauge, ShieldOff, Sparkles } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { sunsetVoice } from "@/content/sunset";
import Reveal from "./Reveal";

const METERS: Array<{
  key: keyof (typeof sunsetVoice.profiles)[number]["meters"];
  labelKey: "directness" | "rigor" | "slang";
  tint: string;
}> = [
  { key: "directness", labelKey: "directness", tint: "var(--color-vermilion)" },
  { key: "rigor", labelKey: "rigor", tint: "var(--color-gold)" },
  { key: "slang", labelKey: "slang", tint: "var(--color-aubergine)" },
];

function StrikePhrase({ text, strike }: { text: string; strike: string }) {
  const index = text.indexOf(strike);
  if (index === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <span className="sx-strike" style={{ "--sx-i": 0 } as CSSProperties}>
        {strike}
      </span>
      {text.slice(index + strike.length)}
    </>
  );
}

function MarkPhrase({ text, mark }: { text: string; mark: string }) {
  const index = text.indexOf(mark);
  if (index === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="sx-mark">{mark}</mark>
      {text.slice(index + mark.length)}
    </>
  );
}

/**
 * Voice calibration studio as a retuning desk: the anchor sentence stays
 * identical in both drafts — that is the thesis — while the elaboration is
 * struck (neutral) and re-written in the signature's own vocabulary. The
 * parameter strip, signature vocabulary and banned words still move with
 * the signature.
 */
export default function VoiceSection() {
  const [activeKey, setActiveKey] = useState<string>(sunsetVoice.profiles[0].key);
  const [struck, setStruck] = useState(false);
  const profile =
    sunsetVoice.profiles.find((entry) => entry.key === activeKey) ??
    sunsetVoice.profiles[0];

  /* Re-run the strike wipe each time a signature is applied. */
  useEffect(() => {
    const timer = window.setTimeout(() => setStruck(true), 80);
    return () => window.clearTimeout(timer);
  }, [activeKey]);

  return (
    <section
      id="voice"
      className={`relative border-t border-ink/8 bg-surface py-20 lg:py-28 ${struck ? "is-struck" : ""}`}
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="max-w-3xl">
          <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
            {sunsetVoice.heading}
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
            {sunsetVoice.sub}
          </p>
        </Reveal>

        <div className="mt-12 grid gap-8 lg:grid-cols-12">
          {/* Signatures */}
          <Reveal className="lg:col-span-4">
            <div
              role="tablist"
              aria-label="Voice signatures"
              className="flex flex-col gap-2.5"
            >
              {sunsetVoice.profiles.map((entry) => {
                const selected = entry.key === profile.key;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    role="tab"
                    id={`voice-tab-${entry.key}`}
                    aria-selected={selected}
                    aria-controls={`voice-panel-${entry.key}`}
                    onClick={() => {
                      if (entry.key === activeKey) return;
                      setStruck(false);
                      setActiveKey(entry.key);
                    }}
                    className={`sx-signature ${selected ? "sx-signature--on" : ""}`}
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-ink">
                      <Sparkles
                        aria-hidden="true"
                        className={`h-4 w-4 ${selected ? "text-vermilion" : "text-ink-subtle"}`}
                      />
                      {entry.tab}
                    </span>
                    <span className="sunset-mono mt-1.5 block text-xs text-ink-muted">
                      Directness {entry.meters.directness} · Rigor{" "}
                      {entry.meters.rigor} · Slang {entry.meters.slang}%
                    </span>
                  </button>
                );
              })}
            </div>
          </Reveal>

          {/* The retuning desk */}
          <Reveal className="lg:col-span-8" delay={90}>
            <div
              key={profile.key}
              role="tabpanel"
              id={`voice-panel-${profile.key}`}
              aria-labelledby={`voice-tab-${profile.key}`}
              className="sx-pane sx-desk"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="sx-tag sx-tag--focus">
                  {sunsetVoice.badgeLabel}: {profile.badge}
                </span>
                <span className="sunset-mono rounded-full border border-gold/45 bg-gold/15 px-3 py-1 text-[11px] font-semibold text-ink-muted">
                  {sunsetVoice.appliedPill}
                </span>
              </div>

              {/* The anchor — identical in both drafts */}
              <p className="sunset-serif mt-6 text-[22px] leading-snug text-ink sm:text-[26px]">
                {profile.anchor}
              </p>

              <div className="mt-6 grid gap-6 border-t border-ink/10 pt-6 md:grid-cols-2">
                <div>
                  <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-subtle uppercase">
                    {sunsetVoice.beforeLabel}
                  </p>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
                    <StrikePhrase text={profile.neutral} strike={profile.strike} />
                  </p>
                </div>
                <div className="md:border-l md:border-ink/10 md:pl-6">
                  <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-vermilion-ink uppercase">
                    {sunsetVoice.afterLabel}
                  </p>
                  <p className="mt-3 text-[16px] leading-relaxed font-medium text-ink">
                    <MarkPhrase text={profile.retuned} mark={profile.mark} />
                  </p>
                </div>
              </div>

              {/* Parameters */}
              <div className="mt-8 border-t border-ink/10 pt-6">
                <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
                  {sunsetVoice.parameters}
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  {METERS.map(({ key, labelKey, tint }) => {
                    const value = profile.meters[key];
                    return (
                      <div key={key}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {sunsetVoice.meterLabels[labelKey]}
                          </span>
                          <span className="sunset-mono text-xs font-bold text-ink-muted">
                            {value}
                            {key === "slang" ? "%" : ""}
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/8"
                        >
                          <span
                            className="block h-full rounded-full transition-[width] duration-700 ease-out"
                            style={{ width: `${value}%`, backgroundColor: tint }}
                          />
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Vocabulary + banned words */}
              <div className="mt-8 grid gap-6 border-t border-ink/10 pt-6 sm:grid-cols-2">
                <div>
                  <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
                    Signature vocabulary
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {profile.vocab.map((word) => (
                      <li
                        key={word}
                        className="rounded-md border border-ink/12 bg-surface-warm px-2.5 py-1.5 text-[12px] font-medium text-ink"
                      >
                        {word}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="sunset-mono inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
                    <ShieldOff aria-hidden="true" className="h-3.5 w-3.5 text-vermilion" />
                    {sunsetVoice.rules}
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {profile.banned.map((word) => (
                      <li
                        key={word}
                        className="rounded-md border border-vermilion/25 bg-vermilion/8 px-2.5 py-1.5 text-[12px] font-medium text-ink-muted line-through decoration-vermilion/70"
                      >
                        {word}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="sunset-mono mt-6 inline-flex items-center gap-2 text-[11px] text-ink-muted">
                <Gauge aria-hidden="true" className="h-3.5 w-3.5 text-aubergine" />
                Same thesis, retuned pacing and vocabulary — the argument never
                changes, only how it reads.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
