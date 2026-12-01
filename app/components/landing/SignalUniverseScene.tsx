"use client";

/**
 * SignalUniverseScene — Exact Section 2 from Video Mockup.
 *
 * Left:
 *   - "THE SIGNAL UNIVERSE"
 *   - "Start with the right spark, never a blank page."
 *   - Subheading: "Your ideas, bookmarks, conversations and notes flow in. The Sieve filters the noise and surfaces what's worth creating."
 *   - "(▶) See it in action" CTA button
 *
 * Right:
 *   - Central glowing orange node
 *   - Curved SVG glowing energy lines branching to 3 native social posts:
 *       1. Top: LinkedIn card (repo persona) with full dramatic stairs photo, copy, and icon-only action row
 *       2. Bottom Left: illustrative X post card, marked Coming Soon
 *       3. Bottom Right: illustrative Instagram card, marked Coming Soon
 */

import React from "react";
import { COMING_SOON_COPY } from "@/lib/platformAvailability";
import { Avatar } from "@/app/components/feed/chrome";
import {
  Bookmark,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Play,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  ThumbsUp,
} from "lucide-react";

export default function SignalUniverseScene() {
  return (
    <section
      id="signal-universe"
      aria-label="The Signal Universe"
      className="relative overflow-hidden border-t border-white/8 bg-[#10070F] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
    >
      <div className="mx-auto max-w-[1240px]">
        <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.25fr] lg:gap-14">
          {/* ─── Left Column: Exact Headline and Copy from Video ─── */}
          <div className="text-center lg:text-left">
            {/* Eyebrow */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 py-1.5 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-[#FFBD59]" aria-hidden="true" />
              <span className="font-mono text-[11px] font-semibold tracking-wider text-[#FFBD59] uppercase">
                The Signal Universe
              </span>
            </div>

            {/* Headline */}
            <h2 className="mt-6 font-sans text-4xl sm:text-5xl lg:text-6xl font-black tracking-[-0.04em] text-white leading-[1.05]">
              Start with the right spark,{" "}
              <span className="font-serif italic font-normal text-[#FFBD59] block sm:inline">
                never a blank page.
              </span>
            </h2>

            {/* Subcopy */}
            <p className="mx-auto mt-6 max-w-[46ch] text-base leading-relaxed text-[#F4DDBB] sm:text-lg lg:mx-0">
              Your ideas, bookmarks, conversations and notes flow in. The Sieve
              filters the noise and surfaces what&apos;s worth creating.
            </p>

            {/* CTA Button with Play Icon */}
            <div className="mt-8 flex items-center justify-center lg:justify-start">
              <a
                href="#studio"
                className="group inline-flex items-center gap-3 rounded-full border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition-all duration-200 hover:bg-white/10 hover:border-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/20"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[#FFBD59] group-hover:scale-110 transition-transform">
                  <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
                </span>
                <span>See it in action</span>
              </a>
            </div>
          </div>

          {/* ─── Right Column: 3 Connected Social Posts from Video ─── */}
          <div className="relative select-none min-h-[460px] flex flex-col justify-between py-2">
            {/* SVG Connecting Energy Lines */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible z-0 hidden sm:block"
              viewBox="0 0 600 480"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="sigBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FFBD59" stopOpacity="0.4" />
                  <stop offset="50%" stopColor="#F4664D" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#FFBD59" stopOpacity="0.4" />
                </linearGradient>
                <filter id="sigGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Curve from center node (x:240, y:250) to Top LinkedIn Card */}
              <path d="M 250 250 C 280 230, 310 180, 350 160" stroke="url(#sigBeam)" strokeWidth="1.8" filter="url(#sigGlow)" />
              {/* Curve from center node to Bottom Left X Card */}
              <path d="M 225 265 C 190 280, 150 310, 110 330" stroke="url(#sigBeam)" strokeWidth="1.8" filter="url(#sigGlow)" />
              {/* Curve from center node to Bottom Right Instagram Card */}
              <path d="M 255 265 C 300 280, 330 320, 360 340" stroke="url(#sigBeam)" strokeWidth="1.8" filter="url(#sigGlow)" />
            </svg>

            {/* Top Post: LinkedIn Card (repo persona, illustrative) */}
            <div className="relative z-10 self-end w-full sm:max-w-[400px] rounded-2xl border border-white/12 bg-[#FFFDF7] p-4 text-[#140B12] shadow-2xl">
              <div className="flex items-center gap-2.5">
                <Avatar size={36} label="Alex Vance" />
                <div className="flex-1 min-w-0 leading-tight">
                  <div className="flex items-center justify-between">
                    <p className="font-sans text-[13px] font-bold text-[#140B12]">Alex Vance</p>
                    <span className="flex h-4 w-4 items-center justify-center rounded bg-[#0077B5] font-sans text-[9px] font-bold text-white shadow-xs">
                      in
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-gray-500">@alexbuilds · Systems Engineer & Founder</p>
                </div>
              </div>

              <p className="mt-2 text-[11.5px] leading-relaxed text-gray-800 font-sans">
                Building in public has changed the way I learn, create and grow. With sociq, we&apos;re trying to make ideas find you — not the other way around.{" "}
                <span className="text-gray-400 font-medium cursor-pointer">...see more</span>
              </p>

              <div className="mt-2.5 overflow-hidden rounded-xl border border-black/5 shadow-inner">
                <img
                  src="/mockups/stairs.png"
                  alt="Architectural stairs in sunlight"
                  className="w-full h-32 sm:h-36 object-cover"
                />
              </div>

              {/* Icon affordances only — illustrative preview, no real counts. */}
              <div className="mt-2.5 flex items-center justify-between border-t border-gray-100 pt-2 text-gray-400" aria-hidden="true">
                <div className="flex items-center gap-1 text-[#0077B5]">
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <Heart className="h-3.5 w-3.5 text-red-500" />
                </div>
                <div className="flex items-center gap-3">
                  <Bookmark className="h-3.5 w-3.5" />
                </div>
              </div>
            </div>

            {/* Central Glowing Node between the cards */}
            <div className="relative z-20 flex justify-center my-2 sm:absolute sm:top-[50%] sm:left-[35%] sm:-translate-x-1/2 sm:-translate-y-1/2">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FFBD59] to-[#F4664D] text-[#140B12] shadow-[0_0_35px_rgba(244,102,77,0.85)] ring-2 ring-white/20">
                <Sparkles className="h-5 w-5 fill-current" />
              </div>
            </div>

            {/* Bottom Row: X Post Card + Instagram Post Card */}
            <div className="relative z-10 grid gap-4 sm:grid-cols-[1fr_1fr] sm:items-end pt-2">
              {/* Bottom Left: Dark X Post Card */}
              <div className="rounded-2xl border border-white/10 bg-[#121217] p-3.5 text-white shadow-xl">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-[#FFBD59] to-[#F4664D] text-[#140B12] font-black text-xs">
                    <Sparkles className="h-3.5 w-3.5 fill-current" />
                  </div>
                  <div className="leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-xs text-white">SOCIQ</span>
                      <span className="flex h-3 w-3 items-center justify-center rounded-full bg-sky-400 text-[8px] font-black text-black">
                        ✓
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-gray-400">@sociq</p>
                  </div>
                  <span
                    role="note"
                    title={COMING_SOON_COPY.x.description}
                    aria-label={`${COMING_SOON_COPY.x.title}: ${COMING_SOON_COPY.x.label}. ${COMING_SOON_COPY.x.description}`}
                    className="ml-auto rounded border border-white/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-gray-300"
                  >
                    {COMING_SOON_COPY.x.label}
                  </span>
                </div>

                <p className="mt-2 font-sans text-[11.5px] leading-relaxed text-gray-200">
                  Ideas don&apos;t work in isolation. That&apos;s why we built the Sieve. ⚡
                </p>

                <div className="mt-2 border-t border-white/10 pt-1.5 font-mono text-[9.5px] text-gray-400">
                  Illustrative preview · {COMING_SOON_COPY.x.description}
                </div>

                <div className="mt-2 flex items-center justify-between text-gray-400 text-xs" aria-hidden="true">
                  <span className="flex items-center gap-1 font-mono text-[10.5px]">
                    <MessageCircle className="h-3 w-3" />
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[10.5px]">
                    <Repeat2 className="h-3 w-3" />
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[10.5px] text-red-400">
                    <Heart className="h-3 w-3" />
                  </span>
                  <Share2 className="h-3 w-3" />
                </div>
              </div>

              {/* Bottom Right: Instagram Post Card */}
              <div className="rounded-2xl border border-white/12 bg-[#FFFDF7] p-3 text-[#140B12] shadow-xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-[#FFBD59] to-[#F4664D] text-[#140B12]">
                      <Sparkles className="h-2.5 w-2.5 fill-current" />
                    </div>
                    <p className="font-sans text-xs font-bold">
                      sociq <span className="font-normal text-sky-600">· Follow</span>
                    </p>
                  </div>
                  <span
                      role="note"
                      title={COMING_SOON_COPY.instagram.description}
                      aria-label={`${COMING_SOON_COPY.instagram.title}: ${COMING_SOON_COPY.instagram.label}. ${COMING_SOON_COPY.instagram.description}`}
                      className="rounded border border-[#8A2E5E]/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-[#6E3855]"
                    >
                      {COMING_SOON_COPY.instagram.label}
                    </span>
                    <MoreHorizontal className="h-3.5 w-3.5 text-gray-400" />
                </div>

                <div className="mt-2 overflow-hidden rounded-xl border border-black/5 shadow-inner">
                  <img
                    src="/mockups/ig_slide.png"
                    alt="Instagram slide: Turn ideas into action"
                    className="w-full h-24 object-cover"
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-gray-800">
                  <div className="flex items-center gap-2.5">
                    <Heart className="h-3.5 w-3.5" />
                    <MessageCircle className="h-3.5 w-3.5" />
                    <Send className="h-3.5 w-3.5" />
                  </div>
                  <Bookmark className="h-3.5 w-3.5" />
                </div>

                <div className="mt-1 leading-tight">
                  <p className="font-sans text-[10.5px] text-gray-800">
                    <span className="font-bold">sociq</span> The Sieve is here.
                  </p>
                  <p
                    role="note"
                    className="mt-1 font-mono text-[9px] leading-relaxed text-[#6E3855]"
                  >
                    {COMING_SOON_COPY.instagram.description}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
