"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { FeedPost } from "@/app/types";
import { timeAgo, sourceColor } from "@/app/components/format";
import ScoreBars from "@/app/components/ScoreBars";
import {
  ExternalLink,
  ChevronDown,
  Sparkles,
  CheckCircle2,
  Layers,
  Code2,
} from "lucide-react";

function PostCard({ post }: { post: FeedPost }) {
  const [open, setOpen] = useState(false);
  const topic = post.topic;

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="relative rounded-3xl border border-slate-200 bg-white/90 p-5 md:p-6 backdrop-blur-xl hover:border-sky-300 transition-all duration-200 shadow-sm overflow-hidden"
    >
      {/* Top Subtle Line */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-sky-400 to-transparent" />

      {/* Header Info */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            {topic?.source && (
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-mono font-medium border"
                style={{
                  color: sourceColor(topic.source),
                  backgroundColor: `${sourceColor(topic.source)}15`,
                  borderColor: `${sourceColor(topic.source)}30`,
                }}
              >
                {topic.source}
              </span>
            )}
            <span className="text-xs text-slate-400 font-mono">
              Generated {timeAgo(post.publishedAt)}
            </span>
            <span className="text-xs text-emerald-700 font-mono font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              AI-generated
            </span>
          </div>

          <h3 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight leading-snug mt-1">
            {post.title}
          </h3>
        </div>

        {/* Editorial Score Pill */}
        <div className="flex flex-col items-center justify-center w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 font-mono flex-shrink-0 shadow-2xs">
          <span className="text-base font-bold">{post.editorialScore}</span>
          <span className="text-[0.55rem] uppercase tracking-wider text-sky-600 font-extrabold">
            Score
          </span>
        </div>
      </div>

      {/* Main Post Content */}
      <div className="mt-3 text-sm text-slate-700 leading-relaxed font-normal whitespace-pre-line">
        {post.content}
      </div>

      {/* Key Takeaways */}
      {post.keyTakeaways && post.keyTakeaways.length > 0 && (
        <div className="mt-4 flex flex-col gap-1.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
          <span className="text-[0.68rem] text-slate-500 uppercase font-mono tracking-wider font-medium flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-sky-600" />
            Engineering Takeaways
          </span>
          <div className="flex flex-wrap gap-2 mt-1">
            {post.keyTakeaways.map((t, i) => (
              <div
                key={i}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 font-medium shadow-2xs"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Action Row */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 text-xs text-sky-600 font-semibold hover:text-sky-700 transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{open ? "Hide Editorial Rationale" : "Inspect Editorial Rationale & 5D Score"}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="flex items-center gap-3 ml-auto">
          {topic?.url && (
            <a
              href={topic.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors font-mono"
            >
              <span>Source Link</span>
              <ExternalLink className="w-3 h-3 text-sky-600" />
            </a>
          )}
        </div>
      </div>

      {/* Expandable Rationale */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            className="mt-4 pt-4 border-t border-slate-200 grid md:grid-cols-2 gap-5 overflow-hidden"
          >
            <div className="flex flex-col gap-3">
              <div>
                <span className="text-[0.68rem] uppercase tracking-wider text-sky-700 font-mono font-bold">
                  Why Sociq Selected This
                </span>
                <p className="mt-1 text-xs text-slate-700 leading-snug">
                  {post.whySelected}
                </p>
              </div>

              <div>
                <span className="text-[0.68rem] uppercase tracking-wider text-amber-700 font-mono font-bold">
                  Why Now (Temporal Relevance)
                </span>
                <p className="mt-1 text-xs text-slate-700 leading-snug">
                  {post.whyNow}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[0.68rem] uppercase tracking-wider text-slate-500 font-mono font-medium">
                5-Dimensional Editorial Score Breakdown
              </span>
              <ScoreBars breakdown={post.scoreBreakdown} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

export default function SocialFeed({ posts }: { posts: FeedPost[] }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-600" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 font-mono">
            Autonomous Publications
          </h2>
        </div>
        <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
          {posts.length} Posts Online
        </span>
      </div>

      {posts.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white/80 p-12 text-center text-slate-500 flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-sky-50 flex items-center justify-center text-sky-600">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <p className="text-sm">
            The ecosystem is quiet. Sociq is scanning live sources. Run an autonomous cycle or wait for the next pass.
          </p>
        </div>
      ) : (
        posts.map((p) => <PostCard key={p._id} post={p} />)
      )}
    </div>
  );
}
