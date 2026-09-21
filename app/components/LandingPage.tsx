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

      {/* Cinematic Sequence of Product Scenes */}
      <main className="flex flex-col w-full">
        {/* Mode A: Hero — Asymmetrical Editorial Grid + Living Persona Film Still */}
        <HeroSection />

        {/* Mode D: Scene 01 — Identity (Perspective Philosophy & Sculptural Object) */}
        <ScenePersona />

        {/* Mode B: Scene 02 — Discovery (Ambient Signal Constellation) */}
        <SceneDiscovery />

        {/* Mode E: Scene 03 — Creation (Full-Width Kinetic Transformation) */}
        <SceneCreation />

        {/* Mode C: Scene 04 — Publishing (Flowing Ribbon 3-Channel Branching) */}
        <ScenePublishing />

        {/* Mode F: Scene 05 — The Loop & Minimal Closing Invitation */}
        <SceneLoopAndCta />
      </main>

      {/* Clean Quiet Footer */}
      <LandingFooter />
    </div>
  );
}
