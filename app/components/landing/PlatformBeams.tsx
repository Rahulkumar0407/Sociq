"use client";

import { COMING_SOON_COPY } from "@/lib/platformAvailability";

export type BeamPlatform = "LinkedIn" | "X" | "Instagram";

const NODES: {
  key: BeamPlatform;
  name: string;
  manner: string;
  budget: string;
  badge: string;
  comingSoon?: "x" | "instagram";
}[] = [
  {
    key: "LinkedIn",
    name: "LinkedIn",
    manner: "thoughtful",
    budget: "3000",
    badge:
      "text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20",
  },
  {
    key: "X",
    name: "X",
    manner: "direct",
    budget: "Coming Soon",
    comingSoon: "x",
    badge:
      "text-[#2B0F20] dark:text-[#FFF6DE] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]",
  },
  {
    key: "Instagram",
    name: "Instagram",
    manner: "visual",
    budget: "Coming Soon",
    comingSoon: "instagram",
    badge:
      "text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/20",
  },
];

/**
 * PlatformBeams — one idea, one active channel, as an open index: the held
 * argument on the left, channel rows on hairlines to the right. LinkedIn is
 * active; X and Instagram rows are marked Coming Soon. Decorative — the tab
 * panel below carries the content.
 */
export default function PlatformBeams({ active }: { active: BeamPlatform }) {
  return (
    <div
      aria-hidden="true"
      className="relative mt-6 border-t border-[#8A2E5E]/15 py-5 dark:border-white/10"
    >
      <div className="relative z-10 grid items-center gap-4 sm:grid-cols-[1fr_1.1fr] sm:gap-8">
        <div className="max-w-[22rem]">
          <p className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">
            One idea
          </p>
          <p className="sociq-editorial mt-2 text-[1.35rem] leading-[1.05] text-[#2B0F20] dark:text-[#FFF6DE]">
            The useful change is the one people can feel.
          </p>
        </div>

        <div className="flex flex-col border-t border-[#8A2E5E]/15 dark:border-white/10">
          {NODES.map((node) => {
            const on = active === node.key;
            return (
              <div
                key={node.key}
                className={`flex items-center justify-between gap-3 border-b border-[#8A2E5E]/15 py-3 transition-opacity duration-300 dark:border-white/10 ${
                  on ? "" : "opacity-60"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`h-2 w-2 rounded-full ${on ? "bg-[#F4664D]" : "bg-[#966981]/50 dark:bg-white/20"}`}
                  />
                  <span className="font-body text-sm font-bold text-[#2B0F20] dark:text-[#FFF6DE]">
                    {node.name}
                  </span>
                  <span className="hidden text-[12px] text-[#6E3855] sm:inline dark:text-[#F4DDBB]">
                    {node.manner}
                  </span>
                  {node.comingSoon ? (
                    <span className="hidden font-mono-tech text-[9px] normal-case tracking-normal text-[#6E3855] sm:inline dark:text-[#F4DDBB]">
                      {COMING_SOON_COPY[node.comingSoon].description}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${node.badge}`}
                >
                  {node.budget}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
