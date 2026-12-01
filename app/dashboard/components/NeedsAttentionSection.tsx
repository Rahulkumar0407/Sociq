"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import type { IPersona, ISocialAccount, IPublication } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import FadeIn from "./FadeIn";
import { PlatformChip } from "./dash/primitives";

interface NeedsAttentionSectionProps {
  socialAccounts: ISocialAccount[];
  persona: IPersona | null;
  readyPublications: IPublication[];
  lastError?: string | null;
  onOpenAccountsModal: () => void;
  onInspectPublication: (pubId: string) => void;
  onNavigateToSettings: () => void;
  onRetryEngine: () => void;
}

export default function NeedsAttentionSection({
  socialAccounts,
  persona,
  readyPublications,
  lastError,
  onOpenAccountsModal,
  onInspectPublication,
  onNavigateToSettings,
  onRetryEngine,
}: NeedsAttentionSectionProps) {
  const items: Array<{
    id: string;
    type: "action" | "warning" | "error";
    label: string;
    title: string;
    description: string;
    actionLabel: string;
    platform?: string;
    onAction: () => void;
  }> = [];

  if (readyPublications.length > 0) {
    const first = readyPublications[0];
    const platformName = first.platform
      ? getPlatformConfig(first.platform).displayName
      : "Social";
    items.push({
      id: "ready_pub",
      type: "action",
      label: "Ready to publish",
      title: `${platformName} post is ready for your approval`,
      description:
        "SOCIQ prepared the copy. Review it, copy it across, and confirm when it is live.",
      actionLabel: "Review post",
      platform: first.platform,
      onAction: () => first._id && onInspectPublication(first._id),
    });
  }

  if (socialAccounts.length === 0) {
    items.push({
      id: "no_accounts",
      type: "warning",
      label: "Channels",
      title: "No publishing channel connected",
      description:
        "Connect LinkedIn so SOCIQ knows where your work is going. Other channels are on the roadmap.",
      actionLabel: "Connect a channel",
      onAction: onOpenAccountsModal,
    });
  }

  if (persona && (!persona.bio?.trim() || (persona.expertise?.length || 0) === 0)) {
    items.push({
      id: "persona_incomplete",
      type: "warning",
      label: "Voice",
      title: "Your persona needs a little more context",
      description:
        "Add a short bio and a few areas of expertise so drafts sound like you.",
      actionLabel: "Complete persona",
      onAction: onNavigateToSettings,
    });
  }

  if (lastError) {
    items.push({
      id: "engine_error",
      type: "error",
      label: "Engine",
      title: "The last check did not finish",
      description: lastError,
      actionLabel: "Try again",
      onAction: onRetryEngine,
    });
  }

  if (items.length === 0) return null;

  const colorFor = (type: "action" | "warning" | "error") => {
    if (type === "error") return "var(--dash-danger)";
    if (type === "warning") return "var(--dash-warning)";
    return "var(--dash-accent-strong)";
  };

  return (
    <FadeIn delay={20}>
      <section aria-label="Needs attention">
        <div className="flex items-baseline gap-3 pb-3">
          <p className="dash-eyebrow">Needs attention</p>
          <span className="dash-figure text-[10px] font-semibold text-[var(--dash-text-tertiary)]">
            {String(items.length).padStart(2, "0")}
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="dash-banner flex flex-col gap-3 border-l-[3px] p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              style={{ borderLeftColor: colorFor(item.type) }}
            >
              <div className="flex min-w-0 items-start gap-3">
                {item.platform ? (
                  <PlatformChip platform={item.platform} className="mt-0.5" />
                ) : null}
                <div className="min-w-0">
                  <p className="dash-eyebrow">{item.label}</p>
                  <p className="mt-1.5 text-[14px] font-semibold leading-snug text-[var(--dash-text-primary)]">
                    {item.title}
                  </p>
                  <p className="mt-1 max-w-[62ch] break-words text-[12.5px] leading-[1.5] text-[var(--dash-text-secondary)]">
                    {item.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={item.onAction}
                className="dash-btn dash-btn-secondary h-9 shrink-0 px-3.5 text-[12px] sm:self-center"
              >
                {item.actionLabel}
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </FadeIn>
  );
}
