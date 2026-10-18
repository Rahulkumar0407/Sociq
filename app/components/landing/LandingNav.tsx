"use client";

/**
 * LandingNav — the hero's single clean horizontal navigation bar.
 *
 * Left: the spaced SOCIQ wordmark. Centre: product links. Right: sign in and
 * the dark "Start creating" action. Matches the reference composition; the
 * destinations below are the page's real sections, so nothing in the nav is
 * a decorative dead end.
 *
 * Below 1024px the centre links fold into a compact drawer. The theme switch
 * lives there too, so the bar itself stays as spare as the reference.
 */

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { SwitchButton } from "@/app/components/ui/ThemeToggle";

const NAV_LINKS = [
  { label: "Product", href: "#hero" },
  { label: "How it works", href: "#workflow" },
  { label: "Examples", href: "#studio" },
  { label: "Pricing", href: "#faq" },
] as const;

export default function LandingNav({ className = "" }: { className?: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12);
      if (window.scrollY > 80) setMobileOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  return (
    <header className="sociq-hero hx-nav" data-scrolled={scrolled} data-open={mobileOpen}>
      <div className={className}>
        <div className="hx-shell">
          <div className="hx-nav-inner">
            <Link href="#hero" aria-label="SOCIQ home" className="shrink-0">
              <span className="hx-wordmark">SOCIQ</span>
            </Link>

            <nav aria-label="Primary" className="hx-nav-links">
              {NAV_LINKS.map((link) => (
                <a key={link.label} href={link.href} className="hx-nav-link">
                  {link.label}
                </a>
              ))}
            </nav>

            <div className="hx-nav-right">
              <Link href="/auth/login" className="hx-nav-signin">
                Sign in
              </Link>

              <Link href="/auth/login" className="hx-nav-cta">
                Start creating
                <ArrowRight aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={() => setMobileOpen((open) => !open)}
                className="hx-nav-toggle"
                aria-label={mobileOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileOpen}
              >
                {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {mobileOpen ? (
        <nav aria-label="Primary mobile" className="hx-nav-drawer">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="hx-nav-drawer-link"
            >
              {link.label}
            </a>
          ))}
          <Link
            href="/auth/login"
            onClick={() => setMobileOpen(false)}
            className="hx-nav-drawer-link sm:hidden"
          >
            Sign in
          </Link>
          <div className="mt-1 flex items-center justify-between border-t border-[var(--hx-line)] px-3.5 pt-3">
            <span className="text-[13px] font-medium text-[var(--hx-soft)]">Theme</span>
            <SwitchButton />
          </div>
        </nav>
      ) : null}
    </header>
  );
}
