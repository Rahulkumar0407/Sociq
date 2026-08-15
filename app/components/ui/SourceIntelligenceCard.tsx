"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ShieldCheck,
  Radio,
  FileCode2,
  BookOpen,
  GitBranch,
  Flame,
  CheckCircle2,
  Activity,
  Layers,
} from "lucide-react";

interface SourceItem {
  id: string;
  name: string;
  category: string;
  icon: typeof ShieldCheck;
  confidence: number;
  health: "ONLINE" | "SYNCHRONIZED" | "SCANNING";
  frequency: string;
  signalToNoise: string;
  color: string;
  description: string;
  recentSignals: string[];
}

const SOURCES: SourceItem[] = [
  {
    id: "arxiv",
    name: "ArXiv cs.CL / cs.AI",
    category: "Peer-Reviewed Preprints",
    icon: BookOpen,
    confidence: 96,
    health: "SYNCHRONIZED",
    frequency: "Every 2 hrs",
    signalToNoise: "94% Signal",
    color: "#0284c7",
    description: "Deep technical architectures, mathematical formulations, and novel attention mechanisms.",
    recentSignals: [
      "Linear Attention with Chunk-level KV Recurrence",
      "Speculative Parallel Decoding in Mixture-of-Agents",
      "Hardware-Aware Quantization for FP4 Matrix Kernels",
    ],
  },
  {
    id: "github",
    name: "GitHub AI Repos & Kernels",
    category: "Open Source Code",
    icon: GitBranch,
    confidence: 92,
    health: "ONLINE",
    frequency: "Every 30 mins",
    signalToNoise: "89% Signal",
    color: "#2563eb",
    description: "Commit logs, release tags, CUDA/Triton kernels, and runtime frameworks (vLLM, SGLang, TensorRT-LLM).",
    recentSignals: [
      "vLLM v0.7.2 PagedAttention Cache Overhaul",
      "FlashInfer 0.2 CUDA Dispatch Optimization",
      "DeepSeek-V3 MoE Custom All-to-All Dispatch Kernel",
    ],
  },
  {
    id: "hacker_news",
    name: "HackerNews High-Signal",
    category: "Industry Discussions",
    icon: Flame,
    confidence: 84,
    health: "SYNCHRONIZED",
    frequency: "Real-time stream",
    signalToNoise: "78% Signal",
    color: "#d97706",
    description: "Post-mortems, production scaling bottlenecks, and engineer discussions filtered for hype.",
    recentSignals: [
      "Production GPU Cluster Outage due to NCCL Deadlock",
      "Scaling 10M Context Window in Self-Hosted RAG",
    ],
  },
  {
    id: "eng_blogs",
    name: "Systems Engineering Blogs",
    category: "Verified Tech Teams",
    icon: FileCode2,
    confidence: 95,
    health: "ONLINE",
    frequency: "Every 4 hrs",
    signalToNoise: "96% Signal",
    color: "#059669",
    description: "Official technical blogs from DeepMind, Meta FAIR, Anthropic, OpenAI, Mistral, and Berkeley Sky Computing.",
    recentSignals: [
      "Meta FAIR: Llama-3 Triton Kernel Deep-Dive",
      "Sky Computing: Fast Distributed Serving at Scale",
    ],
  },
];

export default function SourceIntelligenceCard() {
  const [selectedSource, setSelectedSource] = useState<SourceItem>(SOURCES[0]);

  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white/80 p-5 backdrop-blur-xl shadow-sm overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Source Verification & Confidence
              <span className="text-[0.68rem] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono border border-emerald-200 font-medium">
                4 Verified Streams
              </span>
            </h3>
            <p className="text-xs text-slate-500 font-normal">
              Sociq verifies provenance, benchmarks, and reproducibility across raw sources.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-600 font-medium">
          <Activity className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
          <span>Avg Confidence: 91.8%</span>
        </div>
      </div>

      {/* Source Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {SOURCES.map((source) => {
          const isSelected = selectedSource.id === source.id;
          const Icon = source.icon;

          return (
            <button
              key={source.id}
              onClick={() => setSelectedSource(source)}
              className={`relative flex flex-col items-start gap-2 p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                isSelected
                  ? "bg-emerald-50/80 border-emerald-300 shadow-sm"
                  : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div
                  className="p-1.5 rounded-lg"
                  style={{
                    backgroundColor: `${source.color}15`,
                    color: source.color,
                  }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[0.68rem] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold border border-slate-200">
                  {source.confidence}% Conf.
                </span>
              </div>

              <div>
                <span className="text-xs font-bold text-slate-900 block">
                  {source.name}
                </span>
                <span className="text-[0.68rem] text-slate-500 font-mono">
                  {source.category}
                </span>
              </div>

              <div className="flex items-center justify-between w-full pt-2 border-t border-slate-100 text-[0.68rem] font-mono text-slate-500">
                <span className="flex items-center gap-1 text-emerald-700 font-medium">
                  <Radio className="w-2.5 h-2.5 animate-pulse" />
                  {source.health}
                </span>
                <span>{source.frequency}</span>
              </div>

              {isSelected && (
                <motion.div
                  layoutId="activeSourceBarLight"
                  className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-emerald-600"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Source Details */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedSource.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: selectedSource.color }}
              />
              <h4 className="text-sm font-bold text-slate-900">
                {selectedSource.name}
              </h4>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-bold border border-emerald-200">
                {selectedSource.signalToNoise}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
              <Layers className="w-3.5 h-3.5 text-sky-600" />
              <span>Verified Ingestion Channel</span>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed font-normal">
            {selectedSource.description}
          </p>

          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-[0.68rem] text-slate-500 font-mono uppercase tracking-wider font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Recent High-Confidence Signals Passed to Evaluation Gate
            </span>
            <div className="flex flex-col gap-1.5 mt-1">
              {selectedSource.recentSignals.map((sig, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 shadow-2xs font-medium"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-sky-600" />
                    <span>{sig}</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-700">
                    PASS &bull; 90+ Score
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
