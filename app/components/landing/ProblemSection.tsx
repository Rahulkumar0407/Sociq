"use client";

import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function ProblemSection() {
  const problems = [
    {
      num: "01",
      title: "THE DISCOVERY DILEMMA",
      desc: "Finding relevant topics across fragmented platforms consumes hours of manual research and context switching.",
    },
    {
      num: "02",
      title: "THE ADAPTATION TAX",
      desc: "One idea needs to become native content for every network. Manual rewrites for LinkedIn, X, and Instagram drain creative momentum.",
    },
    {
      num: "03",
      title: "THE CONSISTENCY TRAP",
      desc: "Maintaining a consistent publishing cadence becomes exhausting. Context switching across dashboards leads to broken distribution.",
    },
  ];

  return (
    <section
      id="problem"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-white dark:bg-[#0e1118] border-t border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
        {/* Left Column: Sticky Editorial Headline */}
        <div className="lg:col-span-5 flex flex-col gap-4 lg:sticky lg:top-32">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              THE BOTTLENECK
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={["YOUR AUDIENCE IS MOVING.", "YOUR CONTENT SHOULD TOO."]}
            className="text-3xl sm:text-5xl lg:text-5xl font-black text-slate-950 dark:text-white tracking-tight leading-[1.02] uppercase"
          />

          <BlurFade delay={0.2}>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
              The modern social ecosystem demands presence across multiple networks, but manual creation fractures your focus and wastes valuable creative hours.
            </p>
          </BlurFade>
        </div>

        {/* Right Column: 3 Numbered Editorial Rows */}
        <div className="lg:col-span-7 flex flex-col divide-y divide-slate-200/80 dark:divide-white/10">
          {problems.map((p, idx) => (
            <BlurFade key={p.num} delay={0.15 + idx * 0.1} yOffset={20}>
              <div className="py-7 sm:py-9 flex gap-6 sm:gap-9 group items-start">
                <span className="font-mono text-3xl sm:text-5xl font-black text-slate-300 dark:text-slate-700 group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] transition-colors duration-200 select-none flex-shrink-0">
                  {p.num}
                </span>
                <div className="flex flex-col gap-2">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight">
                    {p.title}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {p.desc}
                  </p>
                </div>
              </div>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
