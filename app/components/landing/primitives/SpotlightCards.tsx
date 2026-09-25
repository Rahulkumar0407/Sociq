"use client";

import { useState } from "react";
import { Fingerprint, History, PenLine, Radar, Share2, ShieldCheck } from "lucide-react";

export interface SpotlightCardItem {
  id: string;
  label: string;
  title: string;
  description: string;
  accent: "amber" | "coral" | "plum" | "emerald";
}

interface SpotlightCardsProps {
  items: readonly SpotlightCardItem[];
}

const icons = {
  voice: Fingerprint,
  discovery: Radar,
  creation: PenLine,
  channels: Share2,
  memory: History,
  control: ShieldCheck,
} as const;

const accentStyles = {
  amber: { dot: "bg-[#FFC24B]", text: "text-[#8A2E5E] dark:text-[#FFC24B]", line: "from-[#FFC24B]/70" },
  coral: { dot: "bg-[#F4664D]", text: "text-[#F4664D] dark:text-[#F4664D]", line: "from-[#F4664D]/70" },
  plum: { dot: "bg-[#8A2E5E] dark:bg-[#FFC24B]", text: "text-[#8A2E5E] dark:text-[#FFC24B]", line: "from-[#8A2E5E]/70 dark:from-[#FFC24B]/70" },
  emerald: { dot: "bg-[#10B981]", text: "text-[#047857] dark:text-[#34D399]", line: "from-[#10B981]/70" },
} as const;

export default function SpotlightCards({ items }: SpotlightCardsProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);

  return (
    <section id="inside" data-gsap-scene="capabilities" className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">          06 / Inside SOCIQ</p>
          <h2 className="mt-2 font-display text-2xl font-medium text-[var(--land-ink)] sm:text-3xl">One system, six quiet moves.</h2>
        </div>
        <p className="hidden max-w-xs text-right font-mono-tech text-[10px] uppercase leading-relaxed tracking-[0.14em] text-[var(--land-soft)] sm:block">The recap is only here after the product has shown its work.</p>
      </div>

      <div data-gsap-object className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const Icon = icons[item.id as keyof typeof icons] ?? Fingerprint;
          const accent = accentStyles[item.accent];
          const dimmed = focusedId !== null && focusedId !== item.id;
          return (
            <article
              key={item.id}
              tabIndex={0}
              data-active={focusedId === item.id ? "true" : "false"}
              aria-labelledby={`capability-${item.id}`}
              onFocus={() => setFocusedId(item.id)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedId(null);
              }}
              onPointerMove={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                const x = ((event.clientX - rect.left) / rect.width) * 100;
                const y = ((event.clientY - rect.top) / rect.height) * 100;
                event.currentTarget.style.setProperty("--spot-x", `${x}%`);
                event.currentTarget.style.setProperty("--spot-y", `${y}%`);
                event.currentTarget.style.setProperty("--tilt-x", `${((0.5 - y / 100) * 4).toFixed(2)}deg`);
                event.currentTarget.style.setProperty("--tilt-y", `${((x / 100 - 0.5) * 5).toFixed(2)}deg`);
              }}
              onPointerLeave={(event) => {
                event.currentTarget.style.setProperty("--spot-x", "50%");
                event.currentTarget.style.setProperty("--spot-y", "35%");
                event.currentTarget.style.setProperty("--tilt-x", "0deg");
                event.currentTarget.style.setProperty("--tilt-y", "0deg");
              }}
              className={`sociq-spotlight-card group relative min-h-[148px] overflow-hidden rounded-2xl border border-[#8A2E5E]/12 bg-[#FFFDF7]/55 p-5 outline-none transition-opacity duration-200 focus-visible:ring-4 focus-visible:ring-[#FFC24B]/40 dark:border-white/10 dark:bg-white/[0.035] ${dimmed ? "opacity-60" : "opacity-100"}`}
            >
              <div className="relative z-10 flex h-full flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-4">
                  <span className={`font-mono-tech text-[10px] font-bold uppercase tracking-[0.2em] ${accent.text}`}>{item.label}</span>
                  <Icon className={`h-4 w-4 shrink-0 ${accent.text}`} aria-hidden="true" strokeWidth={1.7} />
                </div>
                <div>
                  <h3 id={`capability-${item.id}`} className="font-display text-xl font-medium text-[var(--land-ink)]">{item.title}</h3>
                  <p className="mt-1.5 max-w-[24ch] font-body text-sm leading-relaxed text-[var(--land-soft)]">{item.description}</p>
                </div>
                <span className={`h-px w-12 bg-gradient-to-r ${accent.line} to-transparent`} aria-hidden="true" />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
