"use client";

import React from "react";
import { ArrowRight, KeyRound } from "lucide-react";

export interface AiProviderReadiness {
  hasUsableProvider: boolean;
  hasInvalidOrUnreadableProvider: boolean;
  isRateLimited: boolean;
}

export function isAiProviderRequiredError(
  code?: string | null,
  message?: string | null,
): boolean {
  if (code === "AI_PROVIDER_REQUIRED") return true;
  if (!message) return false;
  return (
    message.includes("AI_PROVIDER_REQUIRED") ||
    /ai provider.*required/i.test(message)
  );
}

interface AiProviderBannerProps {
  readiness: AiProviderReadiness | null;
  isLoading: boolean;
  onNavigateToAiSettings: () => void;
}

export default function AiProviderBanner({
  readiness,
  isLoading,
  onNavigateToAiSettings,
}: AiProviderBannerProps) {
  // Never flash a warning while credential readiness is still loading or unknown.
  if (isLoading || !readiness) return null;

  // Auto-clear as soon as at least one usable provider is configured.
  if (readiness.hasUsableProvider) return null;

  const isInvalidOrUnreadable = readiness.hasInvalidOrUnreadableProvider;

  const title = isInvalidOrUnreadable
    ? "Your AI provider needs attention"
    : "Connect your AI provider";

  const description = isInvalidOrUnreadable
    ? "Your configured API key could not be used. Update your credentials in Settings to resume AI-powered features."
    : "Add a Groq or Gemini API key to discover ideas, generate posts and enable AI automation.";

  const ctaLabel = isInvalidOrUnreadable ? "Update API key" : "Set up API key";

  return (
    <section
      aria-label="AI provider status"
      role="region"
      data-testid="ai-provider-banner"
      data-state={isInvalidOrUnreadable ? "invalid" : "missing"}
      className="mb-6 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] border-l-[3px] border-l-[var(--dash-accent-strong)] bg-[var(--dash-surface-solid)] px-4 py-3.5 shadow-[var(--dash-shadow-sm)] sm:px-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EB6101]/10 text-[#DD5704] dark:bg-[#FF963F]/12 dark:text-[#FF963F]"
            aria-hidden="true"
          >
            <KeyRound className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[13.5px] font-semibold leading-snug text-[var(--dash-text-primary)]">
              {title}
            </h2>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
              {description}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateToAiSettings}
          className="dash-btn dash-btn-primary h-9 shrink-0 self-start px-4 text-[12.5px] sm:self-center"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
