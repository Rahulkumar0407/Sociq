"use client";

import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { landingNav } from "@/content/landing";

export default function LandingFooter() {
  return (
    <footer className="relative z-10 border-t border-[#8A2E5E]/15 dark:border-white/10 py-12 sm:py-16 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="SOCIQ Home">
            <SociqLogo variant="full" size="sm" />
          </Link>
          <span className="text-xs font-mono-tech text-[var(--land-soft)] border-l border-[#8A2E5E]/15 dark:border-white/10 pl-4">
            AI persona for your social presence
          </span>
        </div>

        <div className="flex items-center gap-6 text-xs font-body font-semibold text-[var(--land-soft)]">
          {landingNav.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-[var(--land-ink)] transition-colors"
            >
              {link.label}
            </a>
          ))}
          <Link
            href={landingNav.loginHref}
            className="text-[#8A2E5E] dark:text-[#FFC24B] hover:underline"
          >
            {landingNav.signIn}
          </Link>
        </div>
      </div>

      <div className="mt-8 pt-6 border-t border-[#8A2E5E]/10 dark:border-white/8 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] font-mono-tech text-[var(--land-soft)]">
        <span>© 2026 SOCIQ. All rights reserved.</span>
        <span>Built for creators, researchers, founders, and experts.</span>
      </div>
    </footer>
  );
}
