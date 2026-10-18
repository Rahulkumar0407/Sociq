"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import SociqLogo from "@/app/components/ui/SociqLogo";

interface TokenOption {
  id: string;
  label: string;
  badgeText?: string;
  renderIcon: () => React.ReactNode;
}

const TOKEN_1_OPTIONS: TokenOption[] = [
  {
    id: "ideas",
    label: "ideas",
    badgeText: "Fresh topics",
    renderIcon: () => (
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
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FFC24B] ring-2 ring-white animate-pulse" />
      </div>
    ),
  },
  {
    id: "topics",
    label: "topics",
    badgeText: "Trending",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <svg className="w-7 h-7 text-[#F4664D]" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="13" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" className="animate-spin-slow opacity-40" />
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
    badgeText: "Real work",
    renderIcon: () => (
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
    badgeText: "What you learned",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#FFF6DE] border border-[#FFC24B]/40 flex items-center justify-center">
          <svg className="w-4 h-4 text-[#8A2E5E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
            <polyline points="17 6 23 6 23 12" />
          </svg>
        </div>
      </div>
    ),
  },
];

const TOKEN_2_OPTIONS: TokenOption[] = [
  {
    id: "voice",
    label: "voice",
    badgeText: "Natural",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        {/* Dynamic Voice Bars & mini-swatches pictogram */}
        <div className="flex items-center gap-0.5 px-1 py-1 rounded-md bg-[#FAF9F5] border border-black/5">
          <span className="w-1 h-3 rounded-full bg-[#FFC24B] animate-[pulse_1.2s_ease-in-out_infinite]" />
          <span className="w-1 h-5 rounded-full bg-[#F4664D] animate-[pulse_1s_ease-in-out_infinite_200ms]" />
          <span className="w-1 h-2.5 rounded-full bg-[#8A2E5E] animate-[pulse_1.4s_ease-in-out_infinite_400ms]" />
          <span className="w-1 h-4 rounded-full bg-[#2B0F20] animate-[pulse_1.1s_ease-in-out_infinite_100ms]" />
        </div>
      </div>
    ),
  },
  {
    id: "style",
    label: "style",
    badgeText: "Your own",
    renderIcon: () => (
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
    badgeText: "Conversational",
    renderIcon: () => (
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
    badgeText: "No robot talk",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-[#2B0F20] text-[#FFC24B] flex items-center justify-center font-mono font-bold text-xs shadow-xs">
          #1
        </div>
      </div>
    ),
  },
];

const TOKEN_3_OPTIONS: TokenOption[] = [
  {
    id: "linkedin",
    label: "LinkedIn",
    badgeText: "Professional posts",
    renderIcon: () => (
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
    id: "x",
    label: "X",
    badgeText: "Short posts",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-black text-white flex items-center justify-center shadow-xs border border-white/10">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </div>
      </div>
    ),
  },
  {
    id: "instagram",
    label: "Instagram",
    badgeText: "Visual slides",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-md bg-linear-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4] text-white flex items-center justify-center shadow-xs">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689-.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
          </svg>
        </div>
      </div>
    ),
  },
  {
    id: "all",
    label: "every platform",
    badgeText: "All in one",
    renderIcon: () => (
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="w-6 h-6 rounded-full bg-linear-to-tr from-[#FFC24B] to-[#F4664D] p-0.5 shadow-xs">
          <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-linear-to-tr from-[#FFC24B] to-[#F4664D]" />
          </div>
        </div>
      </div>
    ),
  },
];

