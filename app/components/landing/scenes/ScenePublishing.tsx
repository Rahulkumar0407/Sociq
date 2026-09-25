"use client";

import { landingApproval, landingChannels } from "@/content/landing";
import { useLandingFlow } from "../LandingFlowContext";
import ChannelBranch from "../visuals/ChannelBranch";
import ApprovalState from "../visuals/ApprovalState";
import SocialButton from "../primitives/SocialButton";

export default function ScenePublishing() {
  const { refinedThought, approved, approve, replayApproval } = useLandingFlow();

  return (
    <section id="distribution" className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">04 / Distribute</p>
          <h2 className="sociq-display-lg mt-3 max-w-3xl font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">{landingChannels.statement}</h2>
        </div>
        <p className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--land-soft)]">{landingChannels.sub}</p>
      </div>

      <div className="mt-8">
        <ChannelBranch centralThought={refinedThought} branches={landingChannels.branches} />
        <SocialButton platforms={landingChannels.branches.map((branch) => ({ platform: branch.platform, detail: branch.format }))} />
      </div>

      <div className="mt-12 scroll-mt-32">
        <div className="flex flex-col gap-2">
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">05 / Control</p>
          <h2 className="font-display text-xl font-medium text-[var(--land-ink)] sm:text-2xl">{landingApproval.statement}</h2>
          <p className="mb-3 font-body text-sm text-[var(--land-soft)]">{landingApproval.sub}</p>
        </div>
        <ApprovalState thought={refinedThought} published={approved} onApprove={approve} onReplay={replayApproval} />
      </div>
    </section>
  );
}
