"use client";

import React, { useState } from "react";
import { Brain, CalendarCheck, Check, Copy, ExternalLink, ShieldCheck, Clock } from "lucide-react";

export default function LifecycleMemoryScene() {
  const [copied, setCopied] = useState(false);
  const [published, setPublished] = useState(false);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const narrativeNodes = [
    {
      timing: "3 Weeks Ago",
      title: "The hidden bottleneck in LLM orchestration",
      role: "DIAGNOSIS",
      impact: "Established thesis: token generation is cheap, but autonomous verification is rare.",
      status: "Published · 42 Discussion Comments",
    },
    {
      timing: "Last Week",
      title: "Benchmarking 4 prompt caching strategies in production",
      role: "EMPIRICAL PROOF",
      impact: "Sequel post sharing latency benchmarks and 60% memory savings.",
      status: "Published · High Resonance",
    },
    {
      timing: "Today's Queued Post",
      title: "Why our production agent architecture dropped regression by 42%",
      role: "SOLUTION ARCHITECTURE",
      impact: "Trilogy resolution: introduces sandboxed unit testing harnesses for agents.",
      status: "Ready for Your Approval",
    },
  ];

  return (
    <section
      id="lifecycle"
      className="relative border-t border-white/8 bg-[#140B12] px-4 py-24 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-[1200px]">
        {/* Section Header */}
        <div className="max-w-[760px]">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#D4B8C7] uppercase">
            <Brain className="h-3.5 w-3.5 text-[#FFBD59]" />
            <span>LIFECYCLE & CONTINUITY ENGINE</span>
          </div>

          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
            Every post becomes part of a{" "}
            <span className="font-serif italic font-normal text-[#FFBD59]">
              bigger picture.
            </span>
          </h2>

          <p className="mt-4 text-base leading-relaxed text-[#F4DDBB] sm:text-lg">
            Most AI tools treat every prompt as day one. SOCIQ maintains a persistent
            memory of previous topics and angles — guarding against repetitive takes
            and compounding your personal authority over time.
          </p>
        </div>

        {/* The Connected Editorial Knowledge Timeline */}
        <div className="mt-12 rounded-2xl border border-white/12 bg-[#1E121B]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <p className="font-mono text-xs uppercase text-[#D4B8C7]">
                NARRATIVE CONTINUITY GRAPH
              </p>
              <h3 className="text-sm font-bold text-white">
                Series: "Autonomous Systems Engineering in Production"
              </h3>
            </div>

            <div className="flex items-center gap-2 font-mono text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Topic Deduplication & Angle Guard: Active Memory</span>
            </div>
          </div>

          {/* 3 Sequential Narrative Nodes */}
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {narrativeNodes.map((node, i) => (
              <div
                key={i}
                className="rounded-xl border border-white/8 bg-black/40 p-4 sm:p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#D4B8C7]">
                    <span>{node.timing}</span>
                    <span className="text-[#FFBD59] font-bold">{node.role}</span>
                  </div>

                  <h4 className="mt-2.5 text-sm font-bold text-white leading-snug">
                    {node.title}
                  </h4>

                  <p className="mt-2 text-xs text-[#F4DDBB] leading-relaxed">
                    {node.impact}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/6 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-emerald-400">{node.status}</span>
                  <span className="text-[#D4B8C7]/50">Part 0{i + 1}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Assisted Publishing Protocol Row */}
          <div className="mt-8 border-t border-white/8 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="font-mono text-xs font-bold uppercase text-[#FFBD59] block">
                  HUMAN-IN-THE-LOOP ASSISTED PUBLISHING
                </span>
                <p className="mt-1 text-xs text-[#D4B8C7]">
                  Nothing auto-publishes without review. 1-click text copy, launch the LinkedIn composer, confirm.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white hover:bg-white/10 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied text!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>1-Click Copy Post</span>
                    </>
                  )}
                </button>

                <a
                  href="https://linkedin.com/feed"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Composer ↗</span>
                </a>

                <button
                  type="button"
                  onClick={() => setPublished(!published)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-bold transition-all ${
                    published
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "bg-[#FFBD59] text-[#140B12] hover:bg-[#FFBD59]/90"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{published ? "Verified Published" : "I have published"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
