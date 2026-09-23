"use client";

import { landingChannels, landingApproval } from "@/content/landing";
import ChannelBranch from "../visuals/ChannelBranch";
import ApprovalState from "../visuals/ApprovalState";
import BlurFade from "@/app/components/ui/BlurFade";

/**
 * Publishing scene — one branching object + one micro-interaction.
 * Channels stay visually connected to the central thought; approval is a
 * single quiet strip beneath. Short messages only.
 */
export default function ScenePublishing() {
  return (
    <section
      id="scene-channels"
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 py-12 sm:py-16 scroll-mt-28"
    >
      <BlurFade yOffset={12}>
        <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--land-ink)] leading-tight max-w-3xl">
          {landingChannels.statement}
        </h2>
      </BlurFade>

      <div className="mt-8">
        <ChannelBranch
          centralThought={landingChannels.centralThought}
          branches={landingChannels.branches}
        />
      </div>

      {/* Approval — one quiet strip */}
      <div
        id="scene-approval"
        className="mt-12 pt-6 border-t border-[#8A2E5E]/15 dark:border-white/15 scroll-mt-32 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6"
      >
        <BlurFade yOffset={8}>
          <h3 className="font-display font-bold text-xl sm:text-2xl text-[var(--land-ink)]">
            {landingApproval.statement}
          </h3>
        </BlurFade>
        <ApprovalState />
      </div>
    </section>
  );
}
