"use client";

import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Compass, PenLine, Radio } from "lucide-react";
import ProfileDropdown from "./ProfileDropdown";

export default function ProductPreviewBridge() {
  return (
    <section id="product-preview" data-gsap-scene="preview" className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div data-gsap-object className="rounded-2xl border border-[#8A2E5E]/12 bg-[#FFFDF7]/45 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] dark:border-white/10 dark:bg-white/[0.03] sm:p-5">
        <div className="flex flex-col gap-4 border-b border-[#8A2E5E]/10 pb-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">Product preview · sample</p>
            <p className="mt-1 font-display text-xl font-medium text-[var(--land-ink)] dark:text-[#FFF6DE]">The thought continues in your workspace.</p>
          </div>
          <ProfileDropdown />
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-[1.4fr_0.6fr]">
          <div className="rounded-xl border border-[#8A2E5E]/10 bg-[#F9EED4]/45 p-4 dark:border-white/10 dark:bg-white/[0.035]">
            <div className="flex items-center justify-between gap-3 font-mono-tech text-[9px] uppercase tracking-[0.16em] text-[var(--land-soft)]">
              <span>SOCIQ / Demo workspace</span>
              <span className="inline-flex items-center gap-1.5 text-[#047857] dark:text-[#34D399]"><span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />Autopilot</span>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-[#8A2E5E]/10 p-3 dark:border-white/10">
                <Radio className="h-4 w-4 text-[#F4664D]" aria-hidden="true" />
                <p className="mt-3 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Signal</p>
                <p className="mt-1 font-body text-xs font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Find something worth saying</p>
              </div>
              <div className="rounded-lg border border-[#8A2E5E]/10 p-3 dark:border-white/10">
                <PenLine className="h-4 w-4 text-[#FFC24B]" aria-hidden="true" />
                <p className="mt-3 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Voice</p>
                <p className="mt-1 font-body text-xs font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Clear · Curious · Direct</p>
              </div>
              <div className="rounded-lg border border-[#8A2E5E]/10 p-3 dark:border-white/10">
                <CheckCircle2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                <p className="mt-3 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Post</p>
                <p className="mt-1 font-body text-xs font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Ready for channels</p>
              </div>
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-[#8A2E5E]/10 p-4 dark:border-white/10">
            <div>
              <Compass className="h-4 w-4 text-[#8A2E5E] dark:text-[#FFC24B]" aria-hidden="true" />
              <p className="mt-3 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Next action</p>
              <p className="mt-1 font-body text-sm font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Carry this thought forward.</p>
            </div>
            <Link href="/dashboard" className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A2E5E] transition-colors hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:text-[#FFC24B] dark:hover:text-[#FFF6DE]">
              Open dashboard <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
