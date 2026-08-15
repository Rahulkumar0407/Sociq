"use client";

import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";

export default function LandingFooter() {
  return (
    <footer
      id="footer"
      className="relative bg-[#090B10] text-white py-18 sm:py-24 border-t border-slate-800 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 lg:px-12 w-full flex flex-col gap-14">
        {/* Top 4-Column Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 items-start justify-between">
          {/* Left 6 Columns: Brand Identity */}
          <div className="md:col-span-6 flex flex-col gap-4">
            <Link
              href="/"
              className="block hover:opacity-85 transition-opacity"
            >
              <SociqLogo variant="full" size="md" theme="dark" />
            </Link>
            <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
              AI-powered social automation for people who want to create less manually and stay consistently relevant.
            </p>
            <span className="text-xs font-mono text-slate-500 uppercase tracking-wider pt-2">
              &copy; 2026 SOCIQ AI. All rights reserved.
            </span>
          </div>

          {/* Right 6 Columns: Navigation Columns */}
          <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-8 text-xs font-mono uppercase tracking-wider">
            {/* Product Column */}
            <div className="flex flex-col gap-3">
              <span className="text-white font-bold mb-1">Product</span>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                Overview
              </a>
              <a href="#problem" className="text-slate-400 hover:text-white transition-colors">
                Why SOCIQ
              </a>
              <a href="#how-it-works" className="text-slate-400 hover:text-white transition-colors">
                How It Works
              </a>
              <a href="#studio" className="text-slate-400 hover:text-white transition-colors">
                Studio
              </a>
              <a href="#autopilot" className="text-slate-400 hover:text-white transition-colors">
                Autopilot
              </a>
            </div>

            {/* Company Column */}
            <div className="flex flex-col gap-3">
              <span className="text-white font-bold mb-1">Company</span>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                About
              </a>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                Journal
              </a>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                Contact
              </a>
              <Link href="/auth/login" className="text-[#818cf8] hover:underline font-bold transition-colors">
                Command Center &rarr;
              </Link>
            </div>

            {/* Legal Column */}
            <div className="flex flex-col gap-3">
              <span className="text-white font-bold mb-1">Legal</span>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                Privacy
              </a>
              <a href="#product" className="text-slate-400 hover:text-white transition-colors">
                Terms
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Rights & Tech Stack Bar */}
        <div className="pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-[11px] text-slate-500 uppercase tracking-wider">
          <span>&copy; 2026 SOCIQ</span>
          <div className="flex items-center gap-3 text-slate-500">
            <span>CREATE ONCE. STAY RELEVANT. EVERYWHERE.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
