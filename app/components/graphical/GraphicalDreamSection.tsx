import React from "react";
import DreamRibbonAnimator from "./DreamRibbonAnimator";
import { COUNT, interpolateSpline, leftKeyframes, rightKeyframes } from "./dreamSpline";
import { FOUNDER_IMAGE_SRC } from "./founderImage";

export default function GraphicalDreamSection() {
  return (
    <section
      data-dream-section
      className="relative w-full pt-12 sm:pt-16 pb-16 sm:pb-24 px-4 sm:px-8 overflow-hidden select-none bg-white"
    >
      {/* 1. Pill Badge: "THE DREAM" */}
      <div className="flex justify-center mb-8 sm:mb-12 relative z-20">
        <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-black/15 bg-white/90 backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-xs font-mono tracking-[0.2em] uppercase text-zinc-600 font-semibold">
          THE DREAM
        </div>
      </div>

      {/* 2. Main Visual Canvas */}
      <div className="relative max-w-[1360px] mx-auto min-h-0 sm:min-h-[720px] flex items-center justify-center">
        {/* =================================================================== */}
        {/* 3D SERPENTINE RIBBONS: CONTINUOUSLY STACKING HEARTS & LIKES         */}
        {/* =================================================================== */}
        <div className="hidden sm:flex absolute inset-0 items-center justify-center pointer-events-none overflow-visible z-10">
          <div className="relative w-full h-[640px] max-w-[1280px]">
            {/* Left Arch Container: Animated Instagram Hearts */}
            <div data-dream-left className="absolute inset-0">
              {Array.from({ length: COUNT }).map((_, i) => {
                const u = i / (COUNT - 1);
                const pt = interpolateSpline(leftKeyframes, u);
                const ptNext = interpolateSpline(leftKeyframes, Math.min(1, u + 0.015));
                const rot = Number(((Math.atan2(ptNext.y - pt.y, ptNext.x - pt.x) * 180) / Math.PI).toFixed(1));
                const xRounded = Number(pt.x.toFixed(1));
                const yRounded = Number(pt.y.toFixed(1));
                const leftCss = xRounded < 0 ? `calc(50% - ${Math.abs(xRounded)}px)` : `calc(50% + ${xRounded}px)`;
                const hue = Math.round(260 + u * 80);
                const saturation = Math.round(85 + u * 10);
                const lightness = Math.round(68 - u * 16);

                return (
                  <div
                    key={`left-heart-${i}`}
                    className="absolute flex items-center justify-center pointer-events-none will-change-transform"
                    style={{
                      left: leftCss,
                      top: `${yRounded}px`,
                      zIndex: i + 1,
                      transform: `translate(-50%, -50%) rotate(${rot}deg)`,
                    }}
                  >
                    {/* 3D Folded Card with Instagram Heart Icon */}
                    <div
                      className="w-11 h-11 sm:w-12 sm:h-12 rounded-[10px] flex items-center justify-center border border-white/50 backdrop-blur-xs transition-colors"
                      style={{
                        boxShadow: `0 8px 18px -2px rgba(0,0,0,0.22), 0 2px 4px rgba(0,0,0,0.12)`,
                        backgroundColor: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
                      }}
                    >
                      <svg
                        className="w-5 h-5 sm:w-6 sm:h-6 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]"
                        viewBox="0 0 24 24"
                      >
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right Arch Container: Animated LinkedIn Likes & X Stars */}
            <div data-dream-right className="absolute inset-0">
              {Array.from({ length: COUNT }).map((_, i) => {
                const u = i / (COUNT - 1);
                const pt = interpolateSpline(rightKeyframes, u);
                const ptNext = interpolateSpline(rightKeyframes, Math.min(1, u + 0.015));
                const rot = Number(((Math.atan2(ptNext.y - pt.y, ptNext.x - pt.x) * 180) / Math.PI).toFixed(1));
                const xRounded = Number(pt.x.toFixed(1));
                const yRounded = Number(pt.y.toFixed(1));
                const leftCss = xRounded < 0 ? `calc(50% - ${Math.abs(xRounded)}px)` : `calc(50% + ${xRounded}px)`;
                const hue = Math.round(145 - u * 105);
                const saturation = Math.round(80 + u * 15);
                const lightness = Math.round(48 + u * 8);

                return (
                  <div
                    key={`right-like-${i}`}
                    className="absolute flex items-center justify-center pointer-events-none will-change-transform"
                    style={{
                      left: leftCss,
                      top: `${yRounded}px`,
                      zIndex: i + 1,
                      transform: `translate(-50%, -50%) rotate(${rot}deg)`,
                    }}
                  >
                    {/* 3D Folded Card with Thumbs-up / Star */}
                    <div
                      className="w-11 h-11 sm:w-12 sm:h-12 rounded-[10px] flex items-center justify-center border border-white/50 backdrop-blur-xs transition-colors"
                      style={{
                        boxShadow: `0 8px 18px -2px rgba(0,0,0,0.22), 0 2px 4px rgba(0,0,0,0.12)`,
                        backgroundColor: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
                      }}
                    >
                      {i % 2 === 0 ? (
                        <svg
                          className="w-5 h-5 sm:w-6 sm:h-6 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]"
                          viewBox="0 0 24 24"
                        >
                          <path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z" />
                        </svg>
                      ) : (
                        <svg
                          className="w-5 h-5 sm:w-6 sm:h-6 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]"
                          viewBox="0 0 24 24"
                        >
                          <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                        </svg>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* RETRO CULTURE STICKERS (AOL, Among Us, Macintosh, Cat)              */}
        {/* =================================================================== */}

        {/* Sticker 1: White Cat Peeking Over Top-Left of Notes Window */}
        <div
          className="hidden sm:block absolute z-40 cursor-pointer pointer-events-auto sticker-bob-1"
          style={{
            left: "calc(50% - 225px)",
            top: "60px",
          }}
        >
          <div className="w-16 h-16 sm:w-18 sm:h-18 p-1 rounded-xl bg-white shadow-[0_12px_28px_rgba(0,0,0,0.18)] border border-black/10 transform hover:scale-115 transition-transform duration-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              loading="lazy" decoding="async"
              src="/dream/cat_crop.webp"
              alt="Meme Cat"
              className="w-full h-full object-cover rounded-lg"
            />
          </div>
        </div>

        {/* Sticker 2: Retro Pixel Among Us Character in Left Hollow */}
        <div
          className="hidden sm:block absolute z-40 cursor-pointer pointer-events-auto sticker-bob-2"
          style={{
            left: "calc(50% - 310px)",
            top: "480px",
          }}
        >
          <div className="w-14 h-18 transform hover:scale-120 transition-transform duration-200 drop-shadow-[0_12px_24px_rgba(0,0,0,0.25)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              loading="lazy" decoding="async"
              src="/dream/amongus_alpha.webp"
              alt="Crewmate"
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* Sticker 3: Retro "You've Got Reach!" / Mail Dialog on Right Crest */}
        <div
          className="hidden sm:block absolute z-40 cursor-pointer pointer-events-auto sticker-bob-3"
          style={{
            left: "calc(50% + 240px)",
            top: "95px",
          }}
        >
          <div className="bg-[#0A1A78] text-white px-3.5 py-2.5 rounded-lg border-2 border-white shadow-[0_18px_40px_rgba(10,26,120,0.35)] flex items-center gap-2.5 transform hover:scale-115 transition-transform duration-200">
            {/* AOL Mailbox Icon */}
            <div className="w-6 h-6 rounded bg-yellow-400 text-black flex items-center justify-center text-xs font-bold shadow-xs">
              📬
            </div>
            <div className="text-left font-sans">
              <p className="font-bold text-[11.5px] leading-tight text-white tracking-tight">
                Ready to share!
              </p>
              <p className="text-[9px] text-zinc-300 font-mono">LinkedIn Ready</p>
            </div>
            {/* Vintage Pixel Arrow Pointer */}
            <span className="text-white text-xs drop-shadow-xs ml-1">↖</span>
          </div>
        </div>

        {/* Sticker 4: Vintage Macintosh 1984 Computer in Right Hollow */}
        <div
          className="hidden sm:block absolute z-40 cursor-pointer pointer-events-auto sticker-bob-4"
          style={{
            left: "calc(50% + 340px)",
            top: "510px",
          }}
        >
          <div className="w-20 h-22 transform hover:scale-115 transition-transform duration-200 drop-shadow-[0_16px_30px_rgba(0,0,0,0.22)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              loading="lazy" decoding="async"
              src="/dream/mac_alpha.webp"
              alt="Vintage Macintosh"
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* =================================================================== */}
        {/* CENTERPIECE: EXACT MACOS RETRO NOTES WINDOW (z-30 IN FRONT)         */}
        {/* =================================================================== */}
        <div className="relative z-30 w-full max-w-[450px] mx-auto px-3 sm:px-0">
          <div className="relative rounded-2xl overflow-hidden bg-white border border-black/15 shadow-[0_30px_90px_-10px_rgba(0,0,0,0.22),0_12px_30px_-5px_rgba(0,0,0,0.1)] text-left transition-transform duration-300 hover:scale-[1.01]">
            {/* Retro macOS Notes Header Bar */}
            <div className="px-4 py-3 bg-[#EAE4BD] border-b border-[#D6CF9C] flex items-center justify-between">
              {/* Traffic Lights */}
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E] shadow-inner" />
                <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123] shadow-inner" />
                <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29] shadow-inner" />
              </div>

              {/* Title with yellow folder icon */}
              <div className="flex items-center gap-1.5 text-xs text-[#5A5640] font-medium tracking-tight">
                <span className="text-sm">📁</span>
                <span>notes</span>
              </div>

              <div className="w-12" />
            </div>

            {/* Document Body: Crisp paper with founder manifesto */}
            <div className="p-6 sm:p-7 space-y-4 bg-[#FFFFFF] text-[#292929] text-[14px] sm:text-[15px] leading-relaxed font-sans">
              <p className="font-normal">
                Everyone has good ideas and interesting stories from their work, but turning them into social posts takes too much time.
              </p>

              <p className="font-normal">
                Most AI tools give you generic, robot-sounding text that nobody wants to read.
              </p>

              <p className="font-normal">
                We built SOCIQ to take what you actually worked on, learned, or built today, and help you{" "}
                <mark className="bg-[#FFF176] text-black px-1.5 py-0.5 rounded-[2px] font-medium leading-none not-italic">
                  turn it into clear posts that sound genuinely like you.
                </mark>
              </p>

              <p className="font-normal">
                One good idea, ready to share on LinkedIn in minutes — with X and Instagram coming soon.
              </p>

              <p className="font-normal">
                Try it out and see what you think.
                <span className="inline-block w-[1.5px] h-[16px] bg-zinc-900 ml-1 animate-pulse motion-reduce:animate-none align-middle" />
              </p>

              {/* Founder Sign-off (Rahul Kumar, founder + handcrafted signature) */}
              <div className="pt-5 mt-4 border-t border-black/8 flex items-end justify-between">
                {/* Founder Info */}
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden border border-black/10 shadow-xs bg-zinc-100 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={FOUNDER_IMAGE_SRC}
                      alt="Rahul Kumar"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-left leading-tight">
                    <p className="font-bold text-[14px] text-zinc-900 tracking-tight">Rahul Kumar,</p>
                    <p className="text-xs text-zinc-500 font-mono">founder</p>
                  </div>
                </div>

                {/* Hand-drawn marker logo signature "sociq" with dynamic underline */}
                <div className="text-right">
                  <svg
                    viewBox="0 0 140 48"
                    className="w-28 sm:w-32 h-auto select-none inline-block transform -rotate-2"
                  >
                    {/* Hand-written cursive "sociq" */}
                    <text
                      x="8"
                      y="26"
                      fontFamily="var(--font-plus-jakarta), cursive, sans-serif"
                      fontSize="24"
                      fontWeight="900"
                      fontStyle="italic"
                      fill="#18181B"
                      letterSpacing="-0.04em"
                    >
                      sociq
                    </text>
                    {/* Thick marker swoosh flourish underline */}
                    <path
                      d="M 6 34 Q 45 32, 85 35 T 132 33"
                      stroke="#18181B"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      fill="none"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <DreamRibbonAnimator />
    </section>
  );
}