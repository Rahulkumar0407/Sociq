"use client";

import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { landingFooter, landingNav } from "@/content/landing";

export default function LandingFooter() {
  return (
    <footer
      id="footer"
      className="relative bg-[var(--land-deep)] text-[var(--land-ondeep)] py-16 sm:py-20 border-t border-slate-800/80 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 lg:px-12 w-full flex flex-col gap-12">
        {/* Top Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 items-start justify-between">
          {/* Left 6 Columns */}
          <div className="md:col-span-6 flex flex-col gap-4">
            <Link
              href="/"
              className="inline-block hover:opacity-85 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-lg"
              aria-label="SOCIQ Home"
            >
              <SociqLogo variant="full" size="md" theme="dark" />
            </Link>
            <p className="text-sm sm:text-base text-[var(--land-ondeep-soft)] max-w-sm leading-relaxed font-body font-normal text-pretty">
              {landingFooter.tagline}
            </p>
          </div>

          {/* Right 6 Columns */}
          <div className="md:col-span-6 grid grid-cols-2 gap-8 text-sm font-body">
            {/* Product Links */}
            <div className="flex flex-col gap-2.5">
              <span className="text-[var(--land-ondeep)] font-bold mb-1 uppercase tracking-wider text-xs">
                {landingFooter.productTitle}
              </span>
              {landingFooter.productLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-[var(--land-ondeep-soft)] hover:text-[var(--land-ondeep)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-sm"
                >
                  {link.label}
                </a>
              ))}
            </div>

            {/* Channels */}
            <div className="flex flex-col gap-2.5">
              <span className="text-[var(--land-ondeep)] font-bold mb-1 uppercase tracking-wider text-xs">
                {landingFooter.platformsTitle}
              </span>
              {landingFooter.platforms.map((platform) => (
                <span key={platform} className="text-[var(--land-ondeep-soft)]">
                  {platform}
                </span>
              ))}
              <Link
                href={landingNav.loginHref}
                className="text-[var(--land-ondeep-accent)] hover:underline font-bold transition-colors pt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-sm"
              >
                {landingFooter.openCta}
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 font-body text-xs font-normal text-[var(--land-ondeep-soft)]">
          <span>{landingFooter.rights}</span>
          <span>{landingFooter.sampleNote}</span>
        </div>
      </div>
    </footer>
  );
}
