"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Menu, X, Sun, Moon } from "lucide-react";
import { useTheme } from "next-themes";
import SociqLogo from "@/app/components/ui/SociqLogo";

const emptySubscribe = () => () => {};

/** shadcn-style theme toggle (next-themes), pill-styled to match the nav. */
function NavThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const isDark = resolvedTheme === "dark";
  const className =
    "pointer-events-auto relative hidden sm:inline-flex h-11 w-11 items-center justify-center rounded-full border border-black/25 bg-white/85 backdrop-blur-md shadow-xs transition-transform hover:scale-[1.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]";
  // Pre-mount placeholder with a static label: resolvedTheme differs between
  // server and first client render, so a theme-derived label here would
  // hydration-mismatch. Same pattern as the dashboard ThemeToggle.
  if (!mounted) {
    return (
      <button type="button" disabled aria-label="Toggle theme" className={className}>
        <span className="absolute h-[18px] w-[18px] rounded-full bg-black/10" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className={className}
    >
      <Sun
        className={`absolute h-[18px] w-[18px] text-[#171717] transition-all duration-300 ${
          isDark ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-50 opacity-0"
        }`}
      />
      <Moon
        className={`absolute h-[18px] w-[18px] text-[#171717] transition-all duration-300 ${
          isDark ? "-rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100"
        }`}
      />
    </button>
  );
}

const NAV_LINKS = [
  { label: "Studio", href: "#workspace" },
  { label: "Features", href: "#features" },
  { label: "FAQ", href: "#faq" },
] as const;

export default function GraphicalNav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    // Defer the Supabase client (large) off the initial landing bundle:
    // dynamically import it during idle time — nav auth state is not
    // render-critical (login/dashboard links route through auth anyway).
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const run = async () => {
      const { getBrowserSupabaseClient } = await import("@/lib/supabase/client");
      if (cancelled) return;
      const supabase = getBrowserSupabaseClient();
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      setAuthed(Boolean(data.session));
      const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuthed(Boolean(s)));
      unsubscribe = () => sub.subscription.unsubscribe();
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (typeof w.requestIdleCallback === "function") {
      idleId = w.requestIdleCallback(() => { void run(); }, { timeout: 2000 });
    } else {
      timer = setTimeout(() => { void run(); }, 1200);
    }
    return () => {
      cancelled = true;
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
      if (timer !== undefined) clearTimeout(timer);
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none px-4 sm:px-8 py-3 sm:py-4">
      <div className="max-w-[1280px] mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {/* Left: Brand Logo */}
        <Link
          href="#top"
          className="pointer-events-auto inline-flex items-center gap-2 min-h-[44px] group justify-self-start focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-full px-2.5 py-1.5 bg-white/80 backdrop-blur-md border border-black/25 shadow-xs transition-transform hover:scale-[1.02]"
          aria-label="SOCIQ Home"
        >
          <SociqLogo variant="mark" size="sm" />
          <span className="font-extrabold text-sm tracking-[-0.03em] text-[#171717] uppercase">
            SOCIQ
          </span>
        </Link>

        {/* Center: Desktop Anchor Links */}
        <nav
          className="pointer-events-auto hidden md:flex items-center gap-1 justify-self-center rounded-full border border-black/25 bg-white/85 px-2 py-1 backdrop-blur-md shadow-xs"
          aria-label="Section navigation"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex items-center min-h-[36px] px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-[#171717] hover:bg-black/[0.04] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right: Theme toggle + Primary CTA + Mobile Menu Toggle */}
        <div className="pointer-events-auto flex items-center gap-2 justify-self-end">
          <NavThemeToggle />
          {authed ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#FFF6DE] px-4 sm:px-5 py-2 rounded-full bg-[#171717] hover:bg-[#2B0F20] shadow-xs transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden sm:inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#171717] px-4 py-2 rounded-full border border-black/35 hover:border-black/50 bg-white/90 hover:bg-white shadow-xs backdrop-blur-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
              >
                Login
              </Link>

              <Link
                href="/login"
                className="inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#FFF6DE] px-4 sm:px-5 py-2 rounded-full bg-[#171717] hover:bg-[#2B0F20] shadow-xs transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
              >
                Get Started
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="graphical-mobile-menu"
            className="md:hidden inline-flex items-center justify-center w-[44px] h-[44px] rounded-full border border-black/12 bg-white/90 text-[#171717] shadow-xs backdrop-blur-md transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileOpen && (
        <nav
          id="graphical-mobile-menu"
          aria-label="Mobile navigation"
          className="pointer-events-auto md:hidden mt-2 max-w-[1280px] mx-auto rounded-2xl border border-black/10 bg-white/95 p-3 shadow-lg backdrop-blur-md flex flex-col gap-1"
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
            onClick={() => setMobileOpen(false)}
            className="flex items-center min-h-[44px] px-4 py-2.5 rounded-xl text-[15px] font-semibold text-[#171717] hover:bg-black/[0.04] transition-colors border-t border-black/8 mt-1 pt-3"
          >
            Login
          </Link>
        </nav>
      )}
    </header>
  );
}
