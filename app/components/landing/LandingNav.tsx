"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X, Sparkles } from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { SwitchButton } from "@/app/components/ui/ThemeToggle";

interface LandingNavProps {
  className?: string;
}

export default function LandingNav({ className = "" }: LandingNavProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 30);
      if (window.scrollY > 60) setMobileOpen(false);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = [
    { label: "Product", href: "#hero" },
    { label: "The Sieve", href: "#sieve" },
    { label: "Studio", href: "#studio" },
    { label: "Lifecycle", href: "#lifecycle" },
  ];

  return (
    <header
      className={`fixed top-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[1180px] -translate-x-1/2 transition-all duration-300 sm:top-5 ${className}`}
    >
      <div
        className={`flex items-center justify-between rounded-full px-5 py-2.5 sm:px-6 transition-all duration-300 ${
          scrolled
            ? "border border-white/12 bg-[#1A0A14]/90 shadow-[0_16px_40px_-20px_rgba(20,11,18,0.95)] backdrop-blur-xl"
            : "border border-white/8 bg-[#1A0A14]/65 shadow-[0_8px_30px_-15px_rgba(20,11,18,0.7)] backdrop-blur-lg"
        }`}
      >
        {/* Brand Logo */}
        <Link
          href="#hero"
          className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59]"
          aria-label="SOCIQ home"
        >
          <SociqLogo variant="full" size="sm" theme="dark" />
        </Link>

        {/* Desktop Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-8 md:flex"
        >
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="text-[13px] font-medium tracking-tight text-white/70 transition-colors duration-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59] rounded-md px-1"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <SwitchButton />

          <Link
            href="/auth/login"
            className="hidden text-[13px] font-medium text-white/75 transition-colors hover:text-white sm:inline-flex px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59] rounded-md"
          >
            Sign in
          </Link>

          <Link
            href="/auth/login"
            className="group relative inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#FFBD59] to-[#F4664D] px-4 py-2 text-xs font-bold text-[#140B12] shadow-sm transition-all duration-200 hover:shadow-[0_0_24px_rgba(255,189,89,0.35)] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59]"
          >
            <Sparkles className="h-3 w-3 text-[#140B12]" />
            <span>Start creating</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>

          {/* Mobile Hamburger Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59] md:hidden"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="mt-2 flex flex-col gap-1 rounded-2xl border border-white/12 bg-[#1A0A14]/95 p-3 shadow-2xl backdrop-blur-2xl md:hidden animate-in fade-in slide-in-from-top-2 duration-200"
        >
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              {link.label}
            </a>
          ))}
          <div className="my-1 border-t border-white/10" />
          <Link
            href="/auth/login"
            onClick={() => setMobileOpen(false)}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white"
          >
            Sign in
          </Link>
          <Link
            href="/auth/login"
            onClick={() => setMobileOpen(false)}
            className="mt-1 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FFBD59] to-[#F4664D] px-4 py-3 text-sm font-bold text-[#140B12]"
          >
            <span>Start creating with SOCIQ</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </nav>
      )}
    </header>
  );
}
