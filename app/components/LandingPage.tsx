"use client";

import { SociqLoader } from "./ui/sociq-loader";
import LandingNavbar from "./landing/LandingNavbar";
import HeroSection from "./landing/HeroSection";
import ProblemSection from "./landing/ProblemSection";
import HowItWorksSection from "./landing/HowItWorksSection";
import CreateSection from "./landing/CreateSection";
import AutopilotSection from "./landing/AutopilotSection";
import WhySociqSection from "./landing/WhySociqSection";
import ContentArchitectureSection from "./landing/ContentArchitectureSection";
import FinalCtaSection from "./landing/FinalCtaSection";
import LandingFooter from "./landing/LandingFooter";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen bg-background text-foreground selection:bg-[#5B5BF7] selection:text-white font-sans antialiased overflow-x-hidden transition-colors duration-200">
      {/* Minimal SOCIQ Brand Loader */}
      <SociqLoader duration={1000} />

      {/* Subtle Film Grain Noise Texture */}
      <div className="noise-overlay" />

      {/* Floating Glass Pill Navigation with Theme Toggle */}
      <LandingNavbar />

      {/* Main Content Sections (Compact & Content-Rich) */}
      <main className="flex flex-col w-full">
        {/* 1. Hero: Autonomous Content & Distribution Engine */}
        <HeroSection />

        {/* 2. Problem: 01 Discovery Dilemma, 02 Adaptation Tax, 03 Consistency Trap */}
        <ProblemSection />

        {/* 3. How It Works: Studio & Autopilot Tracks */}
        <HowItWorksSection />

        {/* 4. Studio: Canonical Content & Multi-Platform Variants */}
        <CreateSection />

        {/* 5. Autopilot: 24/7 Continuous Loop & Telemetry */}
        <AutopilotSection />

        {/* 6. Why SOCIQ: 6 Product Differentiation Capabilities */}
        <WhySociqSection />

        {/* 7. Unified Content Engine: Architecture Visual */}
        <ContentArchitectureSection />

        {/* 8. Final CTA: Create Once. Stay Relevant. Everywhere. */}
        <FinalCtaSection />
      </main>

      {/* Editorial Clean Footer */}
      <LandingFooter />
    </div>
  );
}
