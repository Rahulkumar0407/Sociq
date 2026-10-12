"use client";

import React from "react";
import FlareField from "@/app/components/landing/FlareField";
import LandingNav from "@/app/components/landing/LandingNav";
import HeroScene from "@/app/components/landing/HeroScene";
import ManifestoScene from "@/app/components/landing/ManifestoScene";
import SieveScene from "@/app/components/landing/SieveScene";
import StudioScene from "@/app/components/landing/StudioScene";
import LifecycleMemoryScene from "@/app/components/landing/LifecycleMemoryScene";
import CapabilitiesScene from "@/app/components/landing/CapabilitiesScene";
import FinaleScene from "@/app/components/landing/FinaleScene";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#140B12] text-white selection:bg-[#FFBD59] selection:text-[#140B12] antialiased">
      {/* Signature GPU Solar Flare WebGL Canvas */}
      <FlareField zone="flare" />

      {/* Organic Noise Grain Overlay */}
      <div
        aria-hidden="true"
        className="noise-overlay pointer-events-none fixed inset-0 z-0 opacity-20"
      />

      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-[#FFBD59] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#140B12]"
      >
        Skip to main content
      </a>

      {/* Floating Pill Navigation */}
      <LandingNav />

      {/* Main Flow: 7 Art-Directed Scenes */}
      <main id="main-content" className="relative z-10">
        {/* Scene 01: The Cinematic Hero */}
        <HeroScene />

        {/* Scene 02: The Typographic Problem Manifesto */}
        <ManifestoScene />

        {/* Scene 03: The Signature Sieve (Genuinely Functional Live Evaluation) */}
        <SieveScene />

        {/* Scene 04: The Creation Studio (Warm-Cream Editorial Contrast Scene) */}
        <StudioScene />

        {/* Scene 05: The Content Lifecycle & Memory Graph */}
        <LifecycleMemoryScene />

        {/* Scene 06: Verified Capabilities & Trust Bento */}
        <CapabilitiesScene />

        {/* Scene 07: The Solar Flare Finale, Compact FAQ & Footer */}
        <FinaleScene />
      </main>
    </div>
  );
}
