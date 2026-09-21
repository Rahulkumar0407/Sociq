"use client";

import { SociqLoader } from "./ui/sociq-loader";
import SociqAtmosphereBackground from "./ui/sociq-atmosphere-background";
import LandingNavbar from "./landing/LandingNavbar";
import HeroSection from "./landing/HeroSection";
import ScenePersona from "./landing/scenes/ScenePersona";
import SceneDiscovery from "./landing/scenes/SceneDiscovery";
import SceneCreation from "./landing/scenes/SceneCreation";
import ScenePublishing from "./landing/scenes/ScenePublishing";
import SceneLoopAndCta from "./landing/scenes/SceneLoopAndCta";
import SceneFaq from "./landing/scenes/SceneFaq";
import LandingFooter from "./landing/LandingFooter";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen bg-background text-foreground selection:bg-[#FFC24B] selection:text-[#2B0F20] font-sans antialiased overflow-x-hidden transition-colors duration-200">
      {/* Brand Loader */}
      <SociqLoader duration={700} />

      {/* Page-Wide Living Solar Flare Atmosphere (Feral-style gradient field) */}
      <SociqAtmosphereBackground className="fixed inset-0 z-0 opacity-95 dark:opacity-20" />

      {/* Floating Glass Pill Navigation */}
      <LandingNavbar />

      {/* Product story */}
      <main className="flex flex-col w-full">
        <HeroSection />
        <ScenePersona />
        <SceneDiscovery />
        <SceneCreation />
        <ScenePublishing />
        <SceneLoopAndCta />
        <SceneFaq />
      </main>

      {/* Clean Quiet Footer */}
      <LandingFooter />
    </div>
  );
}
