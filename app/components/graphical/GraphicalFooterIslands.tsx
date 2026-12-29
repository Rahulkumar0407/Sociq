"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useHasAuthCookie } from "./useAuthCookie";

/**
 * Account column link. SSR shows "Login" and switches to "Dashboard" on mount
 * when a Supabase auth cookie is present (no Supabase client in the bundle).
 */
export function FooterAccountLink() {
  const authed = useHasAuthCookie();

  return authed ? (
    <li>
      <Link href="/dashboard" prefetch={false} className="hover:text-[#EB6101] transition-colors duration-150">
        Dashboard
      </Link>
    </li>
  ) : (
    <li>
      <Link href="/login" prefetch={false} className="hover:text-[#EB6101] transition-colors duration-150">
        Login
      </Link>
    </li>
  );
}

interface DroppedIcon {
  id: number;
  x: number;
  icon: string;
  rotate: number;
}

const LETTERS = ["S", "o", "c", "i", "q"] as const;

/**
 * Colossal "Sociq" wordmark with the Mobbin-style letter-click reaction
 * easter egg. Kept as a tiny island so the rest of the footer stays RSC.
 */
export function FooterWordmark() {
  const [droppedIcons, setDroppedIcons] = useState<DroppedIcon[]>([]);

  const handleLetterClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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

  return (
    <>
      {/* Floating Reaction Drop Layer (Easter Egg) */}
      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden" aria-hidden="true">
        {droppedIcons.map((item) => (
          <div
            key={item.id}
            className="absolute text-2xl footer-drop"
            style={{
              ["--x" as string]: `${item.x}px`,
              ["--drop-rotate" as string]: `${item.rotate}deg`,
            } as React.CSSProperties}
          >
            {item.icon}
          </div>
        ))}
      </div>

      <div
        className="w-full flex items-end justify-between select-none"
        style={{ height: "clamp(80px, 16vw, 220px)" }}
      >
        {LETTERS.map((char) => (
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
    </>
  );
}
