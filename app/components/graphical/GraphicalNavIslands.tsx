"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { hasAuthCookie, useHasAuthCookie } from "./useAuthCookie";

const NAV_LINKS = [
  { label: "Studio", href: "#workspace" },
  { label: "Features", href: "#features" },
  { label: "FAQ", href: "#faq" },
] as const;

/**
 * Right-side auth link. Server-renders the logged-out links (matching the
 * previous initial state) and switches to "Go to Dashboard" on mount when a
 * Supabase session cookie is present. No Supabase client is loaded.
 */
export function NavAuthLinks() {
  const authed = useHasAuthCookie();

  if (authed) {
    return (
      <Link
        href="/dashboard"
        prefetch={false}
        className="inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#FFF6DE] px-4 sm:px-5 py-2 rounded-full bg-[#171717] hover:bg-[#2B0F20] shadow-xs dark:shadow-[0_10px_28px_rgba(255,194,75,0.15)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
      >
        Go to Dashboard
      </Link>
    );
  }

  return (
    <>
      <Link
        href="/login"
        prefetch={false}
        className="hidden sm:inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#171717] px-4 py-2 rounded-full border border-black/12 hover:border-black/30 bg-white/90 hover:bg-white shadow-xs backdrop-blur-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
      >
        Login
      </Link>

      <Link
        href="/login"
        prefetch={false}
        className="inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#FFF6DE] px-4 sm:px-5 py-2 rounded-full bg-[#171717] hover:bg-[#2B0F20] shadow-xs dark:shadow-[0_10px_28px_rgba(255,194,75,0.15)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
      >
        Get Started
      </Link>
    </>
  );
}

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 12h16" />
      <path d="M4 18h16" />
      <path d="M4 6h16" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

/**
 * Mobile menu toggle + dropdown drawer. The drawer is an absolute panel
 * anchored to the fixed header so it can live inside the right-hand flex
 * group without creating an extra grid column.
 */
export function NavMobileMenu() {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={mobileOpen}
        aria-controls="graphical-mobile-menu"
        className="md:hidden inline-flex items-center justify-center w-[44px] h-[44px] rounded-full border border-black/12 bg-white/90 text-[#171717] shadow-xs backdrop-blur-md transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
      >
        {mobileOpen ? <CloseIcon className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
      </button>

      {mobileOpen && (
        <nav
          id="graphical-mobile-menu"
          aria-label="Mobile navigation"
          className="pointer-events-auto md:hidden absolute left-4 right-4 sm:left-8 sm:right-8 top-full mt-2 max-w-[1280px] mx-auto rounded-2xl border border-black/10 bg-white/95 p-3 shadow-lg backdrop-blur-md flex flex-col gap-1"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-4 py-2.5 rounded-xl text-[15px] font-medium text-[#171717] hover:bg-black/[0.04] transition-colors"
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/login"
            prefetch={false}
            onClick={() => setMobileOpen(false)}
            className="flex items-center min-h-[44px] px-4 py-2.5 rounded-xl text-[15px] font-semibold text-[#171717] hover:bg-black/[0.04] transition-colors border-t border-black/8 mt-1 pt-3"
          >
            Login
          </Link>
        </nav>
      )}
    </>
  );
}

// Re-export helper so tests or future islands can share the exact check.
export { hasAuthCookie };
