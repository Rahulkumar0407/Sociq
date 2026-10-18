"use client";

import React from "react";
import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";

export default function GraphicalNav() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none px-4 sm:px-8 py-4 sm:py-5">
      <div className="max-w-[1280px] mx-auto flex items-center justify-between">
        {/* Left: Brand Logo */}
        <Link
          href="#top"
          className="pointer-events-auto inline-flex items-center gap-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-full px-2 py-1 transition-transform hover:scale-[1.02]"
          aria-label="SOCIQ Home"
        >
          <SociqLogo variant="mark" size="sm" />
          <span className="font-extrabold text-sm tracking-[-0.03em] text-[#171717] uppercase">
            SOCIQ
          </span>
        </Link>

        {/* Right: Pill Link */}
        <nav
          className="pointer-events-auto flex items-center gap-2"
          aria-label="Main navigation"
        >
          <Link
            href="/login"
            className="inline-flex items-center justify-center text-[13px] font-semibold text-[#171717] px-4 py-1.5 rounded-full border border-black/12 hover:border-black/30 bg-white/90 hover:bg-white shadow-xs backdrop-blur-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
          >
            Login
          </Link>
        </nav>
      </div>
    </header>
  );
}
