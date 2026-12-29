"use client";

import { useState } from "react";
import SociqLogo from "@/app/components/ui/SociqLogo";

/* --------------------------------------------------------------------------
   HeroLogoPill — tiny island for the large pill logo toggle.
   -------------------------------------------------------------------------- */
export function HeroLogoPill() {
  const [logoFilled, setLogoFilled] = useState(false);

  return (
    <div className="mb-10 sm:mb-14">
      <button
        type="button"
        onClick={() => setLogoFilled((prev) => !prev)}
        aria-label={logoFilled ? "Use outlined SOCIQ logo" : "Switch to filled SOCIQ logo"}
        aria-pressed={logoFilled}
        title={logoFilled ? "Switch to outlined logo" : "Switch to filled logo"}
        className="group relative inline-flex items-center justify-center rounded-full px-8 sm:px-12 py-3.5 sm:py-4 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/30"
        style={{
          border: logoFilled ? "8px solid #2B0F20" : "8px solid #171717",
          backgroundColor: logoFilled ? "#2B0F20" : "transparent",
          boxShadow: logoFilled ? "0 16px 40px -8px rgba(43, 15, 32, 0.25)" : "none",
        }}
      >
        <div className="flex items-center gap-3">
          <SociqLogo variant="mark" size="md" theme={logoFilled ? "dark" : "auto"} />
          <span
            className={`text-2xl sm:text-3xl font-black tracking-[-0.04em] uppercase transition-colors duration-200 ${
              logoFilled ? "text-[#FFF6DE]" : "text-[#171717]"
            }`}
          >
            SOCIQ
          </span>
        </div>
      </button>
    </div>
  );
}

/* --------------------------------------------------------------------------
   HeroTokenPill — tiny island for each cycling pictogram pill in the H1.
   Only the clicked pill updates; the H1 copy itself stays server-rendered.
   -------------------------------------------------------------------------- */
type TokenKind = "ideas" | "voice" | "platform";

interface TokenOption {
  id: string;
  label: string;
  icon: React.ReactNode;
}

const IDEAS_OPTIONS: TokenOption[] = [
  {
    id: "ideas",
    label: "ideas",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        {/* Layered miniature cards pictogram */}
        <div className="absolute inset-0 rounded-lg bg-linear-to-tr from-[#FFC24B]/20 to-[#F4664D]/20 border border-[#F4664D]/30 transform -rotate-6 transition-transform group-hover:-rotate-12 duration-300" />
        <div className="relative w-6 h-6 rounded-md bg-white shadow-xs border border-[#171717]/10 flex flex-col justify-between p-1">
          <div className="w-2.5 h-1 rounded-full bg-[#F4664D]" />
          <div className="space-y-0.5">
            <div className="w-full h-0.5 rounded-full bg-[#171717]/20" />
            <div className="w-3/4 h-0.5 rounded-full bg-[#171717]/15" />
          </div>
        </div>
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FFC24B] ring-2 ring-white " />
      </div>
    ),
  },
  {
    id: "topics",
    label: "topics",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <svg className="w-7 h-7 text-[#F4664D]" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="13" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" className=" opacity-40" />
          <circle cx="16" cy="16" r="8" stroke="#FFC24B" strokeWidth="1.8" />
          <circle cx="16" cy="16" r="3" fill="#F4664D" />
          <line x1="16" y1="16" x2="24" y2="10" stroke="#F4664D" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    ),
  },
  {
    id: "stories",
    label: "stories",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-7 h-6 rounded-lg bg-[#2B0F20] text-white flex items-center justify-center shadow-xs">
          <svg className="w-3.5 h-3.5 text-[#FFC24B]" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2l2.4 7.4H22l-6 4.4 2.3 7.2L12 16.5l-6.3 4.5 2.3-7.2-6-4.4h7.6z" />
          </svg>
        </div>
      </div>
    ),
  },
  {
    id: "lessons",
    label: "lessons",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#FFF6DE] border border-[#FFC24B]/40 flex items-center justify-center">
          <svg className="w-4 h-4 text-[#77224D]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
            <polyline points="17 6 23 6 23 12" />
          </svg>
        </div>
      </div>
    ),
  },
];

