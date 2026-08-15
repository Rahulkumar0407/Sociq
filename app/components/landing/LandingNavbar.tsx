"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";

export default function LandingNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 25);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className="fixed top-4 sm:top-6 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none transition-all duration-300">
      <nav
        className={`pointer-events-auto rounded-full px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3 sm:gap-7 transition-all duration-300 ${
          isScrolled
            ? "bg-white/85 dark:bg-[#111318]/85 backdrop-blur-2xl border border-slate-200/90 dark:border-white/12 text-slate-900 dark:text-white shadow-xl shadow-slate-900/5 dark:shadow-black/40"
            : "bg-white/70 dark:bg-[#111318]/70 backdrop-blur-xl border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white shadow-lg shadow-slate-900/5 dark:shadow-black/20"
        }`}
      >
        {/* Brand Logo */}
        <Link
          href="/"
          className="hover:opacity-85 transition-opacity flex items-center pr-1 sm:pr-2"
        >
          <SociqLogo variant="full" size="sm" />
        </Link>

        {/* Desktop Navigation Links */}
        <div className="hidden lg:flex items-center gap-6 text-[12px] font-semibold tracking-wide text-slate-600 dark:text-slate-300">
          <a href="#product" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            Product
          </a>
          <a href="#problem" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            Why SOCIQ
          </a>
          <a href="#how-it-works" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            How it works
          </a>
          <a href="#studio" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            Studio
          </a>
          <a href="#autopilot" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            Autopilot
          </a>
          <a href="#why-sociq" className="hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
            Capabilities
          </a>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 sm:gap-3 pl-1">
          <ThemeToggle />

          <Link
            href="/auth/login"
            className="px-4 sm:px-5 py-2 bg-[#111318] dark:bg-white text-white dark:text-[#111318] hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] dark:hover:text-white text-xs font-semibold rounded-full transition-all duration-200 flex items-center gap-1.5 shadow-sm hover:shadow-md hover:scale-[1.02] active:scale-[0.98]"
          >
            <span>Open SOCIQ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-full text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer / Sheet */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto fixed inset-x-4 top-20 lg:hidden rounded-3xl bg-white/95 dark:bg-[#111318]/95 backdrop-blur-2xl border border-slate-200/90 dark:border-white/15 p-6 shadow-2xl flex flex-col gap-4 text-sm font-medium text-slate-800 dark:text-slate-200 animate-in fade-in slide-in-from-top-3 duration-200 z-50">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/10">
            <SociqLogo variant="full" size="sm" />
            <ThemeToggle />
          </div>

          <div className="flex flex-col gap-3 py-1 font-semibold text-sm">
            <a href="#product" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              Product
            </a>
            <a href="#problem" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              Why SOCIQ
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              How it works
            </a>
            <a href="#studio" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              Studio
            </a>
            <a href="#autopilot" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              Autopilot
            </a>
            <a href="#why-sociq" onClick={() => setMobileMenuOpen(false)} className="py-1 hover:text-[#5B5BF7] dark:hover:text-[#6B6BFF] transition-colors">
              Capabilities
            </a>
          </div>

          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10">
            <Link
              href="/auth/login"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full py-3 bg-[#111318] dark:bg-white text-white dark:text-[#111318] font-bold rounded-2xl text-center text-xs flex items-center justify-center gap-2 shadow-md"
            >
              <span>Open SOCIQ</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
