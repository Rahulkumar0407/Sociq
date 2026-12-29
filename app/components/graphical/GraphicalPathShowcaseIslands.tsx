"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";

type Platform = "insta" | "x" | "linkedin";

const PLATFORM_IDS: readonly Platform[] = ["insta", "x", "linkedin"];

function isPlatform(value: string | undefined): value is Platform {
  return value === "insta" || value === "x" || value === "linkedin";
}

function getStage(): HTMLElement | null {
  return document.getElementById("path-showcase-stage");
}

/* --------------------------------------------------------------------------
   Shared liked-state stores keep the like buttons and their remote count
   labels in sync without wrapping either card region in a larger island.
   -------------------------------------------------------------------------- */

function createToggleStore() {
  let value = false;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return value;
    },
    getServerSnapshot() {
      return false;
    },
    set(next: boolean) {
      if (value === next) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const instaLikedStore = createToggleStore();
const linkedinLikedStore = createToggleStore();

function useInstaLiked() {
  return useSyncExternalStore(
    instaLikedStore.subscribe,
    instaLikedStore.getSnapshot,
    instaLikedStore.getServerSnapshot,
  );
}

function useLinkedinLiked() {
  return useSyncExternalStore(
    linkedinLikedStore.subscribe,
    linkedinLikedStore.getSnapshot,
    linkedinLikedStore.getServerSnapshot,
  );
}

/* --------------------------------------------------------------------------
   Mobile platform tabs (< 768px)
   -------------------------------------------------------------------------- */

const TABS: ReadonlyArray<{
  id: Platform;
  label: string;
  activeClass: string;
}> = [
  {
    id: "linkedin",
    label: "LinkedIn · Active",
    activeClass: "bg-[#0A66C2] text-white shadow-md shadow-[#0A66C2]/30",
  },
  {
    id: "x",
    label: "X · Soon",
    activeClass: "bg-black text-white shadow-md shadow-black/30",
  },
  {
    id: "insta",
    label: "Instagram · Soon",
    activeClass: "bg-[#E1306C] text-white shadow-md shadow-[#E1306C]/30",
  },
];

export function MobilePlatformTabs() {
  const [active, setActive] = useState<Platform>("linkedin");

  useEffect(() => {
    const stage = getStage();
    if (!stage) return;
    const sync = () => {
      const value = stage.dataset.active;
      if (isPlatform(value)) setActive((prev) => (prev === value ? prev : value));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(stage, { attributes: true, attributeFilter: ["data-active"] });
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex md:hidden flex-wrap items-center justify-center gap-2 mb-6 relative z-30">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={active === tab.id}
          onClick={() => {
            setActive(tab.id);
            const stage = getStage();
            if (stage) stage.dataset.active = tab.id;
          }}
          className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-all ${
            active === tab.id ? tab.activeClass : "bg-black/5 text-zinc-700 hover:bg-black/10"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------------------
   Desktop 3D tilt + card click -> data-active enhancer (renders nothing)
   -------------------------------------------------------------------------- */

export function PathStageEnhancer() {
  useEffect(() => {
    const stage = getStage();
    if (!stage) return;
    const tiltEl = stage.querySelector<HTMLElement>(".path-stage-tilt");
    const desktopMq = window.matchMedia("(min-width: 768px)");
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointerMq = window.matchMedia("(hover: hover) and (pointer: fine)");

    const resetTilt = () => {
      if (!tiltEl) return;
      tiltEl.style.removeProperty("--path-tilt-x");
      tiltEl.style.removeProperty("--path-tilt-y");
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (!desktopMq.matches || reducedMq.matches || !finePointerMq.matches || !tiltEl) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      tiltEl.style.setProperty("--path-tilt-x", `${-(y * 8)}deg`);
      tiltEl.style.setProperty("--path-tilt-y", `${x * 10}deg`);
    };

    const handleMouseLeave = () => resetTilt();

    const handleMediaChange = () => {
      if (!desktopMq.matches || reducedMq.matches || !finePointerMq.matches) resetTilt();
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("button, a, input, label, textarea, select, [role='button']")) return;
      const card = target.closest<HTMLElement>("[data-card]");
      if (!card || !stage.contains(card)) return;
      const next = card.dataset.card;
      if (isPlatform(next)) stage.dataset.active = next;
    };

    stage.addEventListener("mousemove", handleMouseMove);
    stage.addEventListener("mouseleave", handleMouseLeave);
    stage.addEventListener("click", handleClick);
    desktopMq.addEventListener("change", handleMediaChange);
    reducedMq.addEventListener("change", handleMediaChange);
    finePointerMq.addEventListener("change", handleMediaChange);

    return () => {
      stage.removeEventListener("mousemove", handleMouseMove);
      stage.removeEventListener("mouseleave", handleMouseLeave);
      stage.removeEventListener("click", handleClick);
      desktopMq.removeEventListener("change", handleMediaChange);
      reducedMq.removeEventListener("change", handleMediaChange);
      finePointerMq.removeEventListener("change", handleMediaChange);
      resetTilt();
    };
  }, []);

  return null;
}

/* --------------------------------------------------------------------------
   Instagram card islands
   -------------------------------------------------------------------------- */

export function InstagramMediaSlide() {
  const [slide, setSlide] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = rootRef.current?.closest<HTMLElement>('[data-card="insta"]');
    if (card) card.dataset.instaSlide = String(slide);
  }, [slide]);

  const advance = useCallback(() => setSlide((prev) => (prev + 1) % 3), []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      advance();
    }
  };

  return (
    <div
      ref={rootRef}
      role="button"
      tabIndex={0}
      aria-label="Next slide"
      onClick={advance}
      onKeyDown={handleKeyDown}
      className="relative h-[255px] bg-[#0c0d14] text-white p-5 flex flex-col justify-between overflow-hidden cursor-pointer select-none group"
    >
      {/* Vibrant ambient backdrop */}
      <div className="absolute top-0 right-0 w-44 h-44 rounded-full bg-[#FFC24B]/18 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-44 h-44 rounded-full bg-[#F4664D]/20 blur-3xl pointer-events-none" />

      {/* Top status bar inside post media */}
      <div className="relative z-10 flex items-center justify-between">
        <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-white/10 text-[#FFC24B] border border-[#FFC24B]/30 backdrop-blur-xs">
          {slide === 0 ? "Design Tip" : slide === 1 ? "Learning Tip" : "Writing Tip"}
        </span>
        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono text-zinc-300 bg-black/40 border border-white/10">
          {slide + 1}/3
        </span>
      </div>

      {/* Slide Content Dynamic Switcher */}
      <div className="relative z-10 my-auto text-left transition-all duration-300">
        {slide === 0 && (
          <>
            <p className="text-[10px] uppercase tracking-widest text-[#F4664D] font-bold mb-1.5 flex items-center gap-1">
              <span>Simple Interfaces</span>
            </p>
            <p className="text-[14px] leading-snug font-semibold text-white/95 tracking-tight font-serif italic mb-3">
              “A good interface doesn’t need more buttons. It needs the right buttons in the right places.”
            </p>
            <div className="p-2 rounded-lg bg-white/[0.06] border border-white/10 text-[10px] flex items-center justify-between">
              <span className="text-zinc-600">❌ Adding more clutter: <span className="text-zinc-300">Hard to use</span></span>
              <span className="text-[#FFC24B] font-semibold">✨ Clean layout: Clear & helpful</span>
            </div>
          </>
        )}

        {slide === 1 && (
          <>
            <p className="text-[10px] uppercase tracking-widest text-[#38BDF8] font-bold mb-1.5">
              Learning by Explaining
            </p>
            <p className="text-[13.5px] leading-snug font-semibold text-white/95 tracking-tight mb-2">
              “The easiest way to remember something you learned is to explain it in your own words to someone else.”
            </p>
            <div className="p-2 rounded-lg bg-white/[0.06] border border-white/10 text-[10px] text-zinc-300 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                <span>State the main idea in one simple sentence</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FFC24B]" />
                <span>Skip jargon so anyone can understand</span>
              </div>
            </div>
          </>
        )}

        {slide === 2 && (
          <>
            <p className="text-[10px] uppercase tracking-widest text-[#10B981] font-bold mb-1.5">
              Daily Work Notes
            </p>
            <p className="text-[13.5px] leading-snug font-semibold text-white/95 tracking-tight mb-2">
              “Your best posts are already in the problems you solved today. Just share what happened and what worked.”
            </p>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="p-2 rounded bg-white/[0.06] border border-white/10">
                <span className="text-zinc-600 block text-[9px]">FORMATS CREATED</span>
                <span className="text-white font-bold text-xs">3 apps at once</span>
              </div>
              <div className="p-2 rounded bg-white/[0.06] border border-white/10">
                <span className="text-zinc-600 block text-[9px]">WRITING TIME</span>
                <span className="text-[#10B981] font-bold text-xs">Under 5 mins</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom slide info & pagination dots */}
      <div className="relative z-10 flex items-center justify-between pt-2 border-t border-white/10 text-[10px] text-zinc-600">
        <span className="flex items-center gap-1.5 font-mono text-[#10B981] text-[10px]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
          Written in your own voice
        </span>
        <div className="flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full transition-all ${slide === 0 ? "w-3 bg-white" : "bg-white/40"}`} />
          <span className={`w-1.5 h-1.5 rounded-full transition-all ${slide === 1 ? "w-3 bg-white" : "bg-white/40"}`} />
          <span className={`w-1.5 h-1.5 rounded-full transition-all ${slide === 2 ? "w-3 bg-white" : "bg-white/40"}`} />
        </div>
      </div>
    </div>
  );
}

export function InstagramLikeButton() {
  const liked = useInstaLiked();
  return (
    <button
      type="button"
      onClick={() => instaLikedStore.set(!instaLikedStore.getSnapshot())}
      className="transition-transform active:scale-125"
      aria-label="Like post"
      aria-pressed={liked}
    >
      <svg
        className={`w-[22px] h-[22px] transition-colors ${
          liked ? "fill-[#FF3040] text-[#FF3040]" : "fill-none stroke-zinc-900 stroke-[1.8]"
        }`}
        viewBox="0 0 24 24"
      >
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    </button>
  );
}

export function InstagramLikeCount() {
  const liked = useInstaLiked();
  return <>{liked ? "4,893 others" : "4,892 others"}</>;
}

export function InstagramSaveButton() {
  const [saved, setSaved] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setSaved((prev) => !prev)}
      className="transition-transform active:scale-110"
      aria-label="Save"
      aria-pressed={saved}
    >
      <svg
        className={`w-[21px] h-[21px] transition-colors ${
          saved ? "fill-zinc-900 text-zinc-900" : "fill-none stroke-zinc-900 stroke-[1.8]"
        }`}
        viewBox="0 0 24 24"
      >
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/* --------------------------------------------------------------------------
   X card islands
   -------------------------------------------------------------------------- */

export function XMetricsButtons() {
  const [retweeted, setRetweeted] = useState(false);
  const [liked, setLiked] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);

  return (
    <>
      {/* Reposts */}
      <button
        type="button"
        onClick={() => setRetweeted((prev) => !prev)}
        className={`flex items-center gap-1.5 transition-colors ${
          retweeted ? "text-[#00BA7C]" : "hover:text-[#00BA7C]"
        }`}
        aria-label="Repost"
        aria-pressed={retweeted}
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M17 2l4 4-4 4" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <path d="M7 22l-4-4 4-4" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
        <span>{retweeted ? "343" : "342"}</span>
      </button>

      {/* Likes */}
      <button
        type="button"
        onClick={() => setLiked((prev) => !prev)}
        className={`flex items-center gap-1.5 transition-colors ${
          liked ? "text-[#F91880]" : "hover:text-[#F91880]"
        }`}
        aria-label="Like"
        aria-pressed={liked}
      >
        <svg
          className={`w-4 h-4 transition-transform active:scale-125 ${
            liked ? "fill-[#F91880]" : "fill-none stroke-currentColor stroke-[1.8]"
          }`}
          viewBox="0 0 24 24"
        >
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
        <span>{liked ? "2,895" : "2,894"}</span>
      </button>

      {/* Bookmark */}
      <button
        type="button"
        onClick={() => setBookmarked((prev) => !prev)}
        className={`flex items-center gap-1.5 transition-colors ${
          bookmarked ? "text-[#1d9bf0]" : "hover:text-[#1d9bf0]"
        }`}
        aria-label="Bookmark"
        aria-pressed={bookmarked}
      >
        <svg
          className={`w-4 h-4 ${bookmarked ? "fill-[#1d9bf0]" : "fill-none stroke-currentColor stroke-[1.8]"}`}
          viewBox="0 0 24 24"
        >
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
        <span>{bookmarked ? "895" : "894"}</span>
      </button>
    </>
  );
}

/* --------------------------------------------------------------------------
   LinkedIn card islands
   -------------------------------------------------------------------------- */

export function LinkedInFollowButton() {
  const [followed, setFollowed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setFollowed((prev) => !prev)}
      className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 ${
        followed
          ? "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
          : "text-[#0A66C2] border border-[#0A66C2] hover:bg-[#0A66C2]/10"
      }`}
      aria-pressed={followed}
    >
      <span>{followed ? "✓ Following" : "+ Follow"}</span>
    </button>
  );
}

export function LinkedInPdfViewer() {
  const [slide, setSlide] = useState(0);

  const nextSlide = useCallback(() => setSlide((prev) => (prev + 1) % 3), []);
  const prevSlide = useCallback(() => setSlide((prev) => (prev > 0 ? prev - 1 : 2)), []);

  const handleSlideKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      nextSlide();
    }
  };

  return (
    <div className="mx-4 my-1 rounded-xl bg-zinc-50 border border-black/10 overflow-hidden text-left shadow-xs">
      {/* Document Header bar */}
      <div className="px-3 py-1.5 bg-zinc-100/90 border-b border-black/5 flex items-center justify-between text-[10px] text-zinc-600">
        <span className="flex items-center gap-1 font-medium truncate">
          <span>📄</span>
          <span className="font-mono">Sharing_Real_Work_Stories.pdf</span>
        </span>
        <span className="text-zinc-600 font-mono shrink-0">8 pages</span>
      </div>

      {/* Active Document Page */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Next page"
        onClick={nextSlide}
        onKeyDown={handleSlideKeyDown}
        className="h-28 bg-gradient-to-br from-[#120912] via-[#2B0F20] to-[#1F0717] p-3.5 flex flex-col justify-between text-white relative cursor-pointer select-none"
      >
        <div className="flex items-center justify-between text-[9px] text-white/70">
          <span className="font-mono uppercase tracking-wider text-[#FFC24B] font-bold">
            {slide === 0 ? "Tip #1" : slide === 1 ? "Tip #2" : "Tip #3"}
          </span>
          <span className="font-mono">Page {slide + 1} of 8</span>
        </div>
        <div>
          <p className="font-serif italic text-[13px] text-white/95 leading-snug">
            {slide === 0
              ? "“Tip 1: Show how you solve problems”"
              : slide === 1
              ? "“Tip 2: Talk about the real trade-offs”"
              : "“Tip 3: Share what you learned”"}
          </p>
          <p className="text-[9.5px] text-zinc-600 mt-0.5">
            {slide === 0
              ? "People connect with your thinking and choices, not just a list of tools."
              : slide === 1
              ? "Every project has constraints. Explaining your decisions makes your post valuable."
              : "The best insights come from fixing mistakes and adapting as you build."}
          </p>
        </div>
        <div className="flex items-center justify-between text-[9px] text-zinc-600 border-t border-white/10 pt-1">
          <span className="text-zinc-300 font-mono">SOCIQ Guide</span>
          <span className="text-[#10B981] font-mono">● Written in your own voice</span>
        </div>
      </div>

      {/* Document Controller / Navigation Bar */}
      <div className="p-2.5 bg-white flex items-center justify-between text-xs border-t border-black/5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevSlide}
            className="w-6 h-6 rounded-md hover:bg-zinc-100 flex items-center justify-center text-zinc-700 font-bold"
            aria-label="Previous page"
          >
            ‹
          </button>
          <span className="text-[11px] font-mono text-zinc-600">
            Page {slide + 1} of 8
          </span>
          <button
            type="button"
            onClick={nextSlide}
            className="w-6 h-6 rounded-md hover:bg-zinc-100 flex items-center justify-center text-zinc-700 font-bold"
            aria-label="Next page"
          >
            ›
          </button>
        </div>
        <span className="text-zinc-600 text-xs font-mono">⛶ Expand</span>
      </div>
    </div>
  );
}

export function LinkedInLikeButton() {
  const liked = useLinkedinLiked();
  return (
    <button
      type="button"
      onClick={() => linkedinLikedStore.set(!linkedinLikedStore.getSnapshot())}
      className={`flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors ${
        liked ? "text-[#0A66C2] font-semibold" : ""
      }`}
      aria-pressed={liked}
    >
      <span className="text-sm">👍</span>
      <span>{liked ? "Liked" : "Like"}</span>
    </button>
  );
}

export function LinkedInLikeCount() {
  const liked = useLinkedinLiked();
  return <>{liked ? "You and 842 others" : "Satya Nadella and 842 others"}</>;
}
