"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import SociqLogo from "@/app/components/ui/SociqLogo";

export default function GraphicalPathShowcase() {
  const [activeCard, setActiveCard] = useState<"insta" | "x" | "linkedin">("linkedin");
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onMq = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("resize", check);
      mq.removeEventListener("change", onMq);
    };
  }, []);

  // Interactive states for real feeling
  const [instaLiked, setInstaLiked] = useState(false);
  const [instaSaved, setInstaSaved] = useState(false);
  const [instaSlide, setInstaSlide] = useState(0);

  const [xLiked, setXLiked] = useState(false);
  const [xRetweeted, setXRetweeted] = useState(false);
  const [xBookmarked, setXBookmarked] = useState(false);

  const [linkedinLiked, setLinkedinLiked] = useState(false);
  const [linkedinFollowed, setLinkedinFollowed] = useState(false);
  const [linkedinSlide, setLinkedinSlide] = useState(0);

  // 3D Parallax Tilt Tracking
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || isMobile || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -(y * 8), y: x * 10 });
  }, [prefersReducedMotion, isMobile]);

  const handleMouseLeave = useCallback(() => {
    setTilt({ x: 0, y: 0 });
    setHoveredCard(null);
  }, []);

  return (
    <section className="relative w-full pt-6 pb-24 sm:pb-36 px-4 sm:px-8 overflow-hidden select-none">
      {/* Background Ambient Glow — Static Sunset Colors */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[850px] sm:w-[1100px] h-[550px] rounded-full bg-gradient-to-tr from-[#824880]/15 via-[#EB6101]/18 to-[#F8B500]/18 blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      {/* Mobile Platform Switcher Tabs (< 768px) */}
      <div className="flex md:hidden flex-wrap items-center justify-center gap-2 mb-6 relative z-30">
        <button
          type="button"
          onClick={() => setActiveCard("linkedin")}
          className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-all ${
            activeCard === "linkedin"
              ? "bg-[#0A66C2] text-white shadow-md shadow-[#0A66C2]/30"
              : "bg-black/5 text-zinc-700 hover:bg-black/10"
          }`}
        >
          LinkedIn · Active
        </button>
        <button
          type="button"
          onClick={() => setActiveCard("x")}
          className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-all ${
            activeCard === "x"
              ? "bg-black text-white shadow-md shadow-black/30"
              : "bg-black/5 text-zinc-700 hover:bg-black/10"
          }`}
        >
          X · Soon
        </button>
        <button
          type="button"
          onClick={() => setActiveCard("insta")}
          className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-all ${
            activeCard === "insta"
              ? "bg-[#E1306C] text-white shadow-md shadow-[#E1306C]/30"
              : "bg-black/5 text-zinc-700 hover:bg-black/10"
          }`}
        >
          Instagram · Soon
        </button>
      </div>

      {/* Main 3D Stage Container — 3 authentic fanned social cards */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="max-w-[1280px] mx-auto min-h-[580px] sm:min-h-[640px] md:min-h-[740px] lg:min-h-[820px] relative flex items-center justify-center cursor-default"
        style={{ perspective: "1400px" }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center transition-transform duration-300 ease-out"
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          }}
        >
          {/* ========================================================= */}
          {/* CARD 1: INSTAGRAM SCREEN (Left Card, Authentic Platform)  */}
          {/* ========================================================= */}
          <div
            onMouseEnter={() => setHoveredCard("insta")}
            onClick={() => setActiveCard("insta")}
            className={`absolute rounded-2xl bg-white text-[#171717] border border-black/10 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-xl ${
              activeCard === "insta" ? "z-30 md:z-10" : "z-10"
            }`}
            style={{
              width: isMobile ? "min(340px, calc(100vw - 32px))" : "360px",
              height: "545px",
              boxShadow:
                hoveredCard === "insta"
                  ? "0 40px 100px -10px rgba(225, 48, 108, 0.28), 0 20px 40px -10px rgba(0,0,0,0.18)"
                  : "0 24px 60px -8px rgba(0, 0, 0, 0.16), 0 4px 12px rgba(0, 0, 0, 0.06)",
              transformOrigin: isMobile ? "50% 50%" : "106% 51%",
              transform: isMobile
                ? activeCard === "insta"
                  ? "translateX(0px) translateY(0px) scale(1)"
                  : "translateX(0px) translateY(16px) scale(0.92)"
                : hoveredCard === "insta"
                  ? "translateX(-230px) translateY(10px) translateZ(220px) rotate(0deg) scale(1.04)"
                  : "translateX(-230px) translateY(45px) translateZ(10px) rotate(-12deg)",
              opacity: isMobile
                ? activeCard === "insta"
                  ? 1
                  : 0
                : hoveredCard && hoveredCard !== "insta"
                  ? 0.85
                  : 1,
              pointerEvents: isMobile && activeCard !== "insta" ? "none" : "auto",
            }}
          >
            {/* Instagram Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-100 bg-white">
              <div className="flex items-center gap-2.5">
                {/* Official Multi-Stop IG Story Gradient Ring */}
                <div className="w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] shadow-xs">
                  <div className="w-full h-full rounded-full bg-white p-[1.5px] flex items-center justify-center">
                    <SociqLogo variant="mark" size="sm" theme="light" />
                  </div>
                </div>
                <div className="text-left leading-tight">
                  <div className="flex items-center gap-1">
                    <span className="text-[12.5px] font-bold text-zinc-900 tracking-tight">sociq.ai</span>
                    {/* Official Blue Verified Badge SVG */}
                    <svg className="w-3.5 h-3.5 text-[#0095F6] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.8 14.2l-3.6-3.6 1.4-1.4 2.2 2.2 6.2-6.2 1.4 1.4-7.6 7.6z" />
                    </svg>
                  </div>
                  <div className="flex items-center gap-1 text-[10.5px] text-zinc-600 font-normal">
                    <svg className="w-2.5 h-2.5 text-zinc-600" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                    </svg>
                    <span>Original audio · sociq.ai</span>
                  </div>
                </div>
              </div>

              {/* Coming Soon badge + Menu */}
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase tracking-wider bg-zinc-100 text-zinc-600 border border-black/8">
                  Coming Soon
                </span>
                <button type="button" className="text-zinc-700 hover:text-black p-1" aria-label="More options">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="12" r="1.75" />
                    <circle cx="5" cy="12" r="1.75" />
                    <circle cx="19" cy="12" r="1.75" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Instagram Visual Media Slide (High-Density Founder Deck Carousel) */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                setInstaSlide((prev) => (prev + 1) % 3);
              }}
              className="relative h-[255px] bg-[#0c0d14] text-white p-5 flex flex-col justify-between overflow-hidden cursor-pointer select-none group"
            >
              {/* Vibrant ambient backdrop */}
              <div className="absolute top-0 right-0 w-44 h-44 rounded-full bg-[#FFC24B]/18 blur-3xl pointer-events-none" />
              <div className="absolute bottom-0 left-0 w-44 h-44 rounded-full bg-[#F4664D]/20 blur-3xl pointer-events-none" />

              {/* Top status bar inside post media */}
              <div className="relative z-10 flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-white/10 text-[#FFC24B] border border-[#FFC24B]/30 backdrop-blur-xs">
                  {instaSlide === 0 ? "Design Tip" : instaSlide === 1 ? "Learning Tip" : "Writing Tip"}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono text-zinc-300 bg-black/40 border border-white/10">
                  {instaSlide + 1}/3
                </span>
              </div>

              {/* Slide Content Dynamic Switcher */}
              <div className="relative z-10 my-auto text-left transition-all duration-300">
                {instaSlide === 0 && (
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

                {instaSlide === 1 && (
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

                {instaSlide === 2 && (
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
                  <span className={`w-1.5 h-1.5 rounded-full transition-all ${instaSlide === 0 ? "w-3 bg-white" : "bg-white/40"}`} />
                  <span className={`w-1.5 h-1.5 rounded-full transition-all ${instaSlide === 1 ? "w-3 bg-white" : "bg-white/40"}`} />
                  <span className={`w-1.5 h-1.5 rounded-full transition-all ${instaSlide === 2 ? "w-3 bg-white" : "bg-white/40"}`} />
                </div>
              </div>
            </div>

            {/* Instagram Action Bar with Authentic Icons */}
            <div className="px-3.5 pt-2.5 flex items-center justify-between text-zinc-800">
              <div className="flex items-center gap-4">
                {/* Like Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInstaLiked((prev) => !prev);
                  }}
                  className="transition-transform active:scale-125"
                  aria-label="Like post"
                >
                  <svg
                    className={`w-[22px] h-[22px] transition-colors ${
                      instaLiked ? "fill-[#FF3040] text-[#FF3040]" : "fill-none stroke-zinc-900 stroke-[1.8]"
                    }`}
                    viewBox="0 0 24 24"
                  >
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </button>

                {/* Instagram Comment Bubble */}
                <button type="button" className="text-zinc-900 hover:text-zinc-600" aria-label="Comment">
                  <svg className="w-[21px] h-[21px] fill-none stroke-currentColor stroke-[1.8]" viewBox="0 0 24 24">
                    <path d="M20.656 17.008a9.993 9.993 0 10-3.59 3.615L22 22z" strokeLinejoin="round" />
                  </svg>
                </button>

                {/* Instagram Paper Airplane Share */}
                <button type="button" className="text-zinc-900 hover:text-zinc-600" aria-label="Share">
                  <svg className="w-[21px] h-[21px] fill-none stroke-currentColor stroke-[1.8]" viewBox="0 0 24 24">
                    <path d="M22 2L11 13" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M22 2L15 22L11 13L2 9L22 2Z" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {/* Instagram Centered Carousel Indicator Dots */}
              <div className="flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${instaSlide === 0 ? "bg-[#0095F6]" : "bg-zinc-300"}`} />
                <span className={`w-1.5 h-1.5 rounded-full ${instaSlide === 1 ? "bg-[#0095F6]" : "bg-zinc-300"}`} />
                <span className={`w-1.5 h-1.5 rounded-full ${instaSlide === 2 ? "bg-[#0095F6]" : "bg-zinc-300"}`} />
              </div>

              {/* Instagram Bookmark Ribbon */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInstaSaved((prev) => !prev);
                }}
                className="transition-transform active:scale-110"
                aria-label="Save"
              >
                <svg
                  className={`w-[21px] h-[21px] transition-colors ${
                    instaSaved ? "fill-zinc-900 text-zinc-900" : "fill-none stroke-zinc-900 stroke-[1.8]"
                  }`}
                  viewBox="0 0 24 24"
                >
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            {/* Instagram Likes, Avatars & Caption */}
            <div className="px-3.5 pt-2 text-left text-xs text-zinc-900">
              <div className="flex items-center gap-1.5 mb-1">
                <div className="flex -space-x-1.5">
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 border border-white text-[8px] font-bold text-white flex items-center justify-center">S</div>
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 border border-white text-[8px] font-bold text-white flex items-center justify-center">P</div>
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-500 border border-white text-[8px] font-bold text-white flex items-center justify-center">A</div>
                </div>
                <p className="text-[11.5px] text-zinc-900">
                  Liked by <strong className="font-semibold">sama</strong> and <strong className="font-semibold">{instaLiked ? "4,893 others" : "4,892 others"}</strong>
                </p>
              </div>

              <p className="text-[11px] leading-snug line-clamp-2 text-zinc-800">
                <span className="font-bold text-zinc-900 mr-1">sociq.ai</span>
                Stop spending hours staring at a blank screen. Your best stories come from the fun things you figure out every single day!
              </p>

              <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-600">
                <span>View all 148 comments</span>
                <span className="text-[9px] uppercase tracking-wider font-mono">2h ago</span>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* CARD 2: X / TWITTER SCREEN (Middle Card, Authentic Dark)  */}
          {/* ========================================================= */}
          <div
            onMouseEnter={() => setHoveredCard("x")}
            onClick={() => setActiveCard("x")}
            className={`absolute rounded-2xl bg-[#000000] text-white border border-[#2f3336]/80 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-2xl ${
              activeCard === "x" ? "z-30 md:z-20" : "z-20"
            }`}
            style={{
              width: isMobile ? "min(340px, calc(100vw - 32px))" : "405px",
              height: "580px",
              boxShadow:
                hoveredCard === "x"
                  ? "0 40px 110px -10px rgba(255, 194, 75, 0.25), 0 20px 40px -10px rgba(0,0,0,0.5)"
                  : "0 36px 100px -8px rgba(0, 0, 0, 0.45), 0 6px 16px rgba(0, 0, 0, 0.25)",
              transformOrigin: isMobile ? "50% 50%" : "57% 68%",
              transform: isMobile
                ? activeCard === "x"
                  ? "translateX(0px) translateY(0px) scale(1)"
                  : "translateX(0px) translateY(16px) scale(0.92)"
                : hoveredCard === "x"
                  ? "translateX(-30px) translateY(-25px) translateZ(240px) rotate(0deg) scale(1.04)"
                  : "translateX(-30px) translateY(-10px) translateZ(60px) rotate(-6deg)",
              opacity: isMobile
                ? activeCard === "x"
                  ? 1
                  : 0
                : hoveredCard && hoveredCard !== "x"
                  ? 0.85
                  : 1,
              pointerEvents: isMobile && activeCard !== "x" ? "none" : "auto",
            }}
          >
            {/* Ambient Background Glow */}
            <div className="absolute top-0 right-0 w-48 h-48 rounded-full bg-[#FFC24B]/10 blur-3xl pointer-events-none" />

            {/* X Header */}
            <div className="p-3.5 pb-2 flex items-start justify-between">
              <div className="flex items-start gap-3">
                {/* X Circular Avatar */}
                <div className="w-10 h-10 rounded-full bg-[#181A20] border border-white/10 flex items-center justify-center p-1.5 shadow-sm">
                  <SociqLogo variant="mark" size="md" theme="dark" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[14px] text-white">SOCIQ</span>
                    {/* Official Gold Verified Org Checkmark for X */}
                    <svg className="w-4 h-4 text-[#E7B956] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2l2.4 2.4 3.4-.4 1 3.2 3.2 1.2-.4 3.4 2.4 2.4-2.4 2.4.4 3.4-3.2 1.2-1 3.2-3.4-.4L12 22l-2.4-2.4-3.4.4-1-3.2-3.2-1.2.4-3.4L0 12l2.4-2.4-.4-3.4 3.2-1.2 1-3.2 3.4.4L12 2zm-1 14.5l6-6-1.4-1.4-4.6 4.6-2.6-2.6-1.4 1.4 4 4z" />
                    </svg>
                    <span className="text-[#71767B] text-[13px]">@sociq</span>
                    <span className="text-[#71767B] text-[13px]">· 42m</span>
                  </div>
                  <p className="text-[11px] text-[#FFC24B]/90 font-mono">Create posts that sound like you</p>
                </div>
              </div>

              {/* Coming Soon badge + Modern X Logo */}
              <div className="flex items-center gap-2 text-zinc-600">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15">
                  Coming Soon
                </span>
                <svg className="w-3.5 h-3.5 text-zinc-300" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </div>
            </div>

            {/* X Post Body */}
            <div className="px-4 text-left text-[13px] leading-relaxed text-[#e7e9ea]">
              <p className="mb-2">
                I spent an hour debugging an issue today. The fix was one line of code.
              </p>
              <p className="mb-2">
                Understanding why it worked took much longer.
              </p>
              <p className="text-zinc-600 text-xs">
                The best lessons don’t come from textbooks. They come from the small problems you solve every day.
              </p>
            </div>

            {/* Authentic Embedded X Link Preview Card */}
            <div className="mx-4 my-2.5 rounded-2xl border border-[#2f3336] bg-[#0c0d12] overflow-hidden text-left hover:border-zinc-600 transition-colors">
              <div className="h-28 bg-gradient-to-br from-[#1b101f] via-[#100a14] to-[#0c0d14] p-3 flex flex-col justify-between relative overflow-hidden">
                <div className="absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-[#FFC24B]/10 blur-xl pointer-events-none" />
                <div className="flex items-center justify-between text-[9.5px]">
                  <span className="font-mono text-[#F4664D] uppercase tracking-wider flex items-center gap-1 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F4664D] animate-ping" />
                    Daily Work to Post
                  </span>
                  <span className="font-mono text-zinc-600">SOCIQ Guide</span>
                </div>
                <div>
                  <p className="text-white font-bold text-[13px] tracking-tight">
                    How to Turn Everyday Work into Posts People Read
                  </p>
                  <p className="text-zinc-600 text-[10px] mt-0.5">
                    A simple guide to sharing real lessons and ideas without staring at a blank screen.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[9.5px] text-zinc-600 pt-1.5 border-t border-white/10 font-mono">
                  <span>Drafting: <strong className="text-white">2 mins</strong></span>
                  <span>Tone: <strong className="text-[#FFC24B]">Your own</strong></span>
                  <span>Platforms: <strong className="text-[#10B981]">3 apps</strong></span>
                </div>
              </div>
              <div className="p-2.5 bg-[#08080a] border-t border-[#2f3336]/60">
                <p className="text-[11px] text-zinc-600 font-mono">sociq.ai/guides/daily-work</p>
                <p className="text-xs font-semibold text-zinc-200">Turning Everyday Work into Good Posts</p>
              </div>
            </div>

            {/* X Post Timestamp & View Count */}
            <div className="px-4 pt-1 flex items-center gap-1.5 text-[11px] text-[#71767B]">
              <span>10:42 AM · Oct 18, 2026</span>
              <span>·</span>
              <span><strong className="text-white font-semibold">184.6K</strong> Views</span>
            </div>

            {/* X Post Metrics Row */}
            <div className="px-4 py-2.5 flex items-center justify-between text-xs text-[#71767B] border-t border-[#2f3336]/70 mt-2">
              {/* Replies */}
              <div className="flex items-center gap-1.5 hover:text-[#1d9bf0] transition-colors group">
                <svg className="w-4 h-4 group-hover:text-[#1d9bf0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
                <span>86</span>
              </div>

              {/* Reposts */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setXRetweeted((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 transition-colors ${
                  xRetweeted ? "text-[#00BA7C]" : "hover:text-[#00BA7C]"
                }`}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M17 2l4 4-4 4" />
                  <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                  <path d="M7 22l-4-4 4-4" />
                  <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                </svg>
                <span>{xRetweeted ? "343" : "342"}</span>
              </button>

              {/* Likes */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setXLiked((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 transition-colors ${
                  xLiked ? "text-[#F91880]" : "hover:text-[#F91880]"
                }`}
              >
                <svg
                  className={`w-4 h-4 transition-transform active:scale-125 ${
                    xLiked ? "fill-[#F91880]" : "fill-none stroke-currentColor stroke-[1.8]"
                  }`}
                  viewBox="0 0 24 24"
                >
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
                <span>{xLiked ? "2,895" : "2,894"}</span>
              </button>

              {/* Bookmark */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setXBookmarked((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 transition-colors ${
                  xBookmarked ? "text-[#1d9bf0]" : "hover:text-[#1d9bf0]"
                }`}
              >
                <svg
                  className={`w-4 h-4 ${xBookmarked ? "fill-[#1d9bf0]" : "fill-none stroke-currentColor stroke-[1.8]"}`}
                  viewBox="0 0 24 24"
                >
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                </svg>
                <span>{xBookmarked ? "895" : "894"}</span>
              </button>

              {/* Share */}
              <div className="flex items-center hover:text-[#1d9bf0] transition-colors">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* CARD 3: LINKEDIN DOCUMENT (Front Card, Authentic White)   */}
          {/* ========================================================= */}
          <div
            onMouseEnter={() => setHoveredCard("linkedin")}
            onClick={() => setActiveCard("linkedin")}
            className={`absolute rounded-2xl bg-white text-[#171717] border border-black/10 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-2xl ${
              activeCard === "linkedin" ? "z-30" : "z-25"
            }`}
            style={{
              width: isMobile ? "min(340px, calc(100vw - 32px))" : "440px",
              height: isMobile ? "580px" : "625px",
              boxShadow:
                hoveredCard === "linkedin"
                  ? "0 48px 120px -10px rgba(0, 0, 0, 0.22), 0 20px 40px -10px rgba(0,0,0,0.12)"
                  : "0 40px 110px -8px rgba(0, 0, 0, 0.18), 0 8px 24px rgba(0, 0, 0, 0.08)",
              transformOrigin: isMobile ? "50% 50%" : "7% 85%",
              transform: isMobile
                ? activeCard === "linkedin"
                  ? "translateX(0px) translateY(0px) scale(1)"
                  : "translateX(0px) translateY(16px) scale(0.92)"
                : hoveredCard === "linkedin"
                  ? "translateX(170px) translateY(-35px) translateZ(260px) rotate(0deg) scale(1.04)"
                  : "translateX(170px) translateY(-15px) translateZ(120px) rotate(6deg)",
              opacity: isMobile
                ? activeCard === "linkedin"
                  ? 1
                  : 0
                : hoveredCard && hoveredCard !== "linkedin"
                  ? 0.85
                  : 1,
              pointerEvents: isMobile && activeCard !== "linkedin" ? "none" : "auto",
            }}
          >
            {/* LinkedIn Header */}
            <div className="p-4 pb-2.5 flex items-start justify-between border-b border-zinc-100 bg-white">
              <div className="flex items-start gap-3">
                {/* LinkedIn Squircle Logo Avatar */}
                <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#2B0F20] to-[#120912] flex items-center justify-center p-2 shadow-xs border border-black/5 shrink-0">
                  <SociqLogo variant="mark" size="md" theme="dark" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm text-zinc-900">SOCIQ</span>
                    <span className="text-xs text-zinc-600 font-semibold">• 1st</span>
                  </div>
                  <p className="text-[11.5px] text-zinc-600 font-medium leading-tight">
                    A tool to help creators and professionals share what they learn
                  </p>
                  <p className="text-[10.5px] text-zinc-600 mt-0.5 flex items-center gap-1">
                    <span>38,420 followers</span>
                    <span>•</span>
                    <span>2h • Edited</span>
                    <span>•</span>
                    {/* Globe icon */}
                    <svg className="w-2.5 h-2.5 text-zinc-600 inline" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
                    </svg>
                  </p>
                </div>
              </div>

              {/* LinkedIn Follow & More Options */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLinkedinFollowed((prev) => !prev);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 ${
                    linkedinFollowed
                      ? "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                      : "text-[#0A66C2] border border-[#0A66C2] hover:bg-[#0A66C2]/10"
                  }`}
                >
                  <span>{linkedinFollowed ? "✓ Following" : "+ Follow"}</span>
                </button>
                <button type="button" className="text-zinc-600 hover:text-zinc-800 p-1" aria-label="Menu">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="12" r="1.5" />
                    <circle cx="5" cy="12" r="1.5" />
                    <circle cx="19" cy="12" r="1.5" />
                  </svg>
                </button>
              </div>
            </div>

            {/* LinkedIn Post Text */}
            <div className="p-4 pt-2.5 pb-2 text-left text-[12.5px] leading-relaxed text-zinc-800 space-y-1.5">
              <p className="font-semibold text-zinc-900">
                Your portfolio should show how you solve problems, not just what tools you use.
              </p>
              <p className="text-zinc-600 text-[11.5px] leading-normal">
                When someone looks at your work, they want to understand your thinking: why you chose an approach, what trade-offs you made, and what you learned when something broke.
              </p>
              <p className="text-zinc-600 text-[11.5px] leading-normal">
                Share the real story behind the project. That is what people actually connect with and remember.
              </p>
            </div>

            {/* LinkedIn Embedded Slide Document Preview (Interactive PDF Viewer) */}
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
                onClick={(e) => {
                  e.stopPropagation();
                  setLinkedinSlide((prev) => (prev + 1) % 3);
                }}
                className="h-28 bg-gradient-to-br from-[#120912] via-[#2B0F20] to-[#1F0717] p-3.5 flex flex-col justify-between text-white relative cursor-pointer select-none"
              >
                <div className="flex items-center justify-between text-[9px] text-white/70">
                  <span className="font-mono uppercase tracking-wider text-[#FFC24B] font-bold">
                    {linkedinSlide === 0 ? "Tip #1" : linkedinSlide === 1 ? "Tip #2" : "Tip #3"}
                  </span>
                  <span className="font-mono">Page {linkedinSlide + 1} of 8</span>
                </div>
                <div>
                  <p className="font-serif italic text-[13px] text-white/95 leading-snug">
                    {linkedinSlide === 0
                      ? "“Tip 1: Show how you solve problems”"
                      : linkedinSlide === 1
                      ? "“Tip 2: Talk about the real trade-offs”"
                      : "“Tip 3: Share what you learned”"}
                  </p>
                  <p className="text-[9.5px] text-zinc-600 mt-0.5">
                    {linkedinSlide === 0
                      ? "People connect with your thinking and choices, not just a list of tools."
                      : linkedinSlide === 1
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
                    onClick={(e) => {
                      e.stopPropagation();
                      setLinkedinSlide((prev) => (prev > 0 ? prev - 1 : 2));
                    }}
                    className="w-6 h-6 rounded-md hover:bg-zinc-100 flex items-center justify-center text-zinc-700 font-bold"
                    aria-label="Previous page"
                  >
                    ‹
                  </button>
                  <span className="text-[11px] font-mono text-zinc-600">
                    Page {linkedinSlide + 1} of 8
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLinkedinSlide((prev) => (prev + 1) % 3);
                    }}
                    className="w-6 h-6 rounded-md hover:bg-zinc-100 flex items-center justify-center text-zinc-700 font-bold"
                    aria-label="Next page"
                  >
                    ›
                  </button>
                </div>
                <span className="text-zinc-600 text-xs font-mono">⛶ Expand</span>
              </div>
            </div>

            {/* Reactions Bar with Authentic LinkedIn Reaction Glyphs */}
            <div className="px-4 pt-2 flex items-center justify-between text-xs text-zinc-600">
              <div className="flex items-center gap-1.5">
                <span className="flex -space-x-1">
                  {/* Like 👍 */}
                  <span className="w-4 h-4 rounded-full bg-[#0A66C2] text-white text-[8px] flex items-center justify-center shadow-xs">👍</span>
                  {/* Insightful 💡 */}
                  <span className="w-4 h-4 rounded-full bg-[#E7A33E] text-white text-[8px] flex items-center justify-center shadow-xs">💡</span>
                  {/* Love ❤️ */}
                  <span className="w-4 h-4 rounded-full bg-[#DF704D] text-white text-[8px] flex items-center justify-center shadow-xs">❤️</span>
                  {/* Celebrate 👏 */}
                  <span className="w-4 h-4 rounded-full bg-[#6DAE43] text-white text-[8px] flex items-center justify-center shadow-xs">👏</span>
                </span>
                <span className="text-[11px] font-medium text-zinc-700">
                  {linkedinLiked ? "You and 842 others" : "Satya Nadella and 842 others"}
                </span>
              </div>
              <span className="text-[11px] text-zinc-600">112 comments • 46 reposts</span>
            </div>

            {/* LinkedIn 4-Action Buttons Bar */}
            <div className="px-4 py-2 mt-1.5 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-600 font-medium">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLinkedinLiked((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors ${
                  linkedinLiked ? "text-[#0A66C2] font-semibold" : ""
                }`}
              >
                <span className="text-sm">{linkedinLiked ? "👍" : "👍"}</span>
                <span>{linkedinLiked ? "Liked" : "Like"}</span>
              </button>

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">💬</span>
                <span>Comment</span>
              </button>

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">🔁</span>
                <span>Repost</span>
              </button>

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">✈️</span>
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
