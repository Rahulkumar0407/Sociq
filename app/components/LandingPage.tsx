"use client";

import SolarFlareCanvas from "./ui/SolarFlareCanvas";
import SociqLoader from "./ui/sociq-loader";
import LandingChoreography from "./landing/LandingChoreography";
import LandingNavbar from "./landing/LandingNavbar";
import HeroSection from "./landing/HeroSection";
import SceneProductFlow from "./landing/scenes/SceneProductFlow";
import ScenePublishing from "./landing/scenes/ScenePublishing";
import SceneLoopAndCta from "./landing/scenes/SceneLoopAndCta";
import LandingFooter from "./landing/LandingFooter";
import { LandingFlowProvider } from "./landing/LandingFlowContext";
import SpotlightCards from "./landing/primitives/SpotlightCards";
import ProductPreviewBridge from "./landing/primitives/ProductPreviewBridge";
import { landingCapabilities } from "@/content/landing";

export default function LandingPage() {
  return (
    <div className="sociq-landing relative min-h-screen bg-[#FFF6DE] dark:bg-[#0B0D12] text-[#2B0F20] dark:text-[#FFF6DE] selection:bg-[#FFC24B] selection:text-[#2B0F20] font-sans antialiased overflow-x-hidden transition-colors duration-200">
      <SolarFlareCanvas className="fixed inset-0 z-0 opacity-100 dark:opacity-40" />
      <SociqLoader duration={1100} />
      <LandingNavbar />

      <LandingFlowProvider>
        <LandingChoreography>
          <main data-landing-flow className="relative z-10 flex flex-col w-full">
            <HeroSection />
            <SceneProductFlow />
            <ScenePublishing />
            <ProductPreviewBridge />
            <SpotlightCards items={landingCapabilities} />
            <SceneLoopAndCta />
          </main>
        </LandingChoreography>
      </LandingFlowProvider>

      <LandingFooter />
    </div>
  );
}

