"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import { landingNav } from "@/content/landing";

export default function LandingNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 24);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className="fixed top-4 sm:top-6 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none transition-all duration-300">
      <nav
        aria-label="Main Navigation"
        className={`pointer-events-auto rounded-full px-5 sm:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-6 sm:gap-10 transition-all duration-300 ${
          isScrolled
            ? "bg-[#FFFDF7]/85 dark:bg-[#0B0D12]/85 backdrop-blur-xl border border-[#8A2E5E]/14 dark:border-white/10 shadow-[0_12px_30px_-10px_rgba(138,46,94,0.08)]"
            : "bg-[#FFFDF7]/60 dark:bg-[#0B0D12]/60 backdrop-blur-lg border border-[#8A2E5E]/10 dark:border-white/8 shadow-[0_4px_16px_-4px_rgba(138,46,94,0.04)]"
        }`}
      >
        {/* Brand Logo */}
        <Link
          href="/"
          className="hover:opacity-85 transition-opacity flex items-center pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-lg"
          aria-label="SOCIQ Home"
        >
          <SociqLogo variant="full" size="sm" />
        </Link>

        {/* Desktop Navigation Links */}
        <div className="hidden lg:flex items-center gap-8 text-xs font-body font-semibold uppercase tracking-wider text-[var(--land-soft)]">
          {landingNav.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-[var(--land-ink)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-sm"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          <ThemeToggle />

          <Link
            href={landingNav.loginHref}
            className="hidden sm:inline-flex text-xs font-body font-semibold uppercase tracking-wider text-[var(--land-soft)] hover:text-[var(--land-ink)] px-2 py-1 transition-colors"
          >
            {landingNav.signIn}
          </Link>

          <Link
            href={landingNav.loginHref}
            className="px-5 py-2.5 bg-[var(--land-ink)] dark:bg-white text-[var(--land-onaccent)] dark:text-[var(--land-deep)] hover:bg-[#8A2E5E] dark:hover:bg-[var(--land-accent)] text-xs font-body font-bold rounded-full transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shadow-md shadow-[#8A2E5E]/15 hover:scale-[1.02] active:scale-[0.98]"
          >
            <span>{landingNav.cta}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-full text-[var(--land-soft)] hover:text-[var(--land-ink)] transition-colors"
            aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto fixed inset-x-4 top-20 lg:hidden rounded-3xl bg-[#FFFDF7]/95 dark:bg-[#0B0D12]/95 backdrop-blur-2xl border border-[#8A2E5E]/20 dark:border-white/12 p-6 shadow-2xl flex flex-col gap-5 text-sm font-normal text-[var(--land-ink)] z-50">
          <div className="flex items-center justify-between pb-3 border-b border-[#8A2E5E]/10 dark:border-white/10">
            <SociqLogo variant="full" size="sm" />
            <ThemeToggle />
          </div>

          <div className="flex flex-col gap-3 font-body text-sm font-medium">
            {landingNav.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[#8A2E5E] transition-colors"
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="pt-3 border-t border-[#8A2E5E]/10 dark:border-white/10 flex flex-col gap-2">
            <Link
              href={landingNav.loginHref}
              onClick={() => setMobileMenuOpen(false)}
              className="w-full py-3.5 bg-[var(--land-ink)] dark:bg-white text-[var(--land-onaccent)] dark:text-[var(--land-deep)] font-body font-bold rounded-2xl text-center text-xs flex items-center justify-center gap-2 shadow-md"
            >
              <span>Create your persona</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
