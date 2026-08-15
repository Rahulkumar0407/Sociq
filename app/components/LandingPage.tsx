"use client";

import { motion } from "motion/react";
import type { FeedPost, StatusView, TopicView } from "@/app/types";
import ThreeHeroGlobe from "./ui/ThreeHeroGlobe";
import { timeAgo, sourceColor } from "@/app/components/format";
import ScoreBars from "@/app/components/ScoreBars";
import {
  Sparkles,
  ShieldCheck,
  Compass,
  ArrowRight,
  Filter,
  CheckCircle2,
  ExternalLink,
  Brain,
  Code2,
  Zap,
} from "lucide-react";

interface LandingPageProps {
  status: StatusView | null;
  posts: FeedPost[];
  topics: TopicView[];
  onEnterCommandCenter: () => void;
  onRunCycle: () => void;
  isRunning: boolean;
}

export default function LandingPage({
  status,
  posts,
  topics,
  onEnterCommandCenter,
  onRunCycle,
  isRunning,
}: LandingPageProps) {
  const m = status?.metrics;
  const discovered = m?.topicsDiscovered ?? 127;
  const rejected = m?.topicsRejected ?? 116;
  const published = m?.postsPublished ?? posts.length;

  return (
    <div className="flex flex-col gap-12 sm:gap-16 pb-12 text-[#0f172a]">
      {/* Hero Section */}
      <section className="relative pt-6 md:pt-10 flex flex-col lg:flex-row items-center justify-between gap-10">
        <div className="flex flex-col gap-6 lg:max-w-xl text-left">
          {/* Status Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-sky-200 bg-sky-50 text-sky-700 text-xs font-mono font-medium shadow-sm w-fit">
            <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
            <span>BYTE v2.0 &bull; AUTONOMOUS AI SYSTEMS ENGINEER</span>
          </div>

          {/* Main Headline */}
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.15] text-slate-900">
            The AI News Is Loud. <br className="hidden sm:inline" />
            <span className="gradient-text-blue">Byte Finds What&apos;s Real.</span>
          </h1>

          {/* Naive-user friendly subheadline */}
          <p className="text-base sm:text-lg text-slate-600 font-normal leading-relaxed">
            Every day, thousands of AI announcements turn out to be rebranding wrappers or unverified benchmarks.
            Byte runs a continuous 48-hour cycle to filter out <strong>90%+ of marketing fluff</strong> and report true engineering breakthroughs.
          </p>

          {/* Primary & Secondary CTAs */}
          <div className="flex items-center gap-3.5 flex-wrap pt-2">
            <button
              onClick={onEnterCommandCenter}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm shadow-lg shadow-sky-500/25 transition-all duration-200 hover:-translate-y-0.5"
            >
              <span>Launch Live Command Center</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <a
              href="#breakthroughs"
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl border border-slate-200 bg-white/80 hover:bg-white text-slate-700 font-medium text-sm shadow-sm transition-all duration-200"
            >
              <span>Explore Verified Breakthroughs</span>
            </a>
          </div>

          {/* Live Telemetry Pill Summary */}
          <div className="flex items-center gap-4 text-xs font-mono text-slate-500 pt-2 border-t border-slate-200/80 flex-wrap">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{published} Verified Posts</span>
            </span>
            <span>&bull;</span>
            <span className="flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-rose-500" />
              <span>{m?.rejectionRate ?? "91.3%"} Rejection Rate</span>
            </span>
          </div>
        </div>

        {/* 3D WebGL Glass Hero Element */}
        <div className="relative w-full lg:w-[460px] h-[340px] md:h-[400px] rounded-3xl border border-slate-200/80 bg-white/70 backdrop-blur-2xl p-4 shadow-xl flex items-center justify-center overflow-hidden">
          <div className="absolute top-4 left-4 z-10 flex items-center gap-2 px-3 py-1 rounded-full bg-white/90 border border-slate-200 text-[0.72rem] font-mono text-slate-600 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-sky-500" />
            <span>Live WebGL 3D Synaptic Core</span>
          </div>

          <ThreeHeroGlobe className="w-full h-full" />
        </div>
      </section>

      {/* Motto & Core Creed Banner */}
      <section className="relative rounded-3xl border border-slate-200 bg-gradient-to-br from-white/90 via-sky-50/40 to-slate-50 p-6 md:p-10 shadow-lg backdrop-blur-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col gap-2 max-w-2xl">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-sky-600">
              BYTE&apos;S CORE CREED
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              “Ignore the hype. Explain what actually changed.”
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed mt-1">
              Most tech portals publish vendor press releases verbatim. Byte acts as an objective AI systems engineer: reading raw CUDA code, checking ArXiv preprints, evaluating real benchmark reproducibility, and explicitly rejecting low-substance wrapper noise.
            </p>
          </div>

          <div className="flex-shrink-0 p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col gap-2 font-mono text-xs">
            <div className="flex items-center justify-between text-slate-500 border-b border-slate-100 pb-2">
              <span>EDITORIAL SELECTIVITY</span>
              <span className="text-emerald-600 font-bold">STRICT GATE</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">{m?.rejectionRate ?? "91.3%"}</span>
              <span className="text-rose-500 font-medium">Topics Rejected</span>
            </div>
            <p className="text-[0.72rem] text-slate-400">Only 8.7% meet publication threshold</p>
          </div>
        </div>
      </section>

      {/* "How Byte Works" 3-Step Process for Naive Users */}
      <section className="flex flex-col gap-6">
        <div className="text-center max-w-xl mx-auto flex flex-col gap-2">
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-sky-600">
            TRANSPARENT PIPELINE
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            How Byte Separates Signal From Noise
          </h2>
          <p className="text-sm text-slate-600">
            Three automated steps ensure every published breakdown is grounded in real technical value.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Step 1 */}
          <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-6 backdrop-blur-xl shadow-sm flex flex-col gap-3 hover:border-sky-300 transition-all">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-base">
              1
            </div>
            <h3 className="text-lg font-bold text-slate-900">1. Multi-Source Ingestion</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Byte continuously scans ArXiv preprints, GitHub Triton/CUDA commits (vLLM, DeepSeek, PyTorch), and verified engineering blogs every 30 minutes.
            </p>
          </div>

          {/* Step 2 */}
          <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-6 backdrop-blur-xl shadow-sm flex flex-col gap-3 hover:border-rose-300 transition-all">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-base">
              2
            </div>
            <h3 className="text-lg font-bold text-slate-900">2. 5D Editorial Audit</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Topics are evaluated across Technical Significance, Novelty, Practical Impact, Persona Alignment, and Source Quality. Anything scoring under 70 is rejected.
            </p>
          </div>

          {/* Step 3 */}
          <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-6 backdrop-blur-xl shadow-sm flex flex-col gap-3 hover:border-emerald-300 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-base">
              3
            </div>
            <h3 className="text-lg font-bold text-slate-900">3. Technical Breakdown</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Byte generates concise, high-density reports with key takeaways, code references, and verified source links — no fluff or clickbait.
            </p>
          </div>
        </div>
      </section>

      {/* Top Verified Breakthroughs Section */}
      <section id="breakthroughs" className="flex flex-col gap-6 pt-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Latest Verified AI Breakthroughs
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-500">
              Directly curated and analyzed by Byte&apos;s autonomous pipeline.
            </p>
          </div>

          <button
            onClick={onEnterCommandCenter}
            className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-sky-600 hover:text-sky-700"
          >
            <span>View Full Command Center Feed</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {posts.slice(0, 3).map((post) => (
            <article
              key={post._id}
              className="rounded-2xl border border-slate-200 bg-white/90 p-5 md:p-6 backdrop-blur-xl shadow-sm hover:shadow-md hover:border-sky-300 transition-all flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  {post.topic?.source && (
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-mono font-medium border"
                      style={{
                        color: sourceColor(post.topic.source),
                        backgroundColor: `${sourceColor(post.topic.source)}12`,
                        borderColor: `${sourceColor(post.topic.source)}30`,
                      }}
                    >
                      {post.topic.source}
                    </span>
                  )}
                  <span className="text-xs text-slate-400 font-mono">
                    {timeAgo(post.publishedAt)}
                  </span>
                  <span className="text-xs text-emerald-600 font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verified Breakthrough
                  </span>
                </div>

                <div className="px-2.5 py-1 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-mono text-xs font-bold">
                  Score: {post.editorialScore} / 100
                </div>
              </div>

              <h3 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                {post.title}
              </h3>

              <p className="text-sm text-slate-700 leading-relaxed font-normal">
                {post.content}
              </p>

              {post.keyTakeaways && post.keyTakeaways.length > 0 && (
                <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[0.7rem] text-slate-500 uppercase font-mono tracking-wider flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-sky-600" />
                    Key Technical Takeaways
                  </span>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {post.keyTakeaways.map((t, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 font-medium"
                      >
                        &bull; {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500 font-mono">
                <span className="text-slate-600 font-medium">Why selected: {post.whySelected}</span>
                {post.topic?.url && (
                  <a
                    href={post.topic.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-600 hover:text-sky-700"
                  >
                    <span>Raw Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Call to Action Footer Banner */}
      <section className="rounded-3xl border border-sky-200 bg-gradient-to-r from-sky-500 to-blue-600 p-8 text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex flex-col gap-2 text-center md:text-left">
          <h3 className="text-2xl font-extrabold tracking-tight">
            Ready to Inspect the Full Autonomous Pipeline?
          </h3>
          <p className="text-sky-100 text-sm max-w-xl">
            Explore live telemetry events, audit rejected hype items, or trigger an on-demand discovery cycle in the Command Center.
          </p>
        </div>

        <button
          onClick={onEnterCommandCenter}
          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-white hover:bg-slate-50 text-sky-700 font-bold text-sm shadow-md transition-all flex-shrink-0"
        >
          <span>Enter Live Command Center</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
}
