"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sunsetNav } from "@/content/sunset";
import SunsetSpectrumStrip from "./SunsetSpectrumStrip";

/**
 * Fixed header: 6px Sunset Bands spectrum strip over a warm translucent
 * navigation bar. Full link set from xl up; an accessible disclosure panel
 * below that (Escape closes, focus returns to the trigger).
 */
export default function SunsetNav() {
  const [open, setOpen] = useState(false);
  const [overHero, setOverHero] = useState(true);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  /* The bar wears a plum glass skin while the dark hero sits under it. */
  useEffect(() => {
    const hero = document.getElementById("hero");
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setOverHero(entry.isIntersecting),
      { rootMargin: "-84px 0px 0px 0px", threshold: 0 },
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        panelRef.current?.contains(target) === false &&
        triggerRef.current?.contains(target) === false
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div
      className="sunset-nav fixed inset-x-0 top-0 z-50"
      data-over-hero={overHero ? "" : undefined}
    >
      <SunsetSpectrumStrip height={6} />
      <header className="border-b border-ink/10 bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-6 px-6 lg:h-[72px] lg:px-12">
          {/* Wordmark */}
          <a
            href="#hero"
            className="sunset-wordmark shrink-0 text-xl font-extrabold tracking-tight text-ink"
            aria-label="SOCIQ — back to top"
          >
            SOCIQ
          </a>

          {/* Full navigation */}
          <nav aria-label="Sections" className="hidden xl:block">
            <ul className="flex items-center gap-5">
              {sunsetNav.links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="sx-navlink text-[13px] font-medium text-ink/75 hover:text-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href={sunsetNav.signIn.href}
              className="sunset-signin hidden rounded-full px-3 py-2 text-sm font-medium text-ink/75 transition-colors hover:text-ink sm:inline-block"
            >
              {sunsetNav.signIn.label}
            </a>
            <a
              href={sunsetNav.cta.href}
              className="sunset-cta rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-surface transition-all duration-200 hover:-translate-y-px hover:shadow-[0_10px_24px_-10px_rgba(42,38,34,0.55)] active:translate-y-0"
            >
              {sunsetNav.cta.label}
            </a>
            <button
              ref={triggerRef}
              type="button"
              className="sunset-menu-trigger inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink/15 text-ink transition-colors hover:bg-surface-warm xl:hidden"
              aria-expanded={open}
              aria-controls="sunset-mobile-nav"
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? (
                <X aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Menu aria-hidden="true" className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / tablet disclosure panel */}
        {open && (
          <div
            id="sunset-mobile-nav"
            ref={panelRef}
            className="sunset-drawer border-t border-ink/10 bg-surface/95 backdrop-blur-md xl:hidden"
          >
            <nav
              aria-label="Sections"
              className="mx-auto w-full max-w-[1440px] px-6 py-4 lg:px-12"
            >
              <ul className="grid gap-1">
                {sunsetNav.links.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className="block rounded-lg px-3 py-2.5 text-[15px] font-medium text-ink/85 transition-colors hover:bg-surface-warm hover:text-ink"
                      onClick={() => setOpen(false)}
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="sunset-drawer-divider mt-3 flex items-center gap-3 border-t border-ink/10 pt-4">
                <a
                  href={sunsetNav.signIn.href}
                  className="sunset-drawer-signin rounded-full border border-ink/20 px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-warm"
                  onClick={() => setOpen(false)}
                >
                  {sunsetNav.signIn.label}
                </a>
                <a
                  href={sunsetNav.cta.href}
                  className="sunset-cta rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-surface"
                  onClick={() => setOpen(false)}
                >
                  {sunsetNav.cta.label}
                </a>
              </div>
            </nav>
          </div>
        )}
      </header>
    </div>
  );
}
