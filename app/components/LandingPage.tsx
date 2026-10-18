"use client";

import React from "react";
import FlareField from "@/app/components/landing/FlareField";
import LandingNav from "@/app/components/landing/LandingNav";
import HeroScene from "@/app/components/landing/HeroScene";
import SignalUniverseScene from "@/app/components/landing/SignalUniverseScene";
import ManifestoScene from "@/app/components/landing/ManifestoScene";
import SieveScene from "@/app/components/landing/SieveScene";
import StudioScene from "@/app/components/landing/StudioScene";
import LifecycleMemoryScene from "@/app/components/landing/LifecycleMemoryScene";
import WorkflowSection from "@/app/components/landing/WorkflowSection";
import ComparisonSection from "@/app/components/landing/ComparisonSection";
import CapabilitiesScene from "@/app/components/landing/CapabilitiesScene";
import FinaleScene from "@/app/components/landing/FinaleScene";

export default function LandingPage() {
  return (
    <div className="dark relative min-h-screen overflow-x-clip bg-[#140B12] text-white selection:bg-[#FFBD59] selection:text-[#140B12] antialiased">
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

      {/* Main Flow: conversion funnel (reference: funnel-template structure,
          SOCIQ story: Discover → Evaluate → Research → Create → Adapt →
          Publish → Remember). */}
      <main id="main-content" className="relative z-10">
        {/* 01: Clear hero — what SOCIQ does */}
        <HeroScene />

        {/* 02: The Signal Universe — exact from video */}
        <SignalUniverseScene />

        {/* 03: Concise problem statement */}
        <ManifestoScene />

        {/* 03: Visual workflow — 3 numbered steps */}
        <WorkflowSection />

        {/* 04: Topic discovery and relevance (representative preview) */}
        <SieveScene />

        {/* 05+06: Voice-matched creation + platform adaptation */}
        <StudioScene />

        {/* 07+08: Scheduling/publishing controls + content memory */}
        <LifecycleMemoryScene />

        {/* 09: Concise comparison + capabilities */}
        <ComparisonSection />
        <CapabilitiesScene />

        {/* 10+11: FAQ, final CTA and quiet footer */}
        <FinaleScene />
      </main>
    </div>
  );
}