const VOICE_OPTIONS: TokenOption[] = [
  {
    id: "voice",
    label: "voice",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        {/* Dynamic Voice Bars & mini-swatches pictogram */}
        <div className="flex items-center gap-0.5 px-1 py-1 rounded-md bg-[#FAF9F5] border border-black/5">
          <span className="w-1 h-3 rounded-full bg-[#FFC24B] " />
          <span className="w-1 h-5 rounded-full bg-[#F4664D] " />
          <span className="w-1 h-2.5 rounded-full bg-[#8A2E5E] " />
          <span className="w-1 h-4 rounded-full bg-[#2B0F20] " />
        </div>
      </div>
    ),
  },
  {
    id: "style",
    label: "style",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        {/* Graphical UI Fan Swatches Pictogram */}
        <div className="relative w-6 h-6">
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-2.5 h-5 rounded-sm bg-[#FFC24B] origin-bottom -rotate-25 shadow-xs" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-2.5 h-5 rounded-sm bg-[#F4664D] origin-bottom rotate-0 shadow-xs" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-2.5 h-5 rounded-sm bg-[#8A2E5E] origin-bottom rotate-25 shadow-xs" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white ring-1 ring-black/10" />
        </div>
      </div>
    ),
  },
  {
    id: "tone",
    label: "tone",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-full border-2 border-[#F4664D] flex items-center justify-center">
          <div className="w-2.5 h-0.5 bg-[#171717] rounded-full origin-left -rotate-45" />
        </div>
      </div>
    ),
  },
  {
    id: "words",
    label: "words",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#2B0F20] text-[#FFC24B] flex items-center justify-center font-mono font-bold text-xs shadow-xs">
          #1
        </div>
      </div>
    ),
  },
];

const PLATFORM_OPTIONS: TokenOption[] = [
  {
    id: "linkedin",
    label: "LinkedIn",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#0A66C2] text-white flex items-center justify-center shadow-xs">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.36a1.65 1.65 0 1 0 0 3.3 1.65 1.65 0 0 0 0-3.3Z" />
          </svg>
        </div>
      </div>
    ),
  },
  {
    id: "network",
    label: "your network",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-full bg-linear-to-tr from-[#FFC24B] to-[#F4664D] p-0.5 shadow-xs">
          <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-linear-to-tr from-[#FFC24B] to-[#F4664D]" />
          </div>
        </div>
      </div>
    ),
  },
  {
    id: "audience",
    label: "your readers",
    icon: (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#2B0F20] text-[#FFC24B] flex items-center justify-center shadow-xs">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </div>
      </div>
    ),
  },
];

const OPTIONS_BY_KIND: Record<TokenKind, TokenOption[]> = {
  ideas: IDEAS_OPTIONS,
  voice: VOICE_OPTIONS,
  platform: PLATFORM_OPTIONS,
};

export function HeroTokenPill({ kind }: { kind: TokenKind }) {
  const options = OPTIONS_BY_KIND[kind];
  const [idx, setIdx] = useState(0);
  const [hasInteracted, setHasInteracted] = useState(false);
  const token = options[idx];
  const anim = hasInteracted ? " hero-token-in" : "";

  return (
    <button
      type="button"
      onClick={() => {
        setHasInteracted(true);
        setIdx((prev) => (prev + 1) % options.length);
      }}
      aria-label={`${token.label}. Click to cycle.`}
      className="inline-flex items-center gap-2 align-middle min-h-[44px] mx-1 sm:mx-1.5 my-1 px-3 py-1.5 rounded-full border border-black/12 bg-white hover:bg-[#FAF9F5] hover:border-black/25 active:scale-95 transition-all duration-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] cursor-pointer group select-none"
    >
      <div key={`icon-${token.id}`} className={`shrink-0${anim}`}>
        {token.icon}
      </div>
      <span
        key={`label-${token.id}`}
        className={`font-medium text-[#171717] text-lg sm:text-2xl tracking-tight${anim}`}
      >
        {token.label}
      </span>
    </button>
  );
}
