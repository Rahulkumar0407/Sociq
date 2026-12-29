import {
  Check,
  Cpu,
  Activity,
  Terminal,
  Sliders,
} from "./GraphicalIcons";
import AgentWorkspaceLoader from "./AgentWorkspaceLoader";

export default function GraphicalAgentWorkspace() {
  return (
    <section
      id="workspace"
      className="relative px-4 sm:px-8 py-16 sm:py-24 text-center overflow-hidden bg-white select-none"
    >
      <div className="max-w-[1240px] mx-auto">
        {/* Section Heading */}
        <h2 className="graphical-heading text-center text-[#171717] font-medium mb-3 text-2xl sm:text-4xl tracking-tight">
          From an idea to a ready-to-share post.
        </h2>
        <p className="text-sm sm:text-base text-[#737373] mb-8 sm:mb-12 max-w-[660px] mx-auto leading-relaxed">
          Pick a topic you care about, match your writing style, and create drafts formatted for LinkedIn (with X and Instagram coming soon).
        </p>

        {/* Mac Window Canvas Container */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#0c0d12] border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.5)] overflow-hidden text-left relative">
          {/* macOS Title Bar */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-[#13141a] border-b border-white/[0.08] select-none">
            {/* Window Controls */}
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-black/30" />
              <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-black/30" />
              <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-black/30" />
            </div>

            {/* Window Center Title */}
            <span className="text-xs sm:text-sm font-semibold text-zinc-300">
              SOCIQ Post Studio — Interactive Demo
            </span>

            {/* Live Pipeline Badge */}
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.06] text-zinc-400 border border-white/10">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                Demo Preview
              </span>
            </div>
          </div>

          {/* Mobile & Tablet Stacked Pipeline (< 1024px) */}
          <div
            className="lg:hidden p-4 sm:p-6 space-y-3 bg-[#0c0d12]"
            style={{
              backgroundImage: "radial-gradient(circle, #20232d 1.1px, transparent 1.1px)",
              backgroundSize: "24px 24px",
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Terminal className="w-4 h-4 text-[#FDE047]" />
                  <span className="font-medium text-sm">1. Pick a Topic</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Share an interesting project you worked on, a problem you solved, or a practical lesson you learned.
                </p>
              </div>
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="w-4 h-4 text-[#F43F5E]" />
                  <span className="font-medium text-sm">2. Remove Clutter</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Drops generic AI buzzwords and keeps the signal clear.
                </p>
              </div>
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Sliders className="w-4 h-4 text-[#A855F7]" />
                  <span className="font-medium text-sm">3. Match Your Style</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Writes how you actually speak, ready for your review.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#15161c] border border-white/15 p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-4 h-4 text-[#38BDF8]" />
                <span className="font-medium text-sm">Post Creator</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300 font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#FDE047]" /> your idea
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#F43F5E]" /> clear words
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#A855F7]" /> your voice
                </span>
              </div>
            </div>
          </div>

          {/* Live Deliverables Output Drawer (static, mobile & tablet) */}
          <div className="lg:hidden p-5 sm:p-6 bg-[#101218] border-t border-white/10 text-white transition-opacity duration-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30">
                  Ready for Review
                </span>
                <h3 className="text-sm font-semibold text-zinc-200">
                  Sample Drafts: “Why fixing a bug in one line took an entire hour”
                </h3>
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                <span>Drafting: <strong className="text-white">1 min</strong></span>
                <span>•</span>
                <span>Tone: <strong className="text-[#FFC24B]">Your own</strong></span>
              </div>
            </div>

            {/* Platform Outputs (LinkedIn Active; X & Instagram Coming Soon) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/15 hover:border-white/25 transition-colors">
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="font-bold text-[#5BA3EC]">LinkedIn Post</span>
                  <span className="text-[10px] font-mono text-emerald-400">Active today</span>
                </div>
                <p className="text-[11.5px] text-zinc-300 line-clamp-2 leading-relaxed">
                  “I spent an hour debugging an issue today. The fix was just one line of code. Understanding why it worked took much longer. Here is what I learned...”
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 opacity-80">
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="font-bold text-white">X / Twitter</span>
                  <span className="text-[10px] font-mono text-zinc-400">Coming soon</span>
                </div>
                <p className="text-[11.5px] text-zinc-400 line-clamp-2 leading-relaxed">
                  “One line of code fixed my bug today, but took an hour to understand. The best lessons always come from fixing things that broke.”
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 opacity-80">
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="font-bold text-[#FF9DBE]">Instagram Slide</span>
                  <span className="text-[10px] font-mono text-zinc-400">Coming soon</span>
                </div>
                <p className="text-[11.5px] text-zinc-400 line-clamp-2 leading-relaxed">
                  “Why the smallest code fixes often teach you the biggest lessons. Slide to read what happened.”
                </p>
              </div>
            </div>
          </div>

          {/* Desktop Interactive Canvas Viewport (>= 1024px, lazily mounted) */}
          <AgentWorkspaceLoader />
        </div>
      </div>
    </section>
  );
}
