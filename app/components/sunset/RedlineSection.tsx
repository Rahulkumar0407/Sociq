"use client";

import { Check, Copy, ShieldCheck, X } from "lucide-react";
import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { sunsetRedline } from "@/content/sunset";
import Reveal from "./Reveal";
import { copyToClipboard } from "./helpers";
import { useInViewOnce } from "./inview";
import { useToast } from "./Toast";

/** Escape a plain string for use inside a RegExp alternation. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Render the raw chatter with the ledger's strikes applied in place: every
 * cliché is a span that the CSS wipe crosses out, staggered by index.
 */
function StruckText({
  text,
  strikes,
}: {
  text: string;
  strikes: readonly string[];
}) {
  const parts = useMemo(() => {
    const pattern = [...strikes]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join("|");
    const strikeSet = new Set<string>(strikes);
    const split = text.split(new RegExp(`(${pattern})`, "g"));
    return split.map((part, position) => ({
      part,
      strike: strikeSet.has(part)
        ? split.slice(0, position).filter((chunk) => strikeSet.has(chunk)).length
        : null,
    }));
  }, [text, strikes]);

  return (
    <>
      {parts.map(({ part, strike }, index) =>
        strike === null ? (
          <span key={`${index}-${part}`}>{part}</span>
        ) : (
          <span
            key={`${index}-${part}`}
            className="sx-strike"
            style={{ "--sx-i": strike } as CSSProperties}
          >
            {part}
          </span>
        ),
      )}
    </>
  );
}

/**
 * Redline — the negative-constraint ledger as a working document. The raw
 * chatter is struck through in place as you arrive; the ledger's checks sit
 * beneath the document like margin notes; the conviction on the right
 * rewrites against the same thesis through the stance control, and still
 * copies for real.
 */
export default function RedlineSection() {
  const { toast } = useToast();
  const { ref, seen } = useInViewOnce<HTMLElement>(0.3);
  const [stance, setStance] = useState<
    (typeof sunsetRedline.right.stances)[number]
  >(sunsetRedline.right.stances[0]);
  const [copied, setCopied] = useState(false);

  const onCopy = useCallback(async () => {
    const ok = await copyToClipboard(`${stance.headline}\n\n${stance.body}`);
    if (ok) {
      setCopied(true);
      toast("Take copied to clipboard");
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast("Copy blocked — select the text to copy it");
    }
  }, [stance, toast]);

  return (
    <section
      id="redline"
      ref={ref}
      className={`relative border-t border-ink/8 bg-surface py-20 lg:py-28 ${seen ? "is-struck" : ""}`}
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="max-w-3xl">
          <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
            {sunsetRedline.heading}
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
            {sunsetRedline.sub}
          </p>
        </Reveal>

        <div className="mt-12 grid gap-10 lg:grid-cols-12">
          {/* The draft under the ledger, its notes in the margin below */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <Reveal>
              <article className="sx-draft">
                <header className="sx-draft-head">
                  <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
                    {sunsetRedline.left.label}
                  </p>
                  <span className="sx-tag sx-tag--warn">
                    {sunsetRedline.left.pill}
                  </span>
                </header>

                <p className="sx-draft-body">
                  <StruckText
                    text={sunsetRedline.left.sample}
                    strikes={sunsetRedline.left.strikes}
                  />
                </p>

                <ul className="sx-draft-bans" aria-label="Struck categories">
                  {sunsetRedline.left.bans.map((ban) => (
                    <li key={ban} className="sx-ban-chip">
                      <X aria-hidden="true" className="h-3 w-3 text-vermilion" />
                      {ban}
                    </li>
                  ))}
                </ul>

                <footer className="sx-draft-foot">
                  <span className="sunset-mono text-[11px] tracking-wide text-ink-muted uppercase">
                    {sunsetRedline.left.footer}
                  </span>
                  <span className="text-xs font-bold text-vermilion-ink">
                    {sunsetRedline.left.footerValue}
                  </span>
                </footer>
              </article>
            </Reveal>

            <Reveal delay={90}>
              <dl className="sx-notes" aria-label={sunsetRedline.center.title}>
                {sunsetRedline.center.rows.map((row) => (
                  <div key={row.key} className="sx-note-row">
                    <dt className="sunset-mono text-[11px] tracking-wide text-ink-muted uppercase">
                      {row.label}
                    </dt>
                    <dd className="text-[13px] font-semibold text-ink">
                      {row.value}
                    </dd>
                  </div>
                ))}
                <div className="sx-note-row sx-note-row--foot">
                  <dd className="sunset-mono inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted">
                    <ShieldCheck
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-vermilion"
                    />
                    {sunsetRedline.center.footer}
                  </dd>
                </div>
              </dl>
            </Reveal>
          </div>

          {/* The conviction */}
          <Reveal className="lg:col-span-5 self-start" delay={160}>
            <article className="sx-verdict">
              <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
                {sunsetRedline.right.label}
              </p>

              <div
                role="group"
                aria-label="Choose a stance"
                className="sx-stance mt-4"
              >
                {sunsetRedline.right.stances.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    aria-pressed={stance.key === entry.key}
                    onClick={() => setStance(entry)}
                    className={`sx-stance-btn ${
                      stance.key === entry.key ? "sx-stance-btn--on" : ""
                    }`}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>

              <div key={stance.key} className="sx-pane flex flex-1 flex-col">
                <blockquote className="sunset-serif mt-6 text-[22px] leading-snug text-ink sm:text-[26px]">
                  {stance.headline}
                </blockquote>
                <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">
                  {stance.body}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-5">
                <span className="sunset-mono text-[11px] tracking-wide text-ink-muted uppercase">
                  {sunsetRedline.right.footer}
                </span>
                <button
                  type="button"
                  onClick={() => void onCopy()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface-warm px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-dim"
                >
                  {copied ? (
                    <Check aria-hidden="true" className="h-3.5 w-3.5 text-vermilion" />
                  ) : (
                    <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {copied
                    ? sunsetRedline.right.copiedLabel
                    : sunsetRedline.right.copyLabel}
                </button>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
