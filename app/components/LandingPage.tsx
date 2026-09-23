"use client";

import { SociqLoader } from "./ui/sociq-loader";
import SolarFlareCanvas from "./ui/SolarFlareCanvas";
import LandingNavbar from "./landing/LandingNavbar";
import HeroSection from "./landing/HeroSection";
import ScenePersona from "./landing/scenes/ScenePersona";
import SceneDiscovery from "./landing/scenes/SceneDiscovery";
import SceneCreation from "./landing/scenes/SceneCreation";
import ScenePublishing from "./landing/scenes/ScenePublishing";
import SceneLoopAndCta from "./landing/scenes/SceneLoopAndCta";
import SceneFaq from "./landing/scenes/SceneFaq";
import LandingFooter from "./landing/LandingFooter";
import { LandingFlowProvider } from "./landing/LandingFlowContext";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen bg-[#FFF6DE] dark:bg-[#0B0D12] text-[#2B0F20] dark:text-[#FFF6DE] selection:bg-[#FFC24B] selection:text-[#2B0F20] font-sans antialiased overflow-x-hidden transition-colors duration-200">
      {/* Brand Identity Loader */}
      <SociqLoader duration={600} />

      {/* GPU WebGL Procedural Living Solar Flare Bands Background */}
      <SolarFlareCanvas className="fixed inset-0 z-0 opacity-100 dark:opacity-40" />

      {/* Floating Tactical Integrated Navbar */}
      <LandingNavbar />

      {/* Main Living Product Story (Persona -> Discovery -> Creation -> Distribution -> Control) */}
      <LandingFlowProvider>
      <main className="relative z-10 flex flex-col w-full">
        <HeroSection />
        <ScenePersona />
        <SceneDiscovery />
        <SceneCreation />
        <ScenePublishing />
        <SceneFaq />
        <SceneLoopAndCta />
      </main>
      </LandingFlowProvider>

      {/* Restrained Editorial Footer */}
      <LandingFooter />
    </div>
  );
}
