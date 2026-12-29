import React from "react";
import Link from "next/link";
import { HeroLogoPill, HeroTokenPill } from "./GraphicalHeroIslands";

export default function GraphicalHero() {
  return (
    <section className="relative pt-24 sm:pt-32 pb-14 sm:pb-20 px-4 sm:px-8 text-center overflow-hidden">
      <div className="max-w-[880px] mx-auto flex flex-col items-center">
        {/* 1. Large Pill Logo Button — exact Graphical UI reference layout */}
        <HeroLogoPill />

        {/* 2. Interactive Sentence H1 with High-Fidelity Pictogram Tokens */}
        <h1 className="graphical-heading text-center text-[#171717] font-medium max-w-[840px] leading-[1.35] sm:leading-[1.4] tracking-[-0.025em]">
          <span>A tool to find interesting </span>

          {/* Token 1: Ideas/Topics */}
          <HeroTokenPill kind="ideas" />

          <span>, write in your own </span>

          {/* Token 2: Voice/Style */}
          <HeroTokenPill kind="voice" />

          <span>, and share on </span>
          <br className="hidden sm:inline" />

          {/* Token 3: Platforms */}
          <HeroTokenPill kind="platform" />

          <span>.</span>
        </h1>

        <p className="mt-5 sm:mt-6 text-[15px] sm:text-lg text-[#525252] max-w-[540px] mx-auto leading-relaxed">
          Live for LinkedIn today — discover topics, draft in your voice, and publish with full approval. X and Instagram are coming soon.
        </p>

        {/* Primary & Secondary CTAs */}
        <div className="mt-7 sm:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full max-w-[360px] sm:max-w-none">
          <Link
            href="/login"
            prefetch={false}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-full bg-[#171717] text-[#FFF6DE] font-semibold text-[15px] hover:bg-[#2B0F20] shadow-[0_10px_28px_rgba(23,23,23,0.18)] dark:shadow-[0_10px_28px_rgba(255,194,75,0.18)] transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/40"
          >
            <span>Start creating on LinkedIn</span>
            <svg
              className="w-4 h-4 text-[#FFC24B]"
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </Link>
          <a
            href="#workspace"
            className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-full border border-black/12 bg-white text-[#171717] font-semibold text-[15px] hover:border-black/30 hover:bg-[#FAF9F5] transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/40"
          >
            See how it works
          </a>
        </div>

        {/* 3. Handwritten cursive "try it" connector */}
        <div className="mt-8 sm:mt-10 select-none flex items-center justify-center gap-2">
          <span className="graphical-cursive text-xl sm:text-2xl text-[#77224D]">try clicking the pills</span>
          <svg className="w-4 h-4 text-[#77224D]/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M19 12l-7 7-7-7" />
          </svg>
        </div>
      </div>
    </section>
  );
}
