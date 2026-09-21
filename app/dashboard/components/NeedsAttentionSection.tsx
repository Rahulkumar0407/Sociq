"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Radio,
  Send,
  Sparkles,
  RefreshCw,
  Check,
} from "lucide-react";
import type { IPersona, ISocialAccount, IPublication } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import FadeIn from "./FadeIn";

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
    type: "warning" | "action" | "error";
    title: string;
    description: string;
    actionLabel: string;
    onAction: () => void;
    icon: React.ReactNode;
  }> = [];

  // 1. Ready Publications (Highest priority)
  if (readyPublications.length > 0) {
    const first = readyPublications[0];
    const platformName = first.platform ? getPlatformConfig(first.platform).displayName : "Social";
    items.push({
      id: "ready_pub",
      type: "action",
      title: `${platformName} publication is ready for approval`,
      description: `SOCIQ prepared a post for your scheduled slot. Review and execute the publication.`,
      actionLabel: "Review & Publish",
      onAction: () => first._id && onInspectPublication(first._id),
      icon: <Send className="w-4 h-4 text-emerald-500" />,
    });
  }

  // 2. Missing Connected Accounts
  if (socialAccounts.length === 0) {
    items.push({
      id: "no_accounts",
      type: "warning",
      title: "No publishing channels connected",
      description: "Connect at least one X or LinkedIn account so your persona can target channels.",
      actionLabel: "Connect Channel",
      onAction: onOpenAccountsModal,
      icon: <Radio className="w-4 h-4 text-amber-500" />,
    });
  }

  // 3. Incomplete Persona
  if (persona && (!persona.bio?.trim() || (persona.expertise?.length || 0) === 0)) {
    items.push({
      id: "persona_incomplete",
      type: "warning",
      title: "Persona identity needs context",
      description: "Define your domain expertise and bio to ground autonomous topic evaluation.",
      actionLabel: "Complete Profile",
      onAction: onNavigateToSettings,
      icon: <Sparkles className="w-4 h-4 text-indigo-500" />,
    });
  }

  // 4. Last Engine Run Error
  if (lastError) {
    items.push({
      id: "engine_error",
      type: "error",
      title: "Autonomous cycle encountered an issue",
      description: lastError,
      actionLabel: "Retry Cycle",
      onAction: onRetryEngine,
      icon: <AlertTriangle className="w-4 h-4 text-rose-500" />,
    });
  }

  if (items.length === 0) return null;

  return (
    <FadeIn delay={20}>
      <section className="mb-10 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)]">
              NEEDS ATTENTION ({items.length})
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="p-4 sm:p-5 rounded-2xl bg-black/[0.02] dark:bg-white/[0.025] border border-[var(--dash-divider)] hover:border-black/15 dark:hover:border-white/15 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div className="p-2 rounded-xl bg-black/5 dark:bg-white/5 shrink-0 mt-0.5 sm:mt-0">
                  {item.icon}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                    {item.title}
                  </span>
                  <span className="text-[12px] text-[var(--dash-text-secondary)] leading-relaxed">
                    {item.description}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={item.onAction}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-all self-start sm:self-auto shrink-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              >
                <span>{item.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </FadeIn>
  );
}
