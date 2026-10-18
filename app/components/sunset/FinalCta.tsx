"use client";

import { ArrowRight, Bookmark, Heart, MessageCircle, Repeat2 } from "lucide-react";
import { sunsetFinalCta, sunsetHero, sunsetSocial } from "@/content/sunset";
import { useInViewOnce } from "./inview";
import ReactionFlow, { type FlowPiece } from "./social/ReactionFlow";

/** One short propagation from the settled proof row — the page's last beat. */
const FINALE_FLOW: readonly FlowPiece[] = [
  { glyph: "like", from: [50, 34], to: [20, 10], delay: 0 },
  { glyph: "repost", from: [50, 34], to: [39, 2], delay: 0.07 },
  { glyph: "save", from: [50, 34], to: [61, 2], delay: 0.14 },
  { glyph: "reply", from: [50, 34], to: [80, 10], delay: 0.21 },
];

/**
 * The last act, back on the page's own sunlight: the Sunset Bands field in
 * CSS (no canvas), the offer, and the three platform grammars settling into
 * one aligned row — the same formats the hero introduced, now parked and
 * quiet. Decorative recap only: nothing here claims to be published.
 */
export default function FinalCta() {
  const { ref, seen } = useInViewOnce<HTMLDivElement>(0.25);
  const linkedin = sunsetHero.platforms.linkedin;
  const twitter = sunsetHero.platforms.twitter;
  const instagram = sunsetHero.platforms.instagram;

  return (
    <section
      id="cta"
      className={`sx-finale relative overflow-hidden ${seen ? "is-set" : ""}`}
    >
      <div aria-hidden="true" className="sx-bands" />
      <div aria-hidden="true" className="sx-band-sun" />

      <div className="relative mx-auto w-full max-w-[1440px] px-6 pt-20 pb-24 text-center lg:px-12 lg:pt-28 lg:pb-28">
        <p className="sx-finale-pill">{sunsetFinalCta.pill}</p>

        <h2 className="sunset-serif mx-auto mt-8 max-w-[18ch] text-[40px] leading-[1.05] tracking-[-0.02em] text-ink sm:text-[56px] lg:text-[64px]">
          {sunsetFinalCta.heading}
        </h2>

        <p className="sunset-serif mt-4 text-xl italic text-aubergine-dark sm:text-2xl">
          {sunsetFinalCta.serifLine}
        </p>

        <p className="mx-auto mt-6 max-w-[52ch] text-base leading-relaxed text-ink/80 sm:text-lg">
          {sunsetFinalCta.sub}
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <a
            href={sunsetFinalCta.primaryCta.href}
            className="sx-finale-cta group/cta"
          >
            {sunsetFinalCta.primaryCta.label}
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5"
            />
          </a>
          <a href={sunsetFinalCta.secondaryCta.href} className="sx-finale-ghost">
            {sunsetFinalCta.secondaryCta.label}
          </a>
        </div>

        {/* The three grammars, settled into one row */}
        <div ref={ref} className="relative mx-auto mt-16 max-w-[1080px]">
          <ReactionFlow
            fire={seen ? 1 : 0}
            pieces={FINALE_FLOW}
            className="sx-flow--finale"
          />
          <ul className="sx-proof-row" aria-hidden="true">
            <li className="sx-finale-card sx-finale-card--li" style={{ "--sx-lag": "0.05s" } as React.CSSProperties}>
              <header className="sx-finale-head">
                <span className="sx-finale-avatar bg-aubergine">
                  {sunsetSocial.creator.initials}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-[13px] font-bold text-ink">
                    {sunsetSocial.creator.name}
                  </span>
                  <span className="sunset-mono block text-[10px] text-ink-muted">
                    {sunsetSocial.creator.linkedinHeadline}
                  </span>
                </span>
              </header>
              <p className="sx-finale-body line-clamp-[5]">{linkedin.body}</p>
              <footer className="sx-finale-foot">
                <span className="sx-finale-stat">
                  <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.linkedin.likes}
                </span>
                <span className="sx-finale-stat">
                  <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.linkedin.comments}
                </span>
                <span className="sx-finale-stat">
                  <Repeat2 aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.linkedin.reposts}
                </span>
              </footer>
            </li>

            <li className="sx-finale-card sx-finale-card--x" style={{ "--sx-lag": "0.16s" } as React.CSSProperties}>
              <header className="sx-finale-head">
                <span className="sx-finale-avatar bg-[#fff3da]/15 text-[#fff3da]">
                  {sunsetSocial.creator.initials}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-[13px] font-bold text-[#fff3da]">
                    {sunsetSocial.creator.name}
                  </span>
                  <span className="sunset-mono block text-[10px] text-[#fff3da]/60">
                    @{sunsetSocial.creator.handle} · {sunsetSocial.creator.time}
                  </span>
                </span>
              </header>
              <p className="sx-finale-body sx-finale-body--x line-clamp-[6]">
                {twitter.body}
              </p>
              <footer className="sx-finale-foot">
                <span className="sx-finale-stat">
                  <Repeat2 aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.twitter.reposts}
                </span>
                <span className="sx-finale-stat">
                  <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.twitter.likes}
                </span>
                <span className="sx-finale-stat">
                  <Bookmark aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
              </footer>
            </li>

            <li className="sx-finale-card sx-finale-card--ig" style={{ "--sx-lag": "0.27s" } as React.CSSProperties}>
              <div className="sx-finale-slide">
                <span className="sunset-mono text-[9px] tracking-[0.2em] text-white/80 uppercase">
                  {instagram.meta}
                </span>
                <p className="sunset-serif text-[22px] leading-[1.05] text-white">
                  {instagram.title}
                </p>
                <span className="sunset-mono text-[11px] font-bold text-gold">
                  {instagram.index}
                </span>
              </div>
              <footer className="sx-finale-foot">
                <span className="sx-finale-stat">
                  <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.instagram.likes}
                </span>
                <span className="sx-finale-stat">
                  <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  {sunsetSocial.instagram.comments}
                </span>
              </footer>
            </li>
          </ul>
        </div>

        <p className="sx-finale-note">{sunsetFinalCta.note}</p>
      </div>
    </section>
  );
}
