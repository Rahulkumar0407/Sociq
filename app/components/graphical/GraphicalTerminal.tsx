"use client";

import React, { useState, useEffect } from "react";
import { Check, Copy, Terminal as TerminalIcon } from "lucide-react";

export default function GraphicalTerminal() {
  const [copied, setCopied] = useState(false);
  const [activeStep, setActiveStep] = useState(0);

  const command = "npx sociq@latest sync --persona=founder --channels=linkedin,x,instagram";

  const handleCopy = () => {
    navigator.clipboard?.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev < 4 ? prev + 1 : prev));
    }, 900);
    return () => clearInterval(timer);
  }, []);

  return (
    <section className="relative px-4 sm:px-8 py-16 sm:py-24 text-center overflow-hidden">
      <div className="max-w-[800px] mx-auto">
        {/* Section Heading */}
        <h2 className="graphical-heading text-center text-[#171717] font-medium mb-4">
          Sync directly, or automate via SOCIQ CLI
        </h2>
        <p className="text-base sm:text-lg text-[#737373] mb-10 sm:mb-14 max-w-[620px] mx-auto">
          One terminal command feeds raw conversations into your calibrated voice engine and exports platform-native drafts.
        </p>

        {/* Mac Terminal Window — exact Graphical UI terminal component */}
        <div className="graphical-terminal-window text-left font-mono text-xs sm:text-[13px] rounded-2xl bg-[#141414] border border-white/10 shadow-2xl overflow-hidden">
          {/* Terminal Title Bar */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#1C1C1C] border-b border-white/8 select-none">
            {/* Traffic Lights */}
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-black/20" />
              <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-black/20" />
              <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-black/20" />
            </div>

            {/* Terminal Window Title */}
            <span className="text-white/50 text-xs font-mono">sociq-app — zsh</span>

            {/* Copy Action */}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 text-[11px] text-white/50 hover:text-white px-2 py-0.5 rounded-md hover:bg-white/10 transition-colors"
              title="Copy terminal command"
            >
              {copied ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>

          {/* Terminal Body */}
          <div className="p-5 sm:p-7 space-y-3 font-mono leading-relaxed text-zinc-300">
            {/* Command Line */}
            <div className="flex items-start gap-2 text-white">
              <span className="text-[#10B981] font-bold">sociq-app</span>
              <span className="text-[#FFC24B]">%</span>
              <span className="text-zinc-100 font-medium selection:bg-[#F4664D]">
                {command}
              </span>
            </div>

            {/* Execution Trace */}
            <div className="pt-2 space-y-2 text-zinc-400">
              <div className="flex items-center gap-2">
                <span className="text-[#FFC24B] animate-spin font-bold">⠋</span>
                <span>Connecting to Signal Universe across X, LinkedIn, and RSS…</span>
              </div>

              {activeStep >= 1 && (
                <div className="flex items-center gap-2 text-zinc-300">
                  <span className="text-[#10B981] font-bold">✔</span>
                  <span>Evaluated 48 developer conversations (42 discarded, 6 retained).</span>
                </div>
              )}

              {activeStep >= 2 && (
                <div className="flex items-center gap-2 text-zinc-300">
                  <span className="text-[#10B981] font-bold">✔</span>
                  <span>Extracted 3 high-conviction angles with 94% persona alignment.</span>
                </div>
              )}

              {activeStep >= 3 && (
                <div className="space-y-1.5 pl-5 border-l border-white/10 text-zinc-300">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#0077B5] font-bold">•</span>
                    <span>linkedin-take.md</span>
                    <span className="text-zinc-500">(530 chars / 3 key takeaways)</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-white font-bold">•</span>
                    <span>x-thread.md</span>
                    <span className="text-zinc-500">(240 chars / punchy hook diff)</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#E1306C] font-bold">•</span>
                    <span>instagram-brief.md</span>
                    <span className="text-zinc-500">(3-slide visual thesis)</span>
                  </div>
                </div>
              )}

              {activeStep >= 4 && (
                <div className="flex items-center gap-2 text-[#10B981] pt-1 font-semibold">
                  <span>✔</span>
                  <span>Memory Ledger updated. Zero redundant takes. Ready for review.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
