"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Sliders,
  Check,
  ChevronDown,
  Layers,
  Sun,
  Moon,
  Radio,
  Plus,
  Compass,
  FileText,
  Inbox,
  Users,
  Settings,
  Flame,
  Volume2,
} from "lucide-react";

export default function GraphicalEditorPreview() {
  // Theme / appearance state inside preview
  const [editorMode, setEditorMode] = useState<"light" | "dark">("light");
  const [activeTab, setActiveTab] = useState<"theme" | "components">("theme");
  const [selectedFormat, setSelectedFormat] = useState<"all" | "single">("all");
  const [postCadence, setPostCadence] = useState(3);
  const [autoDispatch, setAutoDispatch] = useState(true);
  const [voiceTone, setVoiceTone] = useState<"Pragmatic" | "Analytical" | "Provocative">("Pragmatic");
  const [published, setPublished] = useState(false);

  // 2D Character coordinate point (Airy, Quiet, Bold, Compact)
  // X: 0 (Quiet) to 100 (Bold), Y: 0 (Airy) to 100 (Compact)
  const [charPoint, setCharPoint] = useState({ x: 65, y: 35 });

  const handleCoordinateClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(10, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
    setCharPoint({ x, y });
  };

  const handlePublish = () => {
    setPublished(true);
    setTimeout(() => setPublished(false), 2400);
  };

  return (
    <section className="relative px-4 sm:px-8 py-12 sm:py-20 overflow-hidden">
      <div className="max-w-[1240px] mx-auto">
        {/* Section Header */}
        <div className="text-center mb-10 sm:mb-14">
          <h2 className="graphical-heading text-center text-[#171717] font-medium mb-3">
            Craft your voice in SOCIQ
          </h2>
          <p className="text-base sm:text-lg text-[#737373]">
            Calibrate perspective, test multi-platform formats, and govern autonomous publishing.
          </p>
        </div>

        {/* 40px Rounded Preview Surface — exact Graphical UI stage container */}
        <div
          className={`graphical-stage-surface relative rounded-[32px] sm:rounded-[40px] border transition-colors duration-300 p-4 sm:p-7 pb-24 ${
            editorMode === "dark"
              ? "bg-[#140B12] border-white/10 text-white"
              : "bg-[#F7F6F3] border-black/[0.08] text-[#171717]"
          }`}
        >
          {/* 3-Column Preview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            {/* ─── COLUMN 1 (4 cols) ────────────────────────── */}
            <div className="lg:col-span-4 flex flex-col gap-5 sm:gap-6">
              {/* Card 1: Balance / Signal Figure with Peeking Red Card */}
              <div className="relative pt-3">
                {/* Layered Peeking Accent Card */}
                <div
                  className="absolute inset-x-2 top-0 h-10 rounded-2xl bg-linear-to-r from-[#FFC24B] to-[#F4664D] shadow-md -z-0"
                  aria-hidden="true"
                />

                {/* Front White/Surface Card */}
                <div
                  className={`relative z-10 rounded-2xl p-5 sm:p-6 shadow-sm border transition-colors duration-200 ${
                    editorMode === "dark"
                      ? "bg-[#1E121C] border-white/8 text-white"
                      : "bg-white border-black/6 text-[#171717]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#8A2E5E] dark:text-[#FFC24B]">
                      Signal Discovery
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#10B981]/10 text-[#10B981] font-medium">
                      Live Stream
                    </span>
                  </div>

                  <div className="text-3xl sm:text-4xl font-extrabold tracking-tight mb-4">
                    1,420 <span className="text-base font-normal text-[#737373]">Signals</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-3 border-t border-b border-black/6 dark:border-white/8 mb-5">
                    <div>
                      <div className="text-[11px] text-[#737373] uppercase tracking-wider">Velocity</div>
                      <div className="text-sm font-bold text-[#10B981]">+34% / 24h</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#737373] uppercase tracking-wider">Quality Gate</div>
                      <div className="text-sm font-bold text-[#8A2E5E] dark:text-[#FFC24B]">94% Conviction</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handlePublish}
                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 shadow-sm ${
                      published
                        ? "bg-[#10B981] text-white"
                        : editorMode === "dark"
                        ? "bg-[#FFC24B] text-[#140B12] hover:bg-[#ffb020]"
                        : "bg-[#171717] text-white hover:bg-black"
                    }`}
                  >
                    {published ? (
                      <>
                        <Check className="w-4 h-4" /> Ready for Dispatch
                      </>
                    ) : (
                      "Publish Take"
                    )}
                  </button>
                </div>
              </div>

              {/* Card 2: Options Figure (Formats) */}
              <div
                className={`rounded-2xl p-4 sm:p-5 border transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1E121C] border-white/8 text-white"
                    : "bg-white border-black/6 text-[#171717]"
                }`}
              >
                <div
                  onClick={() => setSelectedFormat("all")}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all duration-150 mb-3 ${
                    selectedFormat === "all"
                      ? "border-[#F4664D]/50 bg-[#F4664D]/5 dark:bg-[#F4664D]/10"
                      : "border-transparent hover:bg-black/3 dark:hover:bg-white/3"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        selectedFormat === "all"
                          ? "border-[#F4664D] bg-[#F4664D]"
                          : "border-black/30 dark:border-white/30"
                      }`}
                    >
                      {selectedFormat === "all" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div>
                      <div className="text-sm font-semibold">3 Native Formats</div>
                      <div className="text-xs text-[#737373]">LinkedIn, X, Instagram</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F4664D] text-white">
                    Recommended
                  </span>
                </div>

                <div
                  onClick={() => setSelectedFormat("single")}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all duration-150 ${
                    selectedFormat === "single"
                      ? "border-[#F4664D]/50 bg-[#F4664D]/5 dark:bg-[#F4664D]/10"
                      : "border-transparent hover:bg-black/3 dark:hover:bg-white/3"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        selectedFormat === "single"
                          ? "border-[#F4664D] bg-[#F4664D]"
                          : "border-black/30 dark:border-white/30"
                      }`}
                    >
                      {selectedFormat === "single" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div>
                      <div className="text-sm font-semibold">Single Channel Take</div>
                      <div className="text-xs text-[#737373]">Target individual platform</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 3: Palette & Neutrals Figure */}
              <div
                className={`rounded-2xl p-4 sm:p-5 border transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1E121C] border-white/8 text-white"
                    : "bg-white border-black/6 text-[#171717]"
                }`}
              >
                <div className="text-xs font-semibold text-[#737373] uppercase tracking-wider mb-2.5">
                  Solar Flare Brand Tokens
                </div>
                {/* 5 Brand Swatches */}
                <div className="grid grid-cols-5 gap-1.5 h-8 rounded-lg overflow-hidden mb-3">
                  <div className="bg-[#FFC24B]" title="Kerria Gold #FFC24B" />
                  <div className="bg-[#F4664D]" title="Wild Plum #F4664D" />
                  <div className="bg-[#8A2E5E]" title="Inked Violet #8A2E5E" />
                  <div className="bg-[#2B0F20]" title="Deep Obsidian #2B0F20" />
                  <div className="bg-[#FFF6DE]" title="Rose Rice #FFF6DE" />
                </div>
                {/* Neutral Bar */}
                <div className="h-3 rounded-md bg-linear-to-r from-white via-zinc-400 to-black/90 border border-black/10 dark:border-white/10" />
              </div>
            </div>

            {/* ─── COLUMN 2 (4 cols) ────────────────────────── */}
            <div className="lg:col-span-4 flex flex-col gap-5 sm:gap-6">
              {/* Card 1: Type Specimen */}
              <div
                className={`rounded-2xl p-5 border transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1E121C] border-white/8 text-white"
                    : "bg-white border-black/6 text-[#171717]"
                }`}
              >
                <div className="flex items-baseline justify-between mb-2">
                  <div className="text-3xl font-extrabold tracking-tight">Aa 123 #&!</div>
                  <span className="text-xs text-[#737373]">Clash Display</span>
                </div>
                <div className="text-xs text-[#737373] mb-3">Voice Preset Tones:</div>
                <div className="flex items-center gap-1.5">
                  {(["Pragmatic", "Analytical", "Provocative"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setVoiceTone(t)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-all duration-150 ${
                        voiceTone === t
                          ? "bg-[#171717] text-white dark:bg-white dark:text-[#171717] shadow-xs"
                          : "bg-black/5 dark:bg-white/5 text-[#737373] hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Card 2: Navigation & Post Preview Figure */}
              <div
                className={`rounded-2xl p-4 border overflow-hidden transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1E121C] border-white/8 text-white"
                    : "bg-white border-black/6 text-[#171717]"
                }`}
              >
                <div className="grid grid-cols-12 gap-3">
                  {/* Left Mini Sidebar (6 cols) */}
                  <div className="col-span-6 border-r border-black/6 dark:border-white/8 pr-3">
                    <div className="flex items-center justify-between text-xs font-semibold mb-3">
                      <span>Studio</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#737373]" />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F4664D] text-white text-xs font-semibold shadow-xs">
                        <Compass className="w-3.5 h-3.5" />
                        <span>Topic Radar</span>
                      </div>
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#737373] hover:text-[#171717] dark:hover:text-white">
                        <FileText className="w-3.5 h-3.5" />
                        <span>Drafts</span>
                      </div>
                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#737373] hover:text-[#171717] dark:hover:text-white">
                        <div className="flex items-center gap-2">
                          <Inbox className="w-3.5 h-3.5" />
                          <span>Queue</span>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 bg-black/10 dark:bg-white/15 rounded-full">
                          8
                        </span>
                      </div>
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#737373] hover:text-[#171717] dark:hover:text-white">
                        <Layers className="w-3.5 h-3.5" />
                        <span>Memory</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Page Feed Preview (6 cols) */}
                  <div className="col-span-6 pl-1 flex flex-col justify-between py-1">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#737373] mb-2">
                        Active Draft
                      </div>
                      <div className="p-2 rounded-lg bg-black/3 dark:bg-white/5 border border-black/6 dark:border-white/8 text-[11px] font-medium leading-snug line-clamp-3">
                        {voiceTone === "Pragmatic"
                          ? "We spent two weeks testing autonomous agent harnesses. Requiring unit test checks before generation dropped failures by 42%."
                          : voiceTone === "Analytical"
                          ? "Generative completion is probabilistic. Deterministic harnesses with AST diff checks double reliability."
                          : "Stop measuring AI code output. Generating 500 lines of uninspected code in 30s is debt on fast-forward."}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#0077B5]/10 text-[#0077B5]">
                        LinkedIn
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/10">
                        X
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 3: Form Controls Figure */}
              <div
                className={`rounded-2xl p-4 sm:p-5 border transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1E121C] border-white/8 text-white"
                    : "bg-white border-black/6 text-[#171717]"
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-[#737373] mb-3">
                  Persona Governance
                </div>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-black/6 dark:border-white/8">
                    <span className="text-[#737373]">Persona</span>
                    <span className="font-semibold">Founder / Tech Lead</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-black/6 dark:border-white/8">
                    <span className="text-[#737373]">Weekly Cadence</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPostCadence((prev) => Math.max(1, prev - 1))}
                        className="w-5 h-5 rounded-md bg-black/5 dark:bg-white/10 flex items-center justify-center font-bold"
                      >
                        −
                      </button>
                      <span className="font-bold w-4 text-center">{postCadence}</span>
                      <button
                        type="button"
                        onClick={() => setPostCadence((prev) => Math.min(7, prev + 1))}
                        className="w-5 h-5 rounded-md bg-black/5 dark:bg-white/10 flex items-center justify-center font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-[#737373]">Auto-Stage Takes</span>
                    <button
                      type="button"
                      onClick={() => setAutoDispatch((prev) => !prev)}
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 ${
                        autoDispatch ? "bg-[#10B981]" : "bg-black/20 dark:bg-white/20"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                          autoDispatch ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ─── COLUMN 3 (4 cols): Theme / Voice Inspector ──── */}
            <div className="lg:col-span-4">
              <div
                className={`rounded-2xl p-5 border shadow-sm transition-colors duration-200 ${
                  editorMode === "dark"
                    ? "bg-[#1A1118] border-white/12 text-white"
                    : "bg-[#1D1B19] border-black/10 text-white"
                }`}
              >
                {/* Inspector Header */}
                <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-white/10">
                  <span className="text-sm font-semibold tracking-wide">Voice Engine</span>
                  <div className="flex items-center gap-1.5 text-xs text-white/70 hover:text-white cursor-pointer">
                    <span>Edit</span>
                    <Sliders className="w-3.5 h-3.5" />
                  </div>
                </div>

                <div className="space-y-4 text-xs">
                  {/* Style selector */}
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/8">
                    <span className="text-white/60">Voice Profile</span>
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <span>{voiceTone}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-white/50" />
                    </div>
                  </div>

                  {/* Character 2D Quadrant */}
                  <div>
                    <div className="text-white/60 mb-2">Character Quadrant</div>
                    <div
                      onClick={handleCoordinateClick}
                      className="relative h-28 w-full rounded-xl bg-white/5 border border-white/10 cursor-crosshair overflow-hidden select-none"
                    >
                      {/* Grid Lines */}
                      <div className="absolute inset-x-0 top-1/2 h-[1px] bg-white/8" />
                      <div className="absolute inset-y-0 left-1/2 w-[1px] bg-white/8" />
                      {/* Labels */}
                      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[10px] text-white/40 uppercase tracking-widest font-mono">
                        Airy
                      </span>
                      <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] text-white/40 uppercase tracking-widest font-mono">
                        Compact
                      </span>
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-white/40 uppercase tracking-widest font-mono">
                        Quiet
                      </span>
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-white/40 uppercase tracking-widest font-mono">
                        Bold
                      </span>
                      {/* Interactive Point */}
                      <div
                        className="absolute w-3.5 h-3.5 rounded-full bg-white shadow-lg border-2 border-[#F4664D] -translate-x-1/2 -translate-y-1/2 transition-all duration-150"
                        style={{ left: `${charPoint.x}%`, top: `${charPoint.y}%` }}
                      />
                    </div>
                  </div>

                  {/* Motion / Cadence */}
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/8">
                    <span className="text-white/60">Cadence</span>
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <span>Snappy / 3x wk</span>
                      <ChevronDown className="w-3.5 h-3.5 text-white/50" />
                    </div>
                  </div>

                  {/* Color Gradient Wheel */}
                  <div>
                    <div className="text-white/60 mb-2">Solar Flare Accents</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-7 rounded-lg bg-linear-to-r from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] relative p-0.5">
                        <div className="w-4 h-full rounded-md bg-white border border-black/40 shadow-sm mx-auto" />
                      </div>
                      <button
                        type="button"
                        className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white/70 hover:text-white"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Neutrals */}
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/8">
                    <span className="text-white/60">Surfaces</span>
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <span>Warm Cream</span>
                      <ChevronDown className="w-3.5 h-3.5 text-white/50" />
                    </div>
                  </div>

                  {/* Primary Action */}
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/8">
                    <span className="text-white/60">Handoff</span>
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <span>One-Click Review</span>
                      <ChevronDown className="w-3.5 h-3.5 text-white/50" />
                    </div>
                  </div>

                  {/* Typography */}
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/8">
                    <span className="text-white/60">Editorial Font</span>
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <span>Clash Display</span>
                      <ChevronDown className="w-3.5 h-3.5 text-white/50" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ─── BOTTOM FLOATING DOCK — exact Graphical UI reference dock ─── */}
          <div className="absolute bottom-5 inset-x-0 flex justify-center z-20 pointer-events-none px-4">
            <div className="pointer-events-auto flex items-center gap-2 p-1.5 rounded-full bg-white/95 dark:bg-[#1D1B19]/95 backdrop-blur-xl border border-black/10 dark:border-white/10 shadow-lg">
              {/* Tabs */}
              <div className="flex items-center gap-1 bg-black/5 dark:bg-white/5 p-0.5 rounded-full">
                <button
                  type="button"
                  onClick={() => setActiveTab("theme")}
                  className={`flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold transition-all duration-150 ${
                    activeTab === "theme"
                      ? "bg-white text-[#171717] dark:bg-[#2A2624] dark:text-white shadow-xs"
                      : "text-[#737373] hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#F4664D]" />
                  <span>Voice Engine</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("components")}
                  className={`flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold transition-all duration-150 ${
                    activeTab === "components"
                      ? "bg-white text-[#171717] dark:bg-[#2A2624] dark:text-white shadow-xs"
                      : "text-[#737373] hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-[#8A2E5E]" />
                  <span>Components</span>
                </button>
              </div>

              {/* Sun/Moon Appearance Toggle */}
              <button
                type="button"
                onClick={() => setEditorMode((prev) => (prev === "light" ? "dark" : "light"))}
                aria-label={`Switch preview to ${editorMode === "light" ? "dark" : "light"} mode`}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#737373] hover:text-[#171717] dark:hover:text-white transition-colors duration-150"
              >
                {editorMode === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#FFC24B]" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
