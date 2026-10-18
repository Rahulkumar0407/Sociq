"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Sparkles, ShieldCheck } from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";

export default function FinaleScene() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const faqs = [
    {
      q: "What is SOCIQ?",
      a: "SOCIQ is an autonomous social content engine. It connects topic discovery, research, personal voice calibration, multi-platform adaptation, and publishing workflows into one unified system. Unlike generic AI chat tools that generate isolated text snippets, SOCIQ proactively finds conversations worth joining, drafts content in your authentic voice, and prepares it for your review.",
    },
    {
      q: "How does SOCIQ choose topics?",
      a: "SOCIQ ingests technical signals across GitHub Trending, Hacker News, research papers, and curated RSS feeds. It evaluates candidates through a 5-axis algorithmic judge scoring novelty, technical depth, audience fit, discussion potential, and personal domain alignment. Only signals scoring above your configured threshold move forward into drafting.",
    },
    {
      q: "Can I customize its writing style?",
      a: "Yes. SOCIQ features a dedicated Story Bank and Voice Persona calibrator. You can provide your background, communication values, and past essays. You can tune parameters like tone (pragmatic builder, systems architect, contrarian essayist) and enforce strict quality filters such as zero buzzwords and verified experience grounding.",
    },
    {
      q: "Which social platforms are supported?",
      a: "SOCIQ currently generates native adaptations for LinkedIn, X (Twitter), and Instagram. Direct automated publishing is supported through connected integrations for LinkedIn (API 202601) and X OAuth. For channels requiring manual oversight or custom media, SOCIQ provides an assisted publishing workflow with 1-click text copying and composer launch.",
    },
    {
      q: "Can SOCIQ publish automatically?",
      a: "SOCIQ supports both AUTONOMOUS mode and MANUAL mode. In Autonomous mode, posts that clear your pre-configured criteria can be scheduled according to your cadence rules. However, you can always require approval before any post leaves your desk. We never publish without your explicit authorization.",
    },
    {
      q: "Can I review posts before publishing?",
      a: "Yes. Every prepared publication surfaces in your review queue with a complete preview of the text, character budget, and scheduled time. You can edit any sentence, regenerate variants, change the schedule, or dismiss the post entirely with one click.",
    },
    {
      q: "Does SOCIQ remember previous content?",
      a: "Yes. SOCIQ includes a persistent Content Memory store. It tracks previously explored topics, angles, and discussions. This prevents repetitive takes, safeguards your brand credibility, and enables you to build coherent multi-week narrative series.",
    },
  ];

  return (
    <section className="relative overflow-hidden border-t border-white/8 bg-[#140B12] text-white">
      {/* Climactic Solar Flare Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 flex justify-center opacity-50"
      >
        <div className="h-[400px] w-[800px] rounded-full bg-gradient-to-r from-[#FFBD59]/25 via-[#F4664D]/20 to-[#8A2E5E]/25 blur-[120px]" />
      </div>

      {/* Finale CTA Block */}
      <div className="relative mx-auto max-w-[840px] px-4 pt-28 pb-20 sm:px-6 sm:pt-36 sm:pb-24 lg:px-8 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3.5 py-1.5 backdrop-blur-md">
          <Sparkles className="h-3 w-3 text-[#FFBD59]" />
          <span className="font-mono text-[11px] font-semibold text-[#FFBD59] uppercase tracking-wider">
            START YOUR ENGINE
          </span>
        </div>

        <h2 className="mt-6 font-sans text-4xl font-black tracking-[-0.04em] text-white sm:text-6xl lg:text-7xl lg:leading-[0.98]">
          Your next great post is{" "}
          <span className="font-serif italic font-normal text-[#FFBD59]">
            closer than you think.
          </span>
        </h2>

        <p className="mt-6 text-base leading-relaxed text-[#F4DDBB] sm:text-xl max-w-[540px] mx-auto">
          Spend less time figuring out what to say. Build a consistent,
          high-agency presence with SOCIQ.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/auth/login"
            className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#FFBD59] to-[#F4664D] px-7 py-4 text-base font-bold text-[#140B12] shadow-xl shadow-[#FFBD59]/20 transition-all duration-200 hover:shadow-2xl hover:shadow-[#FFBD59]/35 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFBD59]/30"
          >
            <span>Get started with SOCIQ</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
        </div>

        <div className="mt-5">
          <Link
            href="/auth/login"
            className="text-xs sm:text-sm font-medium text-[#D4B8C7] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59] rounded-md px-2 py-1"
          >
            Already have an account? <span className="text-[#FFBD59] underline underline-offset-4">Sign in</span>
          </Link>
        </div>

        <div className="mt-10 flex items-center justify-center gap-2 text-xs font-mono text-[#D4B8C7]">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Full editorial control · Nothing posts without your review</span>
        </div>
      </div>

      {/* Compact Accessible FAQ Section */}
      <div id="faq" className="border-t border-white/8 bg-[#0E070D] px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[800px]">
          <div className="text-center">
            <span className="font-mono text-xs uppercase tracking-wider text-[#D4B8C7] block">
              TRANSPARENT ANSWERS
            </span>
            <h3 className="mt-2 text-2xl sm:text-3xl font-extrabold text-white">
              Frequently asked questions.
            </h3>
          </div>

          <div className="mt-10 space-y-3">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              const buttonId = `faq-button-${idx}`;
              const panelId = `faq-panel-${idx}`;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-white/8 bg-[#1A0D18]/80 overflow-hidden transition-all"
                >
                  <button
                    type="button"
                    id={buttonId}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setOpenFaq(null);
                    }}
                    className="flex w-full items-center justify-between p-5 text-left text-sm sm:text-base font-semibold text-white hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59]"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                  >
                    <span className="pr-4">{faq.q}</span>
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#D4B8C7] transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#FFBD59] border-[#FFBD59]/30" : ""
                      }`}
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </div>
                  </button>

                  {isOpen && (
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      className="px-5 pb-5 pt-1 border-t border-white/6 text-xs sm:text-sm leading-relaxed text-[#F4DDBB] animate-in fade-in duration-200"
                    >
                      <p>{faq.a}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Editorial Footer */}
      <footer className="border-t border-white/8 bg-[#090408] px-4 py-12 text-white/70 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1200px] flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <SociqLogo variant="full" size="sm" theme="dark" />
            <span className="font-mono text-xs text-[#D4B8C7]">
              v0.42.0 · Autonomous Presence Engine
            </span>
          </div>

          <nav className="flex items-center gap-6 text-xs font-mono text-[#D4B8C7]">
            <a href="#hero" className="hover:text-white transition-colors">
              Product
            </a>
            <a href="#sieve" className="hover:text-white transition-colors">
              The Sieve
            </a>
            <a href="#studio" className="hover:text-white transition-colors">
              Studio
            </a>
            <Link href="/auth/login" className="hover:text-white transition-colors">
              Sign In
            </Link>
          </nav>

          <p className="text-xs font-mono text-[#D4B8C7]/60">
            © {new Date().getFullYear()} SOCIQ. All rights reserved.
          </p>
        </div>
      </footer>
    </section>
  );
}
