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
  title: string;
  description: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: <Compass className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Topic Finder",
    description: "Find interesting conversations before everyone is talking about them.",
  },
  {
    icon: <AudioLines className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Your Own Style",
    description: "Write in your own style, without the usual AI-sounding phrases.",
  },
  {
    icon: <Layers className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Built for LinkedIn First",
    description: "One idea, shaped for how people actually read on LinkedIn—with X and Instagram coming soon.",
  },
  {
    icon: <GitCompare className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Check Before Posting",
    description: "Check your post. Make changes. Publish when you're ready.",
  },
  {
    icon: <Database className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Topic History",
    description: "Keep track of what you've posted, so your next post brings something new.",
  },
  {
    icon: <ShieldCheck className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Full Control",
    description: "Create drafts with one click, but nothing publishes without your approval.",
  },
  {
    icon: <Clock className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Scheduled Sharing",
    description: "Schedule your posts for when your audience is online and active.",
  },
  {
    icon: <Gauge className="w-8 h-8 text-[#171717]" strokeWidth={1.6} />,
    title: "Audience Feedback",
    description: "See which posts people enjoyed so you always know what to share next.",
  },
];

export default function GraphicalFeaturesGrid() {
  return (
    <section id="features" className="relative px-4 sm:px-8 py-16 sm:py-28 overflow-hidden">
      <div className="max-w-[840px] mx-auto">
        {/* Section Heading */}
        <h2 className="graphical-heading text-left sm:text-center text-[#171717] font-medium mb-12 sm:mb-16">
          Everything you need to create better posts.
        </h2>

        {/* 2-Column Feature Grid — exact Graphical UI reference layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-12 sm:gap-y-14">
          {FEATURES.map((feat, idx) => (
            <article key={idx} className="flex flex-col items-start text-left group">
              <div className="mb-4 text-[#171717] transition-transform duration-200 group-hover:scale-110">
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
