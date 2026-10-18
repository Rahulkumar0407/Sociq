"use client";

import { Check, Copy } from "lucide-react";
import { useCallback, useState } from "react";
import { sunsetFormats } from "@/content/sunset";
import Reveal from "./Reveal";
import { copyToClipboard } from "./helpers";
import ReactionFlow, { type FlowPiece } from "./social/ReactionFlow";
import { useToast } from "./Toast";

/**
 * The mark every adaptation keeps — "latency with payroll". It is underlined
 * in all three proofs at rest, so the one idea stays findable while the
 * grammar around it changes.
 */
function MarkedText({ text, mark }: { text: string; mark: string }) {
  const [before, ...rest] = text.split(mark);
  const after = rest.join(mark);
  if (rest.length === 0) return <>{text}</>;
  return (
    <>
      {before}
      <mark className="sx-sync">{mark}</mark>
      {after}
    </>
  );
}

function PlatformBadge({
  platform,
}: {
  platform: "linkedin" | "twitter" | "instagram";
}) {
  if (platform === "instagram") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pink-500/10 text-pink-700">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px]"
          aria-hidden="true"
        >
          <rect x="2" y="2" width="20" height="20" rx="5.5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.6" cy="6.4" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-extrabold ${
        platform === "linkedin"
          ? "bg-sky-500/10 text-sky-700"
          : "bg-ink/6 text-ink"
      }`}
    >
      {platform === "linkedin" ? "in" : "X"}
    </span>
  );
}

/** Where the share motif lands after a platform's text is copied. */
const COPY_TARGETS: Record<string, readonly [number, number]> = {
  linkedin: [70, 44],
  twitter: [90, 50],
  instagram: [46, 90],
};

/**
 * Native adaptations — the adaptation press. The shared thesis sits on top;
 * below it the same conviction is set in three grammars at three scales:
 * the LinkedIn essay runs wide, the X post sits dark and tight, the
 * Instagram slide runs wide at the foot. Copying any proof sends a short
 * share motif from the thesis to that proof.
 */
export default function FormatsSection() {
  const { toast } = useToast();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [flow, setFlow] = useState(0);
  const [flowTarget, setFlowTarget] = useState<readonly [number, number]>([70, 44]);

  const onCopy = useCallback(
    async (key: string, text: string, doneLabel: string) => {
      const ok = await copyToClipboard(text);
      if (ok) {
        setCopiedKey(key);
        setFlowTarget(COPY_TARGETS[key] ?? [70, 44]);
        setFlow((count) => count + 1);
        toast(`${doneLabel} copied to clipboard`);
        window.setTimeout(() => setCopiedKey(null), 2000);
      } else {
        toast("Copy blocked — select the text to copy it");
      }
    },
    [toast],
  );

  const { linkedin, twitter, instagram, thesis } = sunsetFormats;
  const twitterChars = twitter.body.length;
  const shareFlow: readonly FlowPiece[] = [
    { glyph: "share", from: [22, 10], to: flowTarget, delay: 0 },
    { glyph: "repost", from: [30, 14], to: [flowTarget[0] - 6, flowTarget[1] + 5], delay: 0.09 },
  ];

  return (
    <section
      id="formats"
      className="relative border-t border-ink/8 bg-surface-warm py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="max-w-3xl">
          <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
            {sunsetFormats.heading}
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
            {sunsetFormats.sub}
          </p>
        </Reveal>

        <div className="relative mt-12">
          <ReactionFlow fire={flow} pieces={shareFlow} className="sx-flow--formats" />

          {/* The source conviction */}
          <Reveal>
            <p className="sx-thesis-line sunset-serif">
              <MarkedText text={thesis.line} mark={thesis.mark} />
            </p>
          </Reveal>

          <div className="sx-proofs mt-10 grid gap-6 lg:grid-cols-12">
            {/* LinkedIn — the wide essay */}
            <Reveal className="lg:col-span-7">
              <article className="sx-proof sx-proof--li">
                <header className="sx-proof-head">
                  <PlatformBadge platform="linkedin" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
                      {linkedin.platform}
                    </p>
                    <p className="text-[11px] text-ink-muted">{linkedin.format}</p>
                  </div>
                </header>
                <p className="sx-proof-body">
                  <MarkedText text={linkedin.body} mark={thesis.mark} />
                </p>
                <div className="sx-proof-foot">
                  <span className="sunset-mono text-[11px] text-ink-muted">
                    {linkedin.engagement}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void onCopy("linkedin", linkedin.body, linkedin.platform)
                    }
                    className="sx-copy"
                  >
                    {copiedKey === "linkedin" ? (
                      <Check aria-hidden="true" className="h-3.5 w-3.5 text-vermilion" />
                    ) : (
                      <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "linkedin"
                      ? linkedin.copiedLabel
                      : linkedin.action}
                  </button>
                </div>
              </article>
            </Reveal>

            {/* X — the dark, tight post */}
            <Reveal className="lg:col-span-5" delay={90}>
              <article className="sx-proof sx-proof--x">
                <header className="sx-proof-head">
                  <PlatformBadge platform="twitter" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#fff3da]">
                      {twitter.platform}
                    </p>
                    <p className="text-[11px] text-[#fff3da]/60">{twitter.format}</p>
                  </div>
                  <span className="sx-charcount">
                    {twitterChars} / 280
                  </span>
                </header>
                <p className="sx-proof-body">
                  <MarkedText text={twitter.body} mark={thesis.mark} />
                </p>
                <div className="sx-proof-foot">
                  <span className="sunset-mono text-[11px] text-[#fff3da]/60">
                    {twitter.engagement}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void onCopy("twitter", twitter.body, twitter.platform)
                    }
                    className="sx-copy sx-copy--dark"
                  >
                    {copiedKey === "twitter" ? (
                      <Check aria-hidden="true" className="h-3.5 w-3.5 text-gold" />
                    ) : (
                      <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "twitter"
                      ? twitter.copiedLabel
                      : twitter.action}
                  </button>
                </div>
              </article>
            </Reveal>

            {/* Instagram — the typographic slide, set wide */}
            <Reveal className="lg:col-span-12" delay={140}>
              <article className="sx-proof sx-proof--ig">
                <div className="sx-ig-slide">
                  <span className="sunset-mono text-[10px] tracking-[0.2em] text-white/80 uppercase">
                    Slide thesis
                  </span>
                  <p className="sunset-serif text-[30px] leading-[1.05] text-white">
                    {instagram.slideTitle}
                  </p>
                  <div className="flex items-end justify-between gap-3">
                    <span className="text-xs leading-snug text-white/85">
                      <MarkedText text={instagram.slideSub} mark={thesis.mark} />
                    </span>
                    <span className="sunset-mono text-sm font-bold whitespace-nowrap text-gold">
                      {instagram.index}
                    </span>
                  </div>
                </div>

                <div className="sx-ig-meta">
                  <header className="sx-proof-head">
                    <PlatformBadge platform="instagram" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">
                        {instagram.platform}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {instagram.format}
                      </p>
                    </div>
                  </header>
                  <div className="sx-proof-foot mt-auto">
                    <span className="sunset-mono text-[11px] text-ink-muted">
                      {instagram.engagement}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void onCopy(
                          "instagram",
                          `${instagram.slideTitle}\n${instagram.slideSub}`,
                          instagram.platform,
                        )
                      }
                      className="sx-copy"
                    >
                      {copiedKey === "instagram" ? (
                        <Check aria-hidden="true" className="h-3.5 w-3.5 text-vermilion" />
                      ) : (
                        <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === "instagram"
                        ? instagram.copiedLabel
                        : instagram.action}
                    </button>
                  </div>
                </div>
              </article>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
