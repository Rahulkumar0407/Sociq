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
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = landingNav.links;

  return (
    <header className="fixed top-3 sm:top-5 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none transition-all duration-300">
      <nav
        aria-label="Main Navigation"
        className={`relative overflow-hidden pointer-events-auto rounded-full px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-4 sm:gap-8 transition-all duration-300 ${
          isScrolled
            ? "bg-[#FFFDF7]/82 dark:bg-[#0B0D12]/80 backdrop-blur-xl border border-[#8A2E5E]/12 dark:border-white/10 text-[var(--land-ink)] dark:text-[var(--land-ink)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.75),0_14px_34px_-8px_rgba(138,46,94,0.08)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_14px_34px_-8px_rgba(0,0,0,0.55)]"
            : "bg-[#FFFDF7]/65 dark:bg-[#0B0D12]/60 backdrop-blur-xl border border-[#8A2E5E]/10 dark:border-white/8 text-[var(--land-ink)] dark:text-[var(--land-ink)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.7),0_8px_24px_-6px_rgba(138,46,94,0.05)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),0_8px_24px_-6px_rgba(0,0,0,0.4)]"
        }`}
      >
        {/* Subtle Faint Specular Top-Edge Hairline */}
        <div
          className="pointer-events-none absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/85 dark:via-white/20 to-transparent"
          aria-hidden="true"
        />

        {/* Brand Logo */}
        <Link
          href="/"
          className="hover:opacity-85 transition-opacity flex items-center pr-1 sm:pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50 rounded-lg"
          aria-label="SOCIQ Home"
        >
          <SociqLogo variant="full" size="sm" />
        </Link>

        {/* Desktop Navigation Links */}
        <div className="hidden lg:flex items-center gap-7 text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-[var(--land-ink)] dark:hover:text-[var(--land-accent)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50 rounded-sm"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 sm:gap-3 pl-1">
          <ThemeToggle />

          <Link
            href={landingNav.loginHref}
            className="hidden sm:inline-flex text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] hover:text-[var(--land-ink)] dark:hover:text-[var(--land-ink)] px-2 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50 rounded-sm"
          >
            {landingNav.signIn}
          </Link>

          <Link
            href={landingNav.loginHref}
            className="relative overflow-hidden px-4 sm:px-5 py-2.5 bg-[var(--land-accent)] dark:bg-white text-[var(--land-onaccent)] dark:text-[var(--land-deep)] hover:bg-[var(--land-ink)] dark:hover:bg-[var(--land-accent)] text-xs font-body font-bold rounded-full transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shadow-md shadow-[#8A2E5E]/25 hover:scale-[1.02] active:scale-[0.98] border border-[#8A2E5E] dark:border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)] dark:focus-visible:ring-[var(--land-accent)]"
          >
            <span>{landingNav.cta}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-full text-[var(--land-soft)] dark:text-[var(--land-soft)] hover:text-[var(--land-ink)] dark:hover:text-[var(--land-ink)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto fixed inset-x-4 top-20 lg:hidden rounded-3xl bg-[#FFFDF7]/98 dark:bg-[#0B0D12]/95 backdrop-blur-2xl border border-[#8A2E5E]/20 dark:border-white/12 p-6 shadow-2xl flex flex-col gap-5 text-sm font-normal text-[var(--land-ink)] dark:text-[var(--land-soft)] animate-in fade-in slide-in-from-top-3 duration-200 z-50">
          <div className="flex items-center justify-between pb-3 border-b border-[#8A2E5E]/10 dark:border-white/10">
            <SociqLogo variant="full" size="sm" />
            <ThemeToggle />
          </div>

          <div className="flex flex-col gap-3 py-1 font-body text-sm font-normal">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[var(--land-ink)] dark:hover:text-[var(--land-accent)] transition-colors"
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="pt-3 border-t border-[#8A2E5E]/10 dark:border-white/10 flex flex-col gap-2">
            <Link
              href={landingNav.loginHref}
              onClick={() => setMobileMenuOpen(false)}
              className="w-full py-3.5 bg-[var(--land-accent)] dark:bg-white text-[var(--land-onaccent)] dark:text-[var(--land-deep)] font-body font-bold rounded-2xl text-center text-xs flex items-center justify-center gap-2 shadow-md"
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
