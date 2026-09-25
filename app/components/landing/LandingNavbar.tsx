"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Menu, X } from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { SwitchButton } from "@/app/components/ui/ThemeToggle";
import { landingNav } from "@/content/landing";
import ScrollProgress from "./primitives/ScrollProgress";

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function LandingNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("product");
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const prefersReduced = useReducedMotion();
  const reduce = mounted && !!prefersReduced;

  useEffect(() => {
    const sectionIds = ["product", "how-it-works", "distribution", "memory"];
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 24);
      const marker = window.innerHeight * 0.34;
      let current = sectionIds[0];
      for (const id of sectionIds) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= marker) current = id;
      }
      setActiveSection(current);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const isLinkActive = (href: string) => {
    if (href === "#product") return activeSection === "product";
    return activeSection !== "product";
  };

  return (
    <header className="fixed inset-x-0 top-3 z-50 px-3 sm:top-5 sm:px-6">
      <ScrollProgress />
      <div className="flex justify-center">
        <motion.nav
          aria-label="Main Navigation"
          layout
          transition={{ duration: reduce ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }}
          className={`pointer-events-auto flex w-full max-w-[1040px] items-center justify-between gap-4 rounded-xl border px-3 py-2.5 backdrop-blur-md sm:gap-7 sm:px-5 ${isScrolled ? "border-[#8A2E5E]/16 bg-[#FFFDF7]/90 shadow-[0_10px_26px_-16px_rgba(138,46,94,0.16)] dark:border-white/12 dark:bg-[#0B0D12]/90" : "border-[#8A2E5E]/10 bg-[#FFFDF7]/78 shadow-[0_4px_14px_-10px_rgba(138,46,94,0.08)] dark:border-white/8 dark:bg-[#0B0D12]/78"}`}
        >
          <Link href="/" aria-label="SOCIQ Home" className="flex shrink-0 items-center rounded-lg pr-1 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]">
            <SociqLogo variant="full" size="sm" />
          </Link>

          <div className="hidden items-center gap-6 md:flex">
            {landingNav.links.map((link) => {
              const active = isLinkActive(link.href);
              return (
                <a key={link.href} href={link.href} className={`relative rounded px-1 py-2 font-body text-[13px] font-medium uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] ${active ? "text-[var(--land-ink)] dark:text-[#FFF6DE]" : "text-[var(--land-soft)] hover:text-[var(--land-ink)] dark:hover:text-[#FFF6DE]"}`}>
                  {link.label}
                  {active && <motion.span layoutId="landing-nav-active" className="absolute inset-x-1 -bottom-0.5 h-px bg-[#8A2E5E] dark:bg-[#FFC24B]" transition={{ duration: reduce ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }} />}
                </a>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <SwitchButton />
            <Link href={landingNav.loginHref} className="hidden rounded px-1 py-1 font-body text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--land-soft)] transition-colors hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] sm:inline-flex dark:hover:text-[#FFF6DE]">
              {landingNav.signIn}
            </Link>
            <Link href={landingNav.loginHref} className="hidden min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--land-ink)] px-4 py-2 font-body text-[13px] font-semibold text-[var(--land-onaccent)] shadow-md shadow-[#8A2E5E]/15 transition-all duration-200 hover:scale-[1.02] hover:bg-[#8A2E5E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] active:scale-[0.98] sm:inline-flex dark:bg-white dark:text-[var(--land-deep)] dark:hover:bg-[var(--land-accent)]">
              <span>{landingNav.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button type="button" onClick={() => setMobileMenuOpen((open) => !open)} className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--land-soft)] transition-colors hover:bg-black/[0.04] hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] dark:hover:bg-white/10 md:hidden" aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileMenuOpen} aria-controls="landing-mobile-menu">
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </motion.nav>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            id="landing-mobile-menu"
            role="dialog"
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: reduce ? 0 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -8 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto mt-2 flex w-[min(100%,420px)] flex-col gap-5 rounded-2xl border border-[#8A2E5E]/18 bg-[#FFFDF7]/95 p-5 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-[#0B0D12]/95 md:hidden"
          >
            <div className="flex items-center justify-between border-b border-[#8A2E5E]/10 pb-3 dark:border-white/10">
              <SociqLogo variant="full" size="sm" />
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--land-soft)]">Menu</span>
            </div>
            <div className="flex flex-col gap-1">
              {landingNav.links.map((link) => (
                <a key={link.href} href={link.href} onClick={() => setMobileMenuOpen(false)} className={`rounded-lg px-2 py-2.5 font-body text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] ${isLinkActive(link.href) ? "text-[var(--land-ink)] dark:text-[#FFF6DE]" : "text-[var(--land-soft)]"}`}>
                  {link.label}
                </a>
              ))}
            </div>
            <div className="flex flex-col gap-2 border-t border-[#8A2E5E]/10 pt-4 dark:border-white/10">
              <Link href={landingNav.loginHref} onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-2 py-2 text-center font-body text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--land-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]">
                {landingNav.signIn}
              </Link>
              <Link href={landingNav.loginHref} onClick={() => setMobileMenuOpen(false)} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--land-ink)] px-4 py-3 font-body text-[13px] font-semibold text-[var(--land-onaccent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] dark:bg-white dark:text-[var(--land-deep)]">
                <span>{landingNav.cta}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

