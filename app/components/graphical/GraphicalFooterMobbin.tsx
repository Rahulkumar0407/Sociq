"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";

interface DroppedIcon {
  id: number;
  x: number;
  icon: string;
  rotate: number;
}

export default function GraphicalFooterMobbin() {
  const [droppedIcons, setDroppedIcons] = useState<DroppedIcon[]>([]);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const prefersReducedMotion = useReducedMotion();

  React.useEffect(() => {
    (async () => {
      try {
        const { getBrowserSupabaseClient } = await import("@/lib/supabase/client");
        const supabase = getBrowserSupabaseClient();
        const { data } = await supabase.auth.getSession();
        setAuthed(Boolean(data.session));
        supabase.auth.onAuthStateChange((_e, s) => setAuthed(Boolean(s)));
      } catch {
        setAuthed(false);
      }
    })();
  }, []);

  // Mobbin Easter egg: click a giant letter to drop reaction icons
  const handleLetterClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = rect.left + rect.width / 2;
    const icons = ["❤️", "👍", "🔥", "✨", "🚀", "💡"];
    const chosen = icons[Math.floor(Math.random() * icons.length)];

    const newIcon: DroppedIcon = {
      id: Date.now() + Math.random(),
      x: clickX,
      icon: chosen,
      rotate: (Math.random() - 0.5) * 60,
    };

    setDroppedIcons((prev) => [...prev, newIcon]);
    setTimeout(() => {
      setDroppedIcons((prev) => prev.filter((item) => item.id !== newIcon.id));
    }, 1800);
  };

  const letters = ["S", "o", "c", "i", "q"];

  return (
    <footer
      className="relative text-[#180614] pt-12 sm:pt-20 lg:pt-24 pb-8 px-4 sm:px-8 lg:px-12 overflow-hidden select-none min-h-[420px] sm:min-h-[640px] flex flex-col justify-between border-t border-black/10 shadow-[0_-20px_60px_rgba(235,97,1,0.2)] pb-[env(safe-area-inset-bottom)]"
      style={{
        background:
          "linear-gradient(180deg, #FFF1CF 0%, #F8B500 28%, #EB6101 62%, #824880 100%)",
      }}
    >
      {/* Continuous background treatment (no seams) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* 2. Paper Grain Noise Texture */}
        <div
          className="absolute inset-0 pointer-events-none opacity-30 mix-blend-overlay"
          style={{
            backgroundImage: "url(/noise.png)",
            backgroundRepeat: "repeat",
            backgroundSize: "128px 128px",
          }}
        />

        {/* 3. Soft Ambient Vignette for Depth */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle at 50% 15%, rgba(255, 241, 207, 0.25) 0%, transparent 60%), linear-gradient(180deg, transparent 50%, rgba(130, 72, 128, 0.35) 100%)",
          }}
        />
      </div>

      {/* Floating Reaction Drop Layer (Easter Egg) */}
      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden" aria-hidden="true">
        <AnimatePresence>
          {droppedIcons.map((item) => (
            <motion.div
              key={item.id}
              initial={{ y: "85vh", x: item.x, opacity: 1, scale: 0.5, rotate: 0 }}
              animate={{ y: "-10vh", opacity: 0, scale: 1.4, rotate: item.rotate }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
              className="absolute text-2xl"
            >
              {item.icon}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="relative z-10 w-full max-w-[1400px] mx-auto flex-1 flex flex-col justify-between">
        {/* ========================================================================= */}
        {/* ROW 1: Logo & Nav Columns                                                 */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 sm:gap-14 lg:gap-16">
          {/* Col 1: Wordmark Logo & Description */}
          <div className="md:col-span-6 lg:col-span-6 flex flex-col items-start">
            <Link
              href="#top"
              className="inline-flex items-center group focus:outline-none"
              aria-label="Sociq Home"
            >
              <span className="text-2xl sm:text-[28px] font-bold tracking-[-0.035em] text-[#180614] transition-colors duration-200 group-hover:text-[#EB6101]">
                Sociq
              </span>
            </Link>
            <p className="mt-3 text-sm text-[#2B0E27]/80 max-w-[320px] leading-relaxed">
              Find topics worth sharing, write in your own voice, and publish better posts on LinkedIn.
            </p>
          </div>

          {/* Col 2: Product Links */}
          <div className="md:col-span-3 lg:col-span-3 flex flex-col gap-3.5 text-left">
            <p className="text-[14px] font-bold text-[#180614] mb-1">
              Product
            </p>
            <ul className="flex flex-col gap-3 text-[16px] font-medium text-[#2B0E27]/90">
              <li>
                <Link href="/#workspace" className="hover:text-[#EB6101] transition-colors duration-150">
                  Post Studio
                </Link>
              </li>
              <li>
                <Link href="/#features" className="hover:text-[#EB6101] transition-colors duration-150">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-[#EB6101] transition-colors duration-150">
                  FAQ
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Account */}
          <div className="md:col-span-3 lg:col-span-3 flex flex-col gap-3.5 text-left">
            <p className="text-[14px] font-bold text-[#180614] mb-1">
              Account
            </p>
            <ul className="flex flex-col gap-3 text-[16px] font-medium text-[#2B0E27]/90">
              {authed ? (
                <li>
                  <Link href="/dashboard" className="hover:text-[#EB6101] transition-colors duration-150">
                    Dashboard
                  </Link>
                </li>
              ) : (
                <li>
                  <Link href="/login" className="hover:text-[#EB6101] transition-colors duration-150">
                    Login
                  </Link>
                </li>
              )}
              <li>
                <Link href="/analytics" className="hover:text-[#EB6101] transition-colors duration-150">
                  Analytics
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* ROW 2: Bottom Text Row                                                    */}
        {/* ========================================================================= */}
        <div className="mt-20 sm:mt-28 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-[14px] text-white/90 font-medium">
          <div>
            © Sociq 2026.
          </div>

          <div className="flex flex-wrap items-center gap-6 sm:gap-8">
            <Link href="/privacy" className="hover:text-[#FFF1CF] transition-colors duration-150">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[#FFF1CF] transition-colors duration-150">
              Terms
            </Link>

            {/* Social Icons (X and LinkedIn only) */}
            <div className="flex items-center gap-5 ml-2">
              {/* X / Twitter */}
              <a
                href="https://x.com/Rahulk_0407"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X (Twitter)"
                className="text-white/80 hover:text-[#FFF1CF] transition-colors duration-150"
              >
                <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>

              {/* LinkedIn */}
              <a
                href="https://www.linkedin.com/in/rahulkumarmait/?isSelfProfile=true"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                className="text-white/80 hover:text-[#FFF1CF] transition-colors duration-150"
              >
                <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.36a1.65 1.65 0 1 0 0 3.3 1.65 1.65 0 0 0 0-3.3Z" />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* ROW 3: Colossal Wordmark "Sociq" — with Sunset Glow                       */}
      {/* ========================================================================= */}
      <div className="relative z-10 w-full -mb-10 mt-8 sm:mt-12 overflow-hidden pointer-events-auto">
        <div
          className="w-full flex items-end justify-between select-none"
          style={{ height: "clamp(80px, 16vw, 220px)" }}
        >
          {letters.map((char) => (
            <button
              key={char}
              type="button"
              onClick={handleLetterClick}
              aria-label={`Drop reaction icons from the letter ${char}`}
              className="group relative cursor-pointer text-[#FFF1CF]/25 hover:text-[#FFF1CF]/60 transition-colors duration-300 focus:outline-none flex items-end justify-center flex-1 drop-shadow-[0_4px_24px_rgba(255,241,207,0.2)]"
            >
              <span
                className="font-bold tracking-[-0.05em] leading-[0.8] select-none block"
                style={{
                  fontSize: "clamp(80px, 16vw, 220px)",
                  fontFamily: "var(--font-plus-jakarta), sans-serif",
                }}
              >
                {char}
              </span>
            </button>
          ))}
        </div>
      </div>
    </footer>
  );
}
