"use client";

import { motion } from "motion/react";
import { ArrowUpRight, Code, Rocket, Feather, Users } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function WhoItsForSection() {
  const personas = [
    {
      role: "FOUNDERS",
      icon: Rocket,
      headline: "Build authority without becoming a full-time creator.",
      detail:
        "Stay top of mind with investors, customers, and top talent by sharing your strategic insights and industry vision without spending 10 hours a week writing.",
    },
    {
      role: "BUILDERS & ENGINEERS",
      icon: Code,
      headline: "Share what you're learning while you build.",
      detail:
        "Turn technical breakthroughs, architecture decisions, and code lessons into authoritative content that establishes deep developer credibility.",
    },
    {
      role: "CREATORS",
      icon: Feather,
      headline: "Create more without sacrificing your unique voice.",
      detail:
        "Multiply your output across multiple networks simultaneously while maintaining total editorial precision over your tone and narrative quality.",
    },
    {
      role: "TEAMS & AGENCIES",
      icon: Users,
      headline: "Keep everyone's social presence moving in unison.",
      detail:
        "Maintain high-cadence distribution for executive profiles, company brands, and technical leads with centralized guardrails and approval workflows.",
    },
  ];

  return (
    <section
      id="who-its-for"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-white dark:bg-[#0e1118] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14">
        {/* Section Header */}
        <div className="flex flex-col gap-4 max-w-3xl">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              WHO IT&apos;S FOR
            </span>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["BUILT FOR PEOPLE", "WHO NEED TO", "STAY VISIBLE."]}
            className="text-3xl sm:text-5xl md:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.02]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-xl">
              Whether you&apos;re shipping an open-source framework or scaling a venture-backed startup, Sociq automates the friction of staying relevant.
            </p>
          </ScrollReveal>
        </div>

        {/* 4-Item Editorial Grid with Clean Separators */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12">
          {personas.map((p, idx) => {
            const Icon = p.icon;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-30px" }}
                transition={{
                  duration: 0.65,
                  delay: idx * 0.1,
                  ease: [0.215, 0.61, 0.355, 1],
                }}
                className="flex flex-col gap-4 p-8 rounded-3xl bg-[#faf9fc] dark:bg-[#121620] border border-slate-200/80 dark:border-white/8 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:bg-white dark:hover:bg-[#151924] hover:shadow-lg hover:shadow-[#5B5BF7]/5 dark:hover:shadow-black/40 transition-all duration-300 group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-700 dark:text-slate-300 group-hover:bg-[#5B5BF7] dark:group-hover:bg-[#6B6BFF] group-hover:text-white group-hover:border-[#5B5BF7] transition-colors">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold tracking-[0.15em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                      {p.role}
                    </span>
                  </div>

                  <ArrowUpRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight leading-snug">
                  {p.headline}
                </h3>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                  {p.detail}
                </p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
