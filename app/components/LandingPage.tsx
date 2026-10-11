"use client";

import Link from "next/link";
import { motion, useInView } from "motion/react";
import { ArrowDown, ArrowRight, Check, Menu, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import FlareField, { useFlareZone } from "@/app/components/landing/FlareField";
import SociqLogo from "@/app/components/ui/SociqLogo";
import LiveDraft, { type Stage } from "@/app/components/landing/LiveDraft";
import { SwitchButton } from "@/app/components/ui/ThemeToggle";

const stages = [
  { id: "signal", title: "Signal", copy: "SOCIQ looks across relevant sources first.", detail: "It gathers 48 incoming signals, not drafts." },
  { id: "gate", title: "Gate", copy: "Only candidates that clear the threshold move forward.", detail: "20 ideas are judged. Weak ones are struck before they become posts." },
  { id: "angle", title: "Angle", copy: "The selected idea gets the sharpest treatment.", detail: "SOCIQ chooses a path that fits your point of view." },
  { id: "draft", title: "Draft", copy: "The small idea becomes a real post.", detail: "It is written to sound like you, with saved context in the background." },
  { id: "check", title: "Check", copy: "Claims are inspected before the draft can move on.", detail: "If the evidence will not carry it, SOCIQ marks it for qualification." },
  { id: "adapt", title: "Adapt", copy: "The same thought becomes native to each platform.", detail: "LinkedIn, X, and Instagram get different shapes, not the same copy-paste." },
  { id: "approve", title: "Approve", copy: "Nothing posts itself.", detail: "SOCIQ prepares the work. You decide what leaves the desk." },
] as const;

type StageId = (typeof stages)[number]["id"];

function StageNav({ active, setActive }: { active: StageId; setActive: (stage: StageId) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
      {stages.map((stage) => {
        const current = active === stage.id;
        return (
          <button
            key={stage.id}
            type="button"
            aria-pressed={current}
            onClick={() => setActive(stage.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-left text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 ${current ? "border-[#8A2E5E]/30 bg-[#F4664D]/10 text-[#2B0F20] dark:text-[#FFF6DE]" : "border-[#8A2E5E]/12 bg-[#FFFDF7] text-[#6E3855] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#F4DDBB]"}`}
          >
            <span className="font-mono-tech mr-1.5 text-[9px] uppercase tracking-[0.12em] text-[#8A2E5E] dark:text-[#FFC24B]">{stage.title}</span>
            {stage.copy}
          </button>
        );
      })}
    </div>
  );
}

function StageSection({
  stage,
  activeStage,
  setActiveStage,
}: {
  stage: (typeof stages)[number];
  activeStage: StageId;
  setActiveStage: (stage: StageId) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: "-45% 0px -45% 0px" });

  useEffect(() => {
    if (visible) setActiveStage(stage.id);
  }, [visible, setActiveStage, stage.id]);

  const active = activeStage === stage.id;

  return (
    <div ref={ref} className="flex flex-col justify-center border-b border-[#8A2E5E]/10 py-14 last:border-b-0 dark:border-white/10">
      <p className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">
        {stage.title}
      </p>
      <h2 className={`mt-3 max-w-[18ch] text-2xl leading-[1.15] transition-opacity sm:text-3xl ${active ? "opacity-100" : "opacity-55"}`}>
        {stage.copy}
      </h2>
      <p className="mt-4 max-w-[34ch] text-[15px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
        {stage.detail}
      </p>
    </div>
  );
}

function ProductDesk() {
  const [desktopStage, setDesktopStage] = useState<StageId>("signal");
  const [mobileStage, setMobileStage] = useState<StageId>("signal");

  return (
    <section id="desk" className="mx-auto max-w-[1180px] px-4 py-20 sm:px-8 sm:py-24">
      <div className="mb-10 grid gap-6 md:grid-cols-[1fr_0.7fr] md:items-end">
        <div>
          <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
            The live desk
          </p>
          <h2 className="mt-4 max-w-[14ch] text-[clamp(2rem,4vw,3.4rem)] leading-[1.02]">
            From signal to approval, one draft evolves.
          </h2>
        </div>
        <p className="max-w-[34ch] text-[15px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
          A visitor should feel the flow instead of reading seven separate showcases.
        </p>
      </div>

      <div className="grid gap-10 lg:grid-cols-[0.36fr_0.64fr] lg:items-start lg:gap-14">
        <div className="hidden lg:block">
          <div>
            {stages.map((stage) => (
              <StageSection key={stage.id} stage={stage} activeStage={desktopStage} setActiveStage={setDesktopStage} />
            ))}
          </div>
        </div>

        <div className="lg:self-stretch">
          <div className="hidden lg:block">
            <div className="sticky top-24">
              <LiveDraft stage={desktopStage as Stage} />
            </div>
          </div>

          <div className="lg:hidden">
            <StageNav active={mobileStage} setActive={setMobileStage} />
            <div className="mt-5">
              <LiveDraft stage={mobileStage as Stage} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SmallMetric({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2 rounded-full border border-[#8A2E5E]/15 bg-[#FFFDF7]/70 px-3 py-1.5 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#8A2E5E] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#FFC24B]">{children}</span>;
}

export default function LandingPage() {
  const [zone] = useFlareZone("flare");
  const [navSolid, setNavSolid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setNavSolid(window.scrollY > 40);
      if (window.scrollY > 24) setMenuOpen(false);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  return (
    <div className="sociq-landing relative min-h-screen overflow-x-clip bg-[#FFF6DE] text-[#2B0F20] antialiased dark:bg-[#0B0D12] dark:text-[#FFF6DE]">
      <FlareField zone={zone} />
      <div aria-hidden="true" className="noise-overlay" />
      <a className="sociq-skip-link" href="#main-content">Skip to content</a>

      <header className={`fixed left-1/2 top-4 z-40 flex w-[calc(100%-2rem)] max-w-[1180px] -translate-x-1/2 items-center justify-between rounded-[16px] px-4 py-3 transition-all duration-500 sm:top-5 sm:w-[calc(100%-4rem)] sm:px-5 ${navSolid ? "border border-[#8A2E5E]/16 bg-[#FFF6DE]/82 shadow-[0_16px_40px_-24px_rgba(43,15,32,0.7)] backdrop-blur-xl dark:border-white/12 dark:bg-[#140B12]/86" : "border border-[#8A2E5E]/10 bg-[#FFF6DE]/58 shadow-[0_12px_30px_-24px_rgba(43,15,32,0.35)] backdrop-blur-lg dark:border-white/10 dark:bg-[#140B12]/64"}`}>
        <Link href="#main-content" aria-label="SOCIQ home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]">
          <SociqLogo variant="full" size="sm" />
        </Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-7 md:flex">
          <a href="#desk" className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]">How it works</a>
          <a href="#draft" className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]">Your voice</a>
          <a href="#approve" className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]">Your control</a>
        </nav>
        <div className="flex items-center gap-2">
          <SwitchButton />
          <Link href="/auth/login" className="sociq-cta sociq-cta-dark hidden items-center gap-2 rounded-[12px] bg-[#2B0F20] px-4 py-2.5 font-body text-[13px] font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20] sm:inline-flex">
            Start your SOCIQ <ArrowRight className="sociq-cta-arrow h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button type="button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)} className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#8A2E5E]/15 bg-[#FFF6DE]/70 text-[#2B0F20] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/25 dark:border-white/12 dark:bg-[#140B12]/70 dark:text-[#FFF6DE] md:hidden">
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
        {menuOpen && (
          <nav className="absolute inset-x-0 top-[calc(100%+0.5rem)] rounded-[16px] border border-[#8A2E5E]/15 bg-[#FFF6DE]/92 p-2 shadow-[0_20px_50px_-25px_rgba(43,15,32,0.6)] backdrop-blur-xl dark:border-white/12 dark:bg-[#140B12]/94 md:hidden" aria-label="Mobile navigation">
            <a href="#desk" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">How it works</a>
            <a href="#draft" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">Your voice</a>
            <a href="#approve" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">Your control</a>
            <Link href="/auth/login" onClick={() => setMenuOpen(false)} className="sociq-cta mt-1 flex min-h-11 items-center justify-center rounded-[12px] bg-[#2B0F20] px-3 text-sm font-bold text-[#FFF6DE] dark:bg-[#FFC24B] dark:text-[#2B0F20]">Start your SOCIQ <ArrowRight className="sociq-cta-arrow ml-2 h-4 w-4" /></Link>
          </nav>
        )}
      </header>

      <main id="main-content" className="relative z-10 pt-28 sm:pt-32">
        <section className="mx-auto max-w-[1280px] px-4 pb-16 sm:px-8 sm:pb-24 lg:pt-20">
          <div className="grid items-start gap-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16">
            <div className="max-w-[34rem]">
              <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
                AUTONOMOUS SOCIAL PRESENCE
              </p>
              <h1 className="mt-6 text-[clamp(3rem,7vw,6.2rem)] leading-[0.95] tracking-[-0.03em]">
                Never wonder what to post next.
              </h1>
              <p className="mt-6 max-w-[32ch] text-[16px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
                SOCIQ finds the right idea, writes it like you, and adapts it for LinkedIn, X, and Instagram. You approve before anything is published.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/auth/login" className="sociq-cta sociq-cta-dark sociq-shimmer inline-flex min-h-12 items-center gap-2 rounded-[12px] bg-[#2B0F20] px-5 font-body text-sm font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]">
                  Start your SOCIQ <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
                </Link>
                <a href="#desk" className="inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-[#8A2E5E]/16 bg-[#FFFDF7]/55 px-4 font-body text-sm font-semibold transition-colors hover:border-[#F4664D]/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:border-white/12 dark:bg-white/[0.04]">
                  See it working <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                <SmallMetric><ShieldCheck className="h-3.5 w-3.5" /> Nothing posts without your approval</SmallMetric>
                <SmallMetric><Check className="h-3.5 w-3.5" /> Approval required</SmallMetric>
                <SmallMetric><Sparkles className="h-3.5 w-3.5" /> Writes in your voice</SmallMetric>
              </div>
            </div>

            <div className="lg:pt-4">
              <LiveDraft stage="signal" />
            </div>
          </div>
        </section>

        <ProductDesk />

        <section id="draft" className="mx-auto max-w-[1180px] px-4 pb-16 sm:px-8 sm:pb-24">
          <div className="grid gap-8 rounded-[24px] border border-[#8A2E5E]/12 bg-[#FFFDF7]/70 p-6 dark:border-white/10 dark:bg-white/[0.04] sm:p-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
                Your voice stays central
              </p>
              <h2 className="mt-4 max-w-[16ch] text-[clamp(2rem,4vw,3.25rem)] leading-[1.02]">
                The draft is built around what you have actually said.
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                ["Story Bank", "Real experiences, not invented ones."],
                ["Angle memory", "Your preferred framing stays visible."],
                ["Claim check", "Weak statements are marked before they ship."],
              ].map(([title, text]) => (
                <div key={title} className="rounded-[12px] border border-[#8A2E5E]/10 bg-[#F9EED4]/45 p-4 dark:border-white/10 dark:bg-white/[0.04]">
                  <p className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">{title}</p>
                  <p className="mt-3 text-[14px] leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="approve" className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-8 sm:pb-28">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
            <div>
              <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
                Nothing posts itself.
              </p>
              <h2 className="mt-4 max-w-[14ch] text-[clamp(2.4rem,5vw,4.5rem)] leading-[0.98]">
                SOCIQ prepares the work. You decide what leaves the desk.
              </h2>
              <p className="mt-5 max-w-[34ch] text-[15px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
                It never publishes silently. The approval state is a product boundary, not a footnote.
              </p>
              <Link href="/auth/login" className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-[12px] bg-[#2B0F20] px-5 font-body text-sm font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]">
                Start your SOCIQ <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="rounded-[24px] border border-[#8A2E5E]/12 bg-[#2B0F20] p-5 text-[#FFF6DE] shadow-[0_30px_80px_-55px_rgba(43,15,32,0.8)] dark:bg-[#140B12] dark:shadow-[0_30px_80px_-55px_rgba(0,0,0,0.8)] sm:p-8">
              <p className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFC24B]">APPROVAL / ASSISTED</p>
              <div className="mt-6 grid grid-cols-3 gap-2">
                {["DRAFT", "READY", "APPROVED"].map((step, index) => (
                  <div key={step} className="rounded-[10px] border border-[#FFF6DE]/10 bg-[#FFF6DE]/5 p-3">
                    <p className="text-[13px] font-semibold">{step}</p>
                    <div className={`mt-3 h-1 rounded-full ${index <= 1 ? "bg-[#FFC24B]" : "bg-[#FFF6DE]/15"}`} />
                  </div>
                ))}
              </div>
              <p className="mt-6 text-[15px] leading-[1.65] text-[#F4DDBB]">
                SOCIQ never reaches LinkedIn, X, or Instagram without your review.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-8 sm:pb-28">
          <div className="flex flex-col items-center text-center">
            <h2 className="max-w-[16ch] text-[clamp(2.4rem,5vw,4.5rem)] leading-[0.98]">
              Your next post is already taking shape.
            </h2>
            <p className="mt-5 max-w-[32ch] text-[15px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
              SOCIQ keeps finding, shaping, and preparing ideas. You decide what deserves to be published.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/auth/login" className="sociq-cta sociq-cta-dark sociq-shimmer inline-flex min-h-12 items-center gap-2 rounded-[12px] bg-[#2B0F20] px-5 font-body text-sm font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]">
                Start your SOCIQ <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#desk" className="inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-[#8A2E5E]/16 bg-[#FFFDF7]/55 px-4 font-body text-sm font-semibold transition-colors hover:border-[#F4664D]/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:border-white/12 dark:bg-white/[0.04]">
                See another example
              </a>
            </div>
            <p className="mt-4 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#966981] dark:text-[#8A91A4]">
              Nothing auto-publishes.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#8A2E5E]/12 bg-[#FFFDF7]/70 px-4 py-8 text-[13px] dark:border-white/10 dark:bg-[#0B0D12] sm:px-8">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <SociqLogo variant="full" size="sm" />
          <p className="text-[#6E3855] dark:text-[#F4DDBB]">Your social presence, with an editor always working.</p>
          <nav className="flex gap-4 text-[#6E3855] dark:text-[#F4DDBB]">
            <a href="#desk" className="hover:text-[#F4664D]">Desk</a>
            <a href="#approve" className="hover:text-[#F4664D]">Control</a>
            <Link href="/auth/login" className="hover:text-[#F4664D]">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
