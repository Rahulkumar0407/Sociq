
import React from "react";
import Link from "next/link";
import { ArrowRight } from "./GraphicalIcons";

export default function GraphicalPricing() {
  return (
    <section className="relative px-4 sm:px-8 py-16 sm:py-24 overflow-hidden">
      <div className="max-w-[860px] mx-auto">
        {/* Rounded Studio Membership Card filled with Ethereal Color Theme (Static, No Wave Effect) */}
        <div
          className="graphical-pricing-card rounded-[32px] p-8 sm:p-16 text-center border border-white/30 shadow-[0_32px_100px_rgba(235,97,1,0.28)] relative overflow-hidden group select-none"
          style={{
            background:
              "linear-gradient(180deg, #FFF1CF 0%, #F8B500 32%, #EB6101 64%, #824880 100%)",
          }}
        >
          {/* 1. Static Ethereal Sunset Bands — pre-rendered asset of the paused
              band renderer (replaces the 300KB client canvas engine; the
              original drew normalized bands, so stretch to card dimensions) */}
          <img
            src="/sunset-bands.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            width={1720}
            height={916}
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
          />

          {/* 2. Paper Grain Noise Texture */}
          <div
            className="absolute inset-0 pointer-events-none opacity-30 mix-blend-overlay"
            style={{
              backgroundImage: "url(/noise.png)",
              backgroundRepeat: "repeat",
              backgroundSize: "128px 128px",
            }}
          />

          {/* 3. Soft Top & Bottom Ambient Vignette for Depth */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at 50% 30%, rgba(255, 241, 207, 0.25) 0%, transparent 65%), linear-gradient(180deg, transparent 60%, rgba(130, 72, 128, 0.45) 100%)",
            }}
          />

          <div className="relative z-10">
            {/* Tag Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wider uppercase bg-white/45 text-[#180614] border border-black/10 mb-6 backdrop-blur-md shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#EB6101] animate-pulse" />
              <span>Get Started</span>
            </div>

            <h2
              className="text-3xl sm:text-5xl font-semibold tracking-tight mb-4 text-[#180614]"
              style={{
                fontFamily:
                  'var(--font-plus-jakarta), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              }}
            >
              Start using SOCIQ today.
            </h2>

            <p className="text-base sm:text-lg text-[#2B0E27]/90 max-w-[580px] mx-auto leading-relaxed mb-8 sm:mb-10 font-normal">
              Log in to pick your topics, match your writing style, and create ready-to-share LinkedIn drafts in minutes.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/login"
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full sm:w-auto px-8 py-4 rounded-full bg-[#180614] text-[#FFF1CF] font-semibold text-base sm:text-lg hover:bg-[#2B0E27] hover:text-white hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 shadow-[0_16px_40px_rgba(24,6,20,0.4)] cursor-pointer"
              >
                <span>Start Using SOCIQ</span>
                <ArrowRight className="w-4 h-4 text-[#F8B500]" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