export default function GraphicalHero() {
  const [logoFilled, setLogoFilled] = useState(false);
  const [token1Idx, setToken1Idx] = useState(0);
  const [token2Idx, setToken2Idx] = useState(0);
  const [token3Idx, setToken3Idx] = useState(0);

  const token1 = TOKEN_1_OPTIONS[token1Idx];
  const token2 = TOKEN_2_OPTIONS[token2Idx];
  const token3 = TOKEN_3_OPTIONS[token3Idx];

  const cycleToken1 = () => setToken1Idx((prev) => (prev + 1) % TOKEN_1_OPTIONS.length);
  const cycleToken2 = () => setToken2Idx((prev) => (prev + 1) % TOKEN_2_OPTIONS.length);
  const cycleToken3 = () => setToken3Idx((prev) => (prev + 1) % TOKEN_3_OPTIONS.length);

  return (
    <section className="relative pt-24 sm:pt-32 pb-14 sm:pb-20 px-4 sm:px-8 text-center overflow-hidden">
      <div className="max-w-[880px] mx-auto flex flex-col items-center">
        {/* 1. Large Pill Logo Button — exact Graphical UI reference layout */}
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
              <SociqLogo
                variant="mark"
                size="md"
                theme={logoFilled ? "dark" : "auto"}
              />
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

        {/* 2. Interactive Sentence H1 with High-Fidelity Pictogram Tokens */}
        <h1 className="graphical-heading text-center text-[#171717] font-medium max-w-[840px] leading-[1.35] sm:leading-[1.4] tracking-[-0.025em]">
          <span>A tool to find interesting </span>
          
          {/* Token 1: Ideas/Topics */}
          <button
            type="button"
            onClick={cycleToken1}
            aria-label={`${token1.label}. Click to cycle.`}
            className="inline-flex items-center gap-2 align-middle mx-1 sm:mx-1.5 px-3 py-1 sm:py-1.5 rounded-full border border-black/12 bg-white hover:bg-[#FAF9F5] hover:border-black/25 active:scale-95 transition-all duration-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] cursor-pointer group select-none"
          >
            <motion.div
              key={token1.id}
              initial={{ scale: 0.6, rotate: -20, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className="shrink-0"
            >
              {token1.renderIcon()}
            </motion.div>
            <motion.span
              key={`text-${token1.id}`}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="font-medium text-[#171717] text-xl sm:text-2xl tracking-tight"
            >
              {token1.label}
            </motion.span>
          </button>

          <span>, write in your own </span>

          {/* Token 2: Voice/Style */}
          <button
            type="button"
            onClick={cycleToken2}
            aria-label={`${token2.label}. Click to cycle.`}
            className="inline-flex items-center gap-2 align-middle mx-1 sm:mx-1.5 px-3 py-1 sm:py-1.5 rounded-full border border-black/12 bg-white hover:bg-[#FAF9F5] hover:border-black/25 active:scale-95 transition-all duration-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] cursor-pointer group select-none"
          >
            <motion.div
              key={token2.id}
              initial={{ scale: 0.6, rotate: 20, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className="shrink-0"
            >
              {token2.renderIcon()}
            </motion.div>
            <motion.span
              key={`text-${token2.id}`}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="font-medium text-[#171717] text-xl sm:text-2xl tracking-tight"
            >
              {token2.label}
            </motion.span>
          </button>

          <span>, and share across </span>
          <br className="hidden sm:inline" />

          {/* Token 3: Platforms */}
          <button
            type="button"
            onClick={cycleToken3}
            aria-label={`${token3.label}. Click to cycle.`}
            className="inline-flex items-center gap-2 align-middle mx-1 sm:mx-1.5 px-3 py-1 sm:py-1.5 rounded-full border border-black/12 bg-white hover:bg-[#FAF9F5] hover:border-black/25 active:scale-95 transition-all duration-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] cursor-pointer group select-none"
          >
            <motion.div
              key={token3.id}
              initial={{ scale: 0.6, scaleX: -1, opacity: 0 }}
              animate={{ scale: 1, scaleX: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className="shrink-0"
            >
              {token3.renderIcon()}
            </motion.div>
            <motion.span
              key={`text-${token3.id}`}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="font-medium text-[#171717] text-xl sm:text-2xl tracking-tight"
            >
              {token3.label}
            </motion.span>
          </button>

          <span>.</span>
        </h1>

        {/* 3. Handwritten cursive "try it" connector */}
        <div className="mt-10 sm:mt-12 select-none flex items-center justify-center gap-2">
          <span className="graphical-cursive text-xl sm:text-2xl text-[#8A2E5E]">try clicking the pills</span>
          <svg className="w-4 h-4 text-[#8A2E5E]/60 animate-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M19 12l-7 7-7-7" />
          </svg>
        </div>
      </div>
    </section>
  );
}
