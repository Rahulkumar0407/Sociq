"use client";

import { ArrowRight, Heart, MessageCircle, Sparkles } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { sunsetDiscovery } from "@/content/sunset";
import Reveal from "./Reveal";
import { formatCount } from "./helpers";
import ReactionFlow, { type FlowPiece } from "./social/ReactionFlow";
import { useStudio } from "./studio-context";
import { useToast } from "./Toast";

/** Signals that converge on the focused spark when a new one is picked. */
const SIGNAL_FLOW: readonly FlowPiece[] = [
  { glyph: "like", from: [30, 24], to: [74, 34], delay: 0 },
  { glyph: "repost", from: [34, 52], to: [80, 48], delay: 0.07 },
  { glyph: "reply", from: [28, 78], to: [76, 62], delay: 0.14 },
];

const AVATAR_TINTS: Record<string, string> = {
  architecture: "bg-aubergine",
  strategy: "bg-vermilion",
  founders: "bg-ink",
};

/**
 * Topic Radar — an editorial signal timeline and the one spark in focus.
 * Picking a row brings the conversation forward (with a small convergence of
 * reactions); the focused card keeps the like and the "Load Take" handoff
 * into the hero studio.
 */
export default function DiscoverySection() {
  const { toast } = useToast();
  const { loadTake } = useStudio();
  const [filter, setFilter] = useState<string>("all");
  const [selectedKey, setSelectedKey] = useState<string>(
    sunsetDiscovery.cards[0].key,
  );
  const [likedCards, setLikedCards] = useState<Record<string, boolean>>({});
  const [flow, setFlow] = useState(0);

  const cards = useMemo(
    () =>
      sunsetDiscovery.cards.filter(
        (card) => filter === "all" || card.key === filter,
      ),
    [filter],
  );

  const featured =
    sunsetDiscovery.cards.find((card) => card.key === selectedKey) ??
    cards[0] ??
    sunsetDiscovery.cards[0];
  const liked = likedCards[featured.key] ?? false;

  const onFilter = useCallback((key: string) => {
    setFilter(key);
    const next = sunsetDiscovery.cards.find(
      (card) => key === "all" || card.key === key,
    );
    if (next) setSelectedKey(next.key);
  }, []);

  const onPick = useCallback(
    (key: string) => {
      if (key === selectedKey) return;
      setSelectedKey(key);
      setFlow((count) => count + 1);
    },
    [selectedKey],
  );

  const onLoadTake = (card: (typeof sunsetDiscovery.cards)[number]) => {
    loadTake({ source: card.name, handle: card.handle, text: card.inject });
    toast("Take loaded into the studio");
    document
      .getElementById("hero")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section
      id="discovery"
      className="relative border-t border-ink/8 bg-surface-warm py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="max-w-3xl">
          <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
            {sunsetDiscovery.heading}
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
            {sunsetDiscovery.sub}
          </p>
        </Reveal>

        <div className="relative mt-12">
          <ReactionFlow
            fire={flow}
            pieces={SIGNAL_FLOW}
            className="sx-flow--discovery"
          />

          <div className="grid gap-10 lg:grid-cols-12">
            {/* The spark in focus — top on mobile, right on desktop */}
            <Reveal
              className="order-1 lg:order-2 lg:col-span-5"
              delay={60}
            >
              <article className="sx-feature">
                <div className="sx-feature-head">
                  <span className="sx-tag sx-tag--focus">
                    <Sparkles aria-hidden="true" className="h-3 w-3" />
                    {sunsetDiscovery.featuredLabel}
                  </span>
                  <span className="sx-tag sx-tag--theme">{featured.tag}</span>
                </div>

                <div aria-live="polite">
                  <blockquote className="sx-feature-quote sunset-serif">
                    {featured.quote}
                  </blockquote>
                  <p className="sx-feature-byline">
                    <span
                      aria-hidden="true"
                      className={`sx-feature-avatar ${AVATAR_TINTS[featured.key] ?? "bg-ink"}`}
                    >
                      {featured.initials}
                    </span>
                    <span className="sunset-mono text-xs text-ink-muted">
                      {featured.name} · {featured.handle}
                    </span>
                  </p>
                </div>

                <p className="sx-feature-context">
                  {sunsetDiscovery.contextLabel}: {featured.context}
                </p>

                <div className="sx-feature-actions">
                  <button
                    type="button"
                    aria-pressed={liked}
                    onClick={() =>
                      setLikedCards((state) => ({
                        ...state,
                        [featured.key]: !liked,
                      }))
                    }
                    aria-label={
                      liked
                        ? `Unlike ${featured.name}'s spark`
                        : `Like ${featured.name}'s spark`
                    }
                    className={`sx-feature-act ${liked ? "sx-feature-act--liked" : ""}`}
                  >
                    <Heart
                      aria-hidden="true"
                      className={`h-[18px] w-[18px] ${liked ? "fill-vermilion" : ""}`}
                    />
                    {formatCount(featured.likes + (liked ? 1 : 0))}
                  </button>
                  <span className="sx-feature-act sx-feature-act--static">
                    <MessageCircle aria-hidden="true" className="h-[18px] w-[18px]" />
                    {featured.comments}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoadTake(featured)}
                    aria-label={`Load ${featured.name}'s take into the studio`}
                    className="sx-feature-load"
                  >
                    {sunsetDiscovery.loadTake}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            </Reveal>

            {/* The timeline */}
            <Reveal className="order-2 lg:order-1 lg:col-span-7">
              <div
                role="group"
                aria-label="Filter signals by topic"
                className="flex flex-wrap gap-2"
              >
                {sunsetDiscovery.filters.map((entry) => {
                  const active = filter === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onFilter(entry.key)}
                      className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                        active
                          ? "border-ink bg-ink text-surface"
                          : "border-ink/15 bg-pure text-ink-muted hover:border-ink/40 hover:text-ink"
                      }`}
                    >
                      {entry.label}
                    </button>
                  );
                })}
              </div>

              <ul className="sx-timeline mt-6" aria-label={sunsetDiscovery.timelineLabel}>
                {cards.map((card) => {
                  const active = card.key === featured.key;
                  return (
                    <li key={card.key}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => onPick(card.key)}
                        className={`sx-timeline-row ${active ? "sx-timeline-row--on" : ""}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`sx-timeline-avatar ${AVATAR_TINTS[card.key] ?? "bg-ink"}`}
                        >
                          {card.initials}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="sx-timeline-title">
                            {card.name}
                            <span className="sx-timeline-handle">
                              {card.handle}
                            </span>
                          </span>
                          <span className="sx-timeline-quote">{card.quote}</span>
                        </span>
                        <span className="sx-timeline-meta">
                          <span className="sx-tag sx-tag--theme">{card.tag}</span>
                          <span className="sunset-mono text-[11px] text-ink-muted">
                            <Heart
                              aria-hidden="true"
                              className="mr-1 inline h-3 w-3 align-[-1px]"
                            />
                            {formatCount(card.likes)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
