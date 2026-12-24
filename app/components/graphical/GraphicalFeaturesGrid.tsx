"use client";

import React from "react";
import {
  Compass,
  AudioLines,
  Layers,
  GitCompare,
  Database,
  ShieldCheck,
  Clock,
  Gauge,
} from "lucide-react";

interface FeatureItem {
  icon: React.ReactNode;
  chipClass: string;
  title: string;
  description: string;
}

// Hue roles follow the landing ribbon system: emerald = discovery/go,
// magenta = voice/reactions, amber = highlight/approval.
const FEATURES: FeatureItem[] = [
  {
    icon: <Compass className="w-5 h-5 text-[#15803D]" strokeWidth={1.8} />,
    chipClass: "bg-[#DCFCE7]",
    title: "Topic Finder",
    description: "Find interesting conversations before everyone is talking about them.",
  },
  {
    icon: <AudioLines className="w-5 h-5 text-[#BE185D]" strokeWidth={1.8} />,
    chipClass: "bg-[#FCE7F3]",
    title: "Your Own Style",
    description: "Write in your own style, without the usual AI-sounding phrases.",
  },
  {
    icon: <Layers className="w-5 h-5 text-[#B45309]" strokeWidth={1.8} />,
    chipClass: "bg-[#FEF3C7]",
    title: "Built for LinkedIn First",
    description: "One idea, shaped for how people actually read on LinkedIn—with X and Instagram coming soon.",
  },
  {
    icon: <GitCompare className="w-5 h-5 text-[#15803D]" strokeWidth={1.8} />,
    chipClass: "bg-[#DCFCE7]",
    title: "Check Before Posting",
    description: "Check your post. Make changes. Publish when you're ready.",
  },
  {
    icon: <Database className="w-5 h-5 text-[#BE185D]" strokeWidth={1.8} />,
    chipClass: "bg-[#FCE7F3]",
    title: "Topic History",
    description: "Keep track of what you've posted, so your next post brings something new.",
  },
  {
    icon: <ShieldCheck className="w-5 h-5 text-[#B45309]" strokeWidth={1.8} />,
    chipClass: "bg-[#FEF3C7]",
    title: "Full Control",
    description: "Create drafts with one click, but nothing publishes without your approval.",
  },
  {
    icon: <Clock className="w-5 h-5 text-[#15803D]" strokeWidth={1.8} />,
    chipClass: "bg-[#DCFCE7]",
    title: "Scheduled Sharing",
    description: "Schedule your posts for when your audience is online and active.",
  },
  {
    icon: <Gauge className="w-5 h-5 text-[#BE185D]" strokeWidth={1.8} />,
    chipClass: "bg-[#FCE7F3]",
    title: "Audience Feedback",
    description: "See which posts people enjoyed so you always know what to share next.",
  },
];

export default function GraphicalFeaturesGrid() {
  return (
    <section id="features" className="relative px-4 sm:px-8 py-16 sm:py-28 overflow-hidden">
      <div className="max-w-[840px] mx-auto">
        {/* Section Heading — magenta marker swoosh under "better posts." */}
        <h2 className="graphical-heading text-left sm:text-center text-[#171717] font-medium mb-12 sm:mb-16">
          Everything you need to create{" "}
          <span className="relative inline-block whitespace-nowrap">
            better posts.
            <svg
              className="absolute -bottom-2 left-0 h-[0.32em] w-full"
              viewBox="0 0 120 12"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M3 9 Q 45 3, 80 7 T 117 6"
                stroke="#E91E8C"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
        </h2>

        {/* 2-Column Feature Grid — exact Graphical UI reference layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-12 sm:gap-y-14">
          {FEATURES.map((feat, idx) => (
            <article key={idx} className="flex flex-col items-start text-left group">
              <div
                className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ${feat.chipClass} transition-transform duration-200 motion-safe:group-hover:scale-105`}
              >
                {feat.icon}
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2">
                {feat.title}
              </h3>
              <p className="text-[15px] sm:text-base leading-relaxed text-[#737373]">
                {feat.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
