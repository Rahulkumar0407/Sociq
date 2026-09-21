"use client";

import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";

export default function LandingFooter() {
  return (
    <footer
      id="footer"
      className="relative bg-[#07090D] text-white py-16 sm:py-20 border-t border-slate-800/80 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 lg:px-12 w-full flex flex-col gap-12">
        {/* Top Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 items-start justify-between">
          {/* Left 6 Columns */}
          <div className="md:col-span-6 flex flex-col gap-4">
            <Link
              href="/"
              className="inline-block hover:opacity-85 transition-opacity"
              aria-label="SOCIQ Home"
            >
              <SociqLogo variant="full" size="md" theme="dark" />
            </Link>
            <p className="text-xs sm:text-sm text-slate-400 max-w-sm leading-relaxed font-body">
              Autonomous AI social-media persona engine. Discovers topics, writes in your voice, and publishes across your channels.
            </p>
            <span className="text-xs font-body text-slate-500 pt-1">
              &copy; 2026 SOCIQ AI. All rights reserved.
            </span>
          </div>

          {/* Right 6 Columns */}
          <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-8 text-xs font-body">
            {/* Product Links */}
            <div className="flex flex-col gap-2.5">
              <span className="text-white font-bold mb-1 uppercase tracking-wider text-[11px]">Product</span>
              <a href="#overview" className="text-slate-400 hover:text-white transition-colors">
                Overview
              </a>
              <a href="#how-it-works" className="text-slate-400 hover:text-white transition-colors">
                How It Works
              </a>
              <a href="#persona" className="text-slate-400 hover:text-white transition-colors">
                Persona
              </a>
              <a href="#transformation" className="text-slate-400 hover:text-white transition-colors">
                Creation
              </a>
              <a href="#platforms" className="text-slate-400 hover:text-white transition-colors">
                Platforms
              </a>
            </div>

            {/* Platforms */}
            <div className="flex flex-col gap-2.5">
              <span className="text-white font-bold mb-1 uppercase tracking-wider text-[11px]">Platforms</span>
              <span className="text-slate-400">LinkedIn</span>
              <span className="text-slate-400">X (Twitter)</span>
              <span className="text-slate-400">Instagram</span>
              <Link href="/auth/login" className="text-[#FFC24B] hover:underline font-bold transition-colors pt-2">
                Open SOCIQ &rarr;
              </Link>
            </div>

            {/* Trust */}
            <div className="flex flex-col gap-2.5">
              <span className="text-white font-bold mb-1 uppercase tracking-wider text-[11px]">Trust</span>
              <span className="text-slate-400">Persona Guardrails</span>
              <span className="text-slate-400">Human Sign-Off</span>
              <span className="text-slate-400">Private Data</span>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 font-body text-xs text-slate-500">
          <span>&copy; 2026 SOCIQ</span>
          <span>Your AI social persona.</span>
        </div>
      </div>
    </footer>
  );
}
