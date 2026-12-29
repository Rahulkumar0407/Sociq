import React from "react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { SwitchButton as ThemeToggle } from "@/app/components/ui/ThemeToggle";
import { NavAuthLinks, NavMobileMenu } from "./GraphicalNavIslands";

const NAV_LINKS = [
  { label: "Studio", href: "#workspace" },
  { label: "Features", href: "#features" },
  { label: "FAQ", href: "#faq" },
] as const;

export default function GraphicalNav() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none px-4 sm:px-8 py-3 sm:py-4">
      <div className="max-w-[1280px] mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {/* Left: Brand Logo */}
        <a
          href="#top"
          className="pointer-events-auto inline-flex items-center gap-2 min-h-[44px] group justify-self-start focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-full px-2.5 py-1.5 bg-white/80 backdrop-blur-md border border-black/8 shadow-xs dark:shadow-none transition-transform hover:scale-[1.02]"
          aria-label="SOCIQ Home"
        >
          <SociqLogo variant="mark" size="sm" />
          <span className="font-extrabold text-sm tracking-[-0.03em] text-[#171717] uppercase">
            SOCIQ
          </span>
        </a>

        {/* Center: Desktop Anchor Links */}
        <nav
          className="pointer-events-auto hidden md:flex items-center gap-1 justify-self-center rounded-full border border-black/8 bg-white/85 px-2 py-1 backdrop-blur-md shadow-xs"
          aria-label="Section navigation"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex items-center min-h-[36px] px-3.5 py-1.5 rounded-full text-[13px] font-medium text-[#525252] hover:text-[#171717] hover:bg-black/[0.04] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right: Theme toggle + Primary CTA + Mobile Menu Toggle */}
        <div className="pointer-events-auto flex items-center gap-2 justify-self-end">
          <ThemeToggle className="hidden sm:inline-flex h-11 w-11 rounded-full border border-black/12 bg-white/80 backdrop-blur-md shadow-xs hover:bg-white dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15" />
          <NavAuthLinks />
          <NavMobileMenu />
        </div>
      </div>
    </header>
  );
}
