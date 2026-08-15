"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Brain, Cpu, Shield, Layers, Zap, Sparkles } from "lucide-react";

interface MemoryCluster {
  id: string;
  name: string;
  icon: typeof Brain;
  count: number;
  color: string;
  description: string;
  sampleTopics: string[];
}

const CLUSTERS: MemoryCluster[] = [
  {
    id: "inference",
    name: "Inference Optimization",
    icon: Zap,
    count: 28,
    color: "#0284c7",
    description: "KV Cache compression, PagedAttention, Speculative Decoding, and FP8/FP4 kernels.",
    sampleTopics: [
      "FlashAttention-3 FP8 Matrix Multiplications",
      "vLLM Paged KV Cache Memory Reduction",
      "Speculative Decoding with Medusa Heads",
    ],
  },
  {
    id: "infra",
    name: "LLM Infrastructure",
    icon: Cpu,
    count: 34,
    color: "#2563eb",
    description: "Distributed serving, Ray clusters, pipeline parallelism, and GPU cluster orchestration.",
    sampleTopics: [
      "DeepSeek-V3 Multi-Head Latent Attention",
      "Tensor Parallelism Overhead in 8xH100 Nodes",
      "Slurm vs Kubernetes for Autonomous Training Jobs",
    ],
  },
  {
    id: "agents",
    name: "Agent Architectures",
    icon: Brain,
    count: 19,
    color: "#059669",
    description: "Tool calling pipelines, multi-agent consensus, memory graph indexing, and self-correction loops.",
    sampleTopics: [
      "Autonomous Reflection in Multi-Agent Reasoning",
      "Tool-Use Benchmark Drift in Production Systems",
      "Long-Horizon Task Execution Protocols",
    ],
  },
  {
    id: "security",
    name: "AI Security & Guardrails",
    icon: Shield,
    count: 12,
    color: "#d97706",
    description: "Indirect prompt injection defense, sandboxed code execution, and model weight provenance.",
    sampleTopics: [
      "Contract-Grade Verifier for GPU Kernels",
      "Adversarial Prompt Injection in RAG Pipelines",
      "Deterministic Execution Guards in Code Agents",
    ],
  },
  {
    id: "models",
    name: "Open Source Models",
    icon: Layers,
    count: 22,
    color: "#7c3aed",
    description: "Weight releases, synthetic dataset distillation, MoE routing architectures, and post-training.",
    sampleTopics: [
      "Qwen 2.5 Coder Architecture Evaluation",
      "Mixture of Depths Routing Efficiency",
      "Llama 3.3 70B Quantized Benchmark Audit",
    ],
  },
];

export default function SemanticMemoryGraph() {
  const [selectedCluster, setSelectedCluster] = useState<MemoryCluster>(CLUSTERS[0]);

  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white/80 p-5 backdrop-blur-xl shadow-sm overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-600">
            <Brain className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Semantic Memory Clusters
              <span className="text-[0.68rem] px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-mono border border-sky-200 font-medium">
                Active Synapses
              </span>
            </h3>
            <p className="text-xs text-slate-500 font-normal">
              Sociq’s persistent knowledge graph used for topic continuity and deduplication.
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-500 font-mono font-medium">
          115 Concepts Indexed
        </div>
      </div>

      {/* Cluster Nodes Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
        {CLUSTERS.map((cluster) => {
          const isSelected = selectedCluster.id === cluster.id;
          const Icon = cluster.icon;

          return (
            <button
              key={cluster.id}
              onClick={() => setSelectedCluster(cluster)}
              className={`relative flex flex-col items-start gap-1.5 p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                isSelected
                  ? "bg-sky-50/90 border-sky-300 shadow-sm"
                  : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div
                  className="p-1.5 rounded-lg"
                  style={{
                    backgroundColor: `${cluster.color}15`,
                    color: cluster.color,
                  }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-mono font-bold text-slate-600">
                  {cluster.count}
                </span>
              </div>

              <span className="text-xs font-bold text-slate-900 line-clamp-1 mt-1">
                {cluster.name}
              </span>

              {isSelected && (
                <motion.div
                  layoutId="activeClusterBarLight"
                  className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-sky-600"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Cluster Details Drawer */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedCluster.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: selectedCluster.color }}
              />
              <h4 className="text-sm font-bold text-slate-900">
                {selectedCluster.name}
              </h4>
            </div>
            <span className="text-[0.7rem] text-slate-500 font-mono font-medium">
              Knowledge Domain
            </span>
          </div>

          <p className="text-xs text-slate-600 font-normal leading-relaxed">
            {selectedCluster.description}
          </p>

          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-[0.68rem] text-slate-500 font-mono uppercase tracking-wider font-medium">
              Recent Indexed Nodes
            </span>
            <div className="flex flex-wrap gap-2">
              {selectedCluster.sampleTopics.map((topic, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 font-medium shadow-2xs"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                  <span>{topic}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
