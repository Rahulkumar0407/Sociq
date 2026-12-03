"use client";

/**
 * HeroScene — the SOCIQ hero, matched to the reference composition.
 *
 * Left: eyebrow, two-line sans headline with an italic serif third line,
 * supporting paragraph, primary + secondary CTA, and a four-item feature
 * row. Right: the layered SOCIQ workspace (see `hero/`).
 *
 * The band is a light editorial canvas sitting above the dark product story
 * further down the page. No 3D, no WebGL, no canvas: the dashboard is real
 * DOM in real CSS.
 */

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import { ArrowRight, CalendarDays, Layers, Pencil, Play, Search } from "lucide-react";
import HeroBackdrop from "./hero/HeroWorkspace";
import HeroComposePanel from "./hero/HeroComposePanel";
import { heroFeatures } from "./hero/heroFixtures";

const FEATURE_ICONS = {
  search: Search,
  pencil: Pencil,
  layers: Layers,
  calendar: CalendarDays,
} as const;

function FeatureRow() {
  return (
    <ul className="hx-features" aria-label="What SOCIQ does">
      {heroFeatures.map((feature) => {
        const Icon = FEATURE_ICONS[feature.icon];
        return (
          <li key={feature.id} className="hx-feature">
            <span className="hx-feature-icon">
              <Icon aria-hidden="true" />
            </span>
            <span className="hx-feature-label">
              {feature.line1}
              <br />
              {feature.line2}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function HeroScene() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    supabase.auth.getSession().then(({ data }) => setAuthed(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuthed(Boolean(s)));
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <section id="hero" className="sociq-hero" aria-label="SOCIQ hero">
      <div className="hx-shell">
        <div className="hx-grid">
          {/* ─── Left: the proposition ─── */}
          <div>
            <p className="hx-eyebrow">
              <span className="hx-eyebrow-dot" aria-hidden="true" />
              Your social content companion
            </p>

            <h1 className="hx-h1">
              <span className="hx-h1-line">Find what&rsquo;s</span>
              <span className="hx-h1-line">worth posting.</span>
              <span className="hx-h1-serif">Make it yours.</span>
            </h1>

            <p className="hx-lede">
              SOCIQ helps you discover relevant topics, create content in your
              voice, and shape it into a LinkedIn post &mdash; all in one place.
              X and Instagram are Coming Soon.
            </p>

            <div className="hx-actions">
              <Link href={authed ? "/dashboard" : "/auth/login"} className="hx-cta hx-cta-primary">
                {authed ? "Go to Dashboard" : "Start creating"}
                <ArrowRight className="hx-cta-arrow h-[17px] w-[17px]" aria-hidden="true" />
              </Link>
              <a href="#workflow" className="hx-cta hx-cta-secondary">
                <span className="hx-cta-play" aria-hidden="true">
                  <Play className="ml-[1px] h-[9px] w-[9px] fill-current" />
                </span>
                See how it works
              </a>
            </div>

            <FeatureRow />
          </div>

          {/* ─── Right: the product interface ─── */}
          <div className="hx-visual">
            <div className="hx-dash">
              <div className="hx-stage">
                <HeroBackdrop />
                <HeroComposePanel />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
