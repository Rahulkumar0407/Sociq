"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  Radio,
  Plus,
  X,
  Zap,
  Sliders,
  CheckCircle2,
  Loader2,
  Compass,
} from "lucide-react";
import type { IPersona, ISocialAccount, SocialPlatform, IWorkspaceInterest } from "@/lib/types";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { connectSocialAccount } from "@/lib/dashboard/service";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import { PlatformChip } from "./dash/primitives";
import PlatformAvailabilityNote from "./PlatformAvailabilityNote";
import {
  ACTIVE_PLATFORM,
  ACTIVE_PLATFORMS,
  COMING_SOON_PLATFORMS,
  isPlatformActive,
  isPlatformComingSoon,
} from "@/lib/platformAvailability";

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (options?: { triggerScan?: boolean }) => void;
  userName: string;
  initialPersona: IPersona | null;
  initialSocialAccounts: ISocialAccount[];
  initialMode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
}

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const POPULAR_INTERESTS = [
  "AI & LLMs",
  "Software Engineering",
  "Startups & Founders",
  "Web Development",
  "Developer Tools",
  "Tech & Gadgets",
  "Open Source",
  "Design & UX",
  "Cloud & Infrastructure",
  "Product Management",
];

const STEP_LABELS = [
  "Welcome",
  "Persona",
  "Topics",
  "Channels",
  "Control",
  "Ready",
] as const;

/** LinkedIn is the only channel that can be connected during onboarding. */
const ONBOARDING_PLATFORMS: readonly SocialPlatform[] = ACTIVE_PLATFORMS;

/**
 * A hex colour with an alpha channel, so a platform's real brand colour can
 * be used for tints and rules without hardcoding a second value.
 */
function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const channel = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${value}${channel}`;
}

export default function OnboardingModal({
  isOpen,
  onClose,
  onComplete,
  userName,
  initialPersona,
  initialSocialAccounts,
  initialMode,
  onModeChange,
}: OnboardingModalProps) {
  const [step, setStep] = useState<Step>(1);

  // Step 2: Persona state
  const [personaName, setPersonaName] = useState(initialPersona?.name || userName || "Creator");
  const [bio, setBio] = useState(
    initialPersona?.bio || "Building software and sharing insights on modern tech.",
  );
  const [linkedinProfileUrl, setLinkedinProfileUrl] = useState(
    initialPersona?.linkedinProfileUrl || ""
  );

  // Step 3: Interests state
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState("");
  const [isSavingInterests, setIsSavingInterests] = useState(false);

  // Step 4: Social account state
  const [accounts, setAccounts] = useState<ISocialAccount[]>(initialSocialAccounts);
  const [platform, setPlatform] = useState<SocialPlatform>(ACTIVE_PLATFORM);
  const [handle, setHandle] = useState("");
  const [isConnectingAccount, setIsConnectingAccount] = useState(false);
  const [accountConnectError, setAccountConnectError] = useState<string | null>(null);
  const [accountConnectSuccess, setAccountConnectSuccess] = useState<string | null>(null);

  // Step 5: Mode state
  const [selectedMode, setSelectedMode] = useState<WorkspaceMode>(initialMode || "autonomous");

  // Step 6: Trigger initial scan
  const [triggerInitialScan, setTriggerInitialScan] = useState(true);

  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(isOpen, onClose, modalRef);

  // Saving states
  const [isSavingStep, setIsSavingStep] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  // Initialize from props
  useEffect(() => {
    if (initialPersona) {
      if (initialPersona.name) setPersonaName(initialPersona.name);
      if (initialPersona.bio) setBio(initialPersona.bio);
      if (initialPersona.linkedinProfileUrl) setLinkedinProfileUrl(initialPersona.linkedinProfileUrl);
      if (initialPersona.expertise && initialPersona.expertise.length > 0) {
        setSelectedInterests(initialPersona.expertise);
      }
    }
  }, [initialPersona]);

  useEffect(() => {
    if (initialSocialAccounts) {
      setAccounts(initialSocialAccounts);
    }
  }, [initialSocialAccounts]);

  useEffect(() => {
    if (initialMode) {
      setSelectedMode(initialMode);
    }
  }, [initialMode]);

  // Load existing workspace interests
  useEffect(() => {
    if (isOpen) {
      fetch("/api/persona/interests")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.interests) && data.interests.length > 0) {
            const keywords = data.interests.map((i: IWorkspaceInterest) => i.keyword);
            setSelectedInterests((prev) => Array.from(new Set([...prev, ...keywords])));
          } else if (selectedInterests.length === 0) {
            setSelectedInterests(["AI & LLMs", "Software Engineering", "Tech & Gadgets"]);
          }
        })
        .catch(() => {
          if (selectedInterests.length === 0) {
            setSelectedInterests(["AI & LLMs", "Software Engineering", "Tech & Gadgets"]);
          }
        });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Toggle interest chip
  const toggleInterest = (interest: string) => {
    if (selectedInterests.includes(interest)) {
      setSelectedInterests(selectedInterests.filter((i) => i !== interest));
    } else {
      setSelectedInterests([...selectedInterests, interest]);
    }
  };

  const addCustomInterest = () => {
    const trimmed = customInterest.trim();
    if (trimmed && !selectedInterests.includes(trimmed)) {
      setSelectedInterests([...selectedInterests, trimmed]);
      setCustomInterest("");
    }
  };

  // Step 2 Next: Save Persona
  const handleSavePersonaStep = async () => {
    try {
      setIsSavingStep(true);
      setStepError(null);
      const res = await fetch("/api/persona", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: personaName.trim() || userName || "Creator",
          bio: bio.trim(),
          linkedinProfileUrl: linkedinProfileUrl.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || data.success === false) {
        setStepError(data.error || "We couldn't save your persona. Please try again.");
        return;
      }
      setStep(3);
    } catch {
      setStepError("We couldn't save your persona. Please try again.");
    } finally {
      setIsSavingStep(false);
    }
  };

  // Step 3 Next: Save Interests
  const handleSaveInterestsStep = async () => {
    if (selectedInterests.length === 0) {
      setStepError("Please pick at least one topic you usually talk about.");
      return;
    }

    try {
      setIsSavingStep(true);
      setStepError(null);

      // Save expertise to persona
      const personaRes = await fetch("/api/persona", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expertise: selectedInterests,
        }),
      });
      const personaData = (await personaRes.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
      };
      if (!personaRes.ok || personaData.success === false) {
        setStepError(personaData.error || "Failed to save your persona expertise. Please try again.");
        return;
      }

      // Save as workspace interests (first 5) in parallel
      const interestResults = await Promise.all(
        selectedInterests.slice(0, 5).map(async (keyword) => {
          const res = await fetch("/api/persona/interests", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ keyword, sourceType: "all" }),
          });
          // 409 means keyword already exists for this workspace
          return res.ok || res.status === 409;
        }),
      );
      if (interestResults.some((ok) => !ok)) {
        setStepError("Some topics could not be saved. Please try again.");
        return;
      }

      setStep(4);
    } catch {
      setStepError("Failed to save your interests. Please try again.");
    } finally {
      setIsSavingStep(false);
    }
  };

  // Step 4 Connect Account
  const handleConnectAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handle.trim() || isConnectingAccount) return;
    // Only LinkedIn can be connected from onboarding.
    if (!isPlatformActive(platform)) return;

    try {
      setIsConnectingAccount(true);
      setAccountConnectError(null);
      setAccountConnectSuccess(null);

      // Onboarding Semantics: LinkedIn profile URLs/handles are reference context ONLY.
      // They do NOT create an authenticated social_accounts row.
      if (platform === "linkedin") {
        const trimmed = handle.trim();
        await fetch("/api/persona", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            linkedinProfileUrl: trimmed,
          }),
        });
        setLinkedinProfileUrl(trimmed);
        setAccountConnectSuccess(
          "Saved LinkedIn profile reference for your persona context. Official publishing is connected via OAuth in Settings."
        );
        setHandle("");
        return;
      }

      const res = await connectSocialAccount({
        platform,
        accountHandle: handle.trim(),
        displayName: handle.trim(),
        isActive: true,
      });

      if (res.success && res.account) {
        setAccounts((prev) => [res.account!, ...prev]);
        setAccountConnectSuccess(`Connected ${getPlatformConfig(platform).displayName} account.`);
        setHandle("");
      } else {
        setAccountConnectError(res.error || "We couldn't connect this account. Please try again.");
      }
    } catch {
      setAccountConnectError("We couldn't connect this account. Please check your connection.");
    } finally {
      setIsConnectingAccount(false);
    }
  };

  // Step 5 Next: Save Mode
  const handleSaveModeStep = () => {
    onModeChange(selectedMode);
    setStep(6);
  };

  // Step 6 Final Finish
  const markOnboardingComplete = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("sociq_onboarding_completed", "true");
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getBrowserSupabaseClient } = require("@/lib/supabase/client");
      getBrowserSupabaseClient().auth.updateUser({ data: { sociq_onboarding_completed: true } });
    } catch {
      // best effort
    }
  };

  const handleFinish = () => {
    markOnboardingComplete();
    onComplete({ triggerScan: triggerInitialScan });
    onClose();
  };

  const handleSkipToDashboard = () => {
    markOnboardingComplete();
    onClose();
  };

  /** One Continue button for every step in the middle of the wizard. */
  const handleContinue = () => {
    if (step === 2) void handleSavePersonaStep();
    else if (step === 3) void handleSaveInterestsStep();
    else if (step === 4) setStep(5);
    else if (step === 5) handleSaveModeStep();
  };

  const continueDisabled =
    isSavingStep ||
    (step === 2 && !personaName.trim()) ||
    (step === 3 && selectedInterests.length === 0);

  const linkedinConfig = getPlatformConfig("linkedin");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--dash-berry-deep)]/50 p-4 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative flex max-h-[92vh] w-full max-w-[620px] flex-col overflow-hidden rounded-[var(--dash-radius-xl)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--dash-divider)] px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <SociqLogo variant="mark" size="sm" />
            <span className="dash-eyebrow">Quick setup</span>
          </div>

          <button
            type="button"
            onClick={handleSkipToDashboard}
            className="dash-btn dash-btn-quiet"
          >
            Skip to dashboard
          </button>
        </div>

        {/* Step progress */}
        <div className="flex shrink-0 items-center gap-4 border-b border-[var(--dash-divider)] px-6 py-3">
          <div
            className="flex flex-1 items-center gap-1.5"
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={6}
            aria-label={`Step ${step} of 6 — ${STEP_LABELS[step - 1]}`}
          >
            {STEP_LABELS.map((label, index) => (
              <span
                key={label}
                title={label}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  index + 1 < step
                    ? "bg-[var(--dash-berry)]"
                    : index + 1 === step
                      ? "bg-[var(--dash-accent-strong)]"
                      : "bg-[var(--dash-divider-strong)]"
                }`}
              />
            ))}
          </div>
          <span className="dash-figure shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--dash-text-tertiary)]">
            Step {step} of 6
          </span>
        </div>

        {/* Content Body */}
        <div className="dash-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
          {/* Error Banner */}
          {stepError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/35 bg-[var(--dash-danger)]/[0.08] px-3.5 py-3 text-[12.5px] text-[var(--dash-danger)]"
            >
              <span>{stepError}</span>
              <button
                type="button"
                onClick={() => setStepError(null)}
                className="dash-icon-btn h-6 w-6 shrink-0 text-[var(--dash-danger)]"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 1: WELCOME                                        */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 1 && (
            <div className="flex flex-col gap-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] text-[var(--dash-accent)]">
                <Compass className="h-6 w-6" />
              </div>

              <div className="flex flex-col gap-2.5">
                <span className="dash-eyebrow">Welcome to SOCIQ</span>
                <h2
                  id="onboarding-modal-title"
                  className="dash-display text-[clamp(1.7rem,3.4vw,2.2rem)] text-[var(--dash-text-primary)]"
                >
                  Meet your social AI.
                </h2>
                <p className="max-w-[52ch] text-[14px] leading-[1.6] text-[var(--dash-text-secondary)]">
                  SOCIQ watches for things worth talking about, helps turn them into posts,
                  and can publish them for you.
                </p>
              </div>

              <ul className="flex flex-col gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-4">
                {[
                  "Setup takes only ~2 minutes",
                  "Tailored completely to what you talk about",
                  "You choose how much control SOCIQ has",
                ].map((line) => (
                  <li key={line} className="flex items-center gap-2.5">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--dash-success)]" />
                    <span className="text-[13px] text-[var(--dash-text-primary)]">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 2: PERSONA                                       */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 2 && (
            <div className="flex flex-col gap-6">
              <StepHeading
                eyebrow="Persona setup"
                title="Who is SOCIQ writing for?"
                description="SOCIQ uses this to write posts in your authentic voice and point of view."
              />

              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <label className="dash-label" htmlFor="onboarding-persona-name">
                    What should SOCIQ call your persona?
                  </label>
                  <input
                    id="onboarding-persona-name"
                    type="text"
                    value={personaName}
                    onChange={(e) => setPersonaName(e.target.value)}
                    placeholder="e.g. Rahul Kumar or TechAuthority"
                    className="dash-field"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="dash-label" htmlFor="onboarding-persona-bio">
                    Tell SOCIQ a little about yourself
                  </label>
                  <textarea
                    id="onboarding-persona-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    rows={3}
                    placeholder="e.g. Software engineer building web apps and AI tools. Interested in clean code, productivity, and modern dev stacks."
                    className="dash-field leading-relaxed"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <label className="dash-label mb-0" htmlFor="onboarding-linkedin-url">
                      LinkedIn profile URL (optional reference)
                    </label>
                    <span className="text-[10.5px] text-[var(--dash-text-tertiary)]">
                      Reference context only
                    </span>
                  </div>
                  <input
                    id="onboarding-linkedin-url"
                    type="url"
                    value={linkedinProfileUrl}
                    onChange={(e) => setLinkedinProfileUrl(e.target.value)}
                    placeholder="e.g. https://www.linkedin.com/in/yourprofile"
                    className="dash-field"
                  />
                  <span className="text-[11px] leading-relaxed text-[var(--dash-text-tertiary)]">
                    Stored as reference background for your persona style. To enable automated
                    publishing, connect via OAuth in Settings.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 3: TOPICS                                        */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 3 && (
            <div className="flex flex-col gap-6">
              <StepHeading
                eyebrow="Your topics"
                title="What do you usually talk about?"
                description="SOCIQ uses this to find topics that are relevant to you and ignore the rest."
              />

              <div className="flex flex-wrap gap-2">
                {POPULAR_INTERESTS.map((interest) => {
                  const isSelected = selectedInterests.includes(interest);
                  return (
                    <button
                      key={interest}
                      type="button"
                      onClick={() => toggleInterest(interest)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-1.5 rounded-[var(--dash-radius-pill)] px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
                        isSelected
                          ? "bg-[var(--dash-berry)] text-[var(--dash-cream)]"
                          : "border border-[var(--dash-divider-strong)] bg-[var(--dash-surface-solid)] text-[var(--dash-text-secondary)] hover:border-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      <span>{interest}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                <label className="dash-label" htmlFor="onboarding-custom-interest">
                  Add custom topic or keyword
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="onboarding-custom-interest"
                    type="text"
                    value={customInterest}
                    onChange={(e) => setCustomInterest(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomInterest();
                      }
                    }}
                    placeholder="e.g. Next.js, Robotics, Cryptography..."
                    className="dash-field flex-1"
                  />
                  <button
                    type="button"
                    onClick={addCustomInterest}
                    disabled={!customInterest.trim()}
                    className="dash-btn dash-btn-secondary h-10 shrink-0 px-4 text-[12px]"
                  >
                    Add
                  </button>
                </div>
              </div>

              {selectedInterests.length > 0 && (
                <div className="flex items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-3.5 py-3 text-[12px] text-[var(--dash-text-secondary)]">
                  <span>
                    <strong className="dash-figure font-semibold text-[var(--dash-text-primary)]">
                      {selectedInterests.length}
                    </strong>{" "}
                    topic{selectedInterests.length > 1 ? "s" : ""} selected
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dash-success)]">
                    <Check className="h-3.5 w-3.5" />
                    Ready for topic discovery
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 4: CHANNELS                                      */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 4 && (
            <div className="flex flex-col gap-6">
              <StepHeading
                eyebrow="Publishing channels"
                title="Where should SOCIQ post?"
                description="Connect LinkedIn so SOCIQ knows where to publish your posts. Other channels are on the roadmap."
              />

              {accounts.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="dash-eyebrow">
                    Connected accounts ({accounts.length})
                  </span>
                  <div className="flex flex-col overflow-hidden rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)]">
                    {accounts.map((acc) => {
                      const pConfig = getPlatformConfig(acc.platform);
                      const connected =
                        acc.hasApiAuth ||
                        acc.authType === "oauth" ||
                        acc.status === "connected";
                      return (
                        <div
                          key={acc._id || acc.accountHandle}
                          className="flex items-center justify-between gap-3 border-b border-[var(--dash-divider)] px-3.5 py-3 text-[13px] last:border-b-0"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <PlatformChip platform={acc.platform} />
                            <span className="truncate font-semibold text-[var(--dash-text-primary)]">
                              {pConfig.displayName}
                            </span>
                            <span className="truncate font-[var(--font-geist-mono),monospace] text-[11.5px] text-[var(--dash-text-secondary)]">
                              {acc.accountHandle}
                            </span>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                            <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] font-[var(--font-geist-mono),monospace]">
                              {connected ? (
                                <span className="text-[var(--dash-success)]">Connected</span>
                              ) : (
                                <span className="text-[var(--dash-text-tertiary)]">
                                  Assisted profile
                                </span>
                              )}
                            </span>
                            {isPlatformComingSoon(acc.platform) && (
                              <span className="dash-chip dash-chip-plain text-[9px] font-semibold text-[var(--dash-text-secondary)]">
                                Coming Soon
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add Account Form */}
              <form
                onSubmit={handleConnectAccount}
                className="flex flex-col gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-4"
              >
                <span className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                  Connect a new channel
                </span>

                {accountConnectSuccess && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-[var(--dash-radius-sm)] border border-[var(--dash-success)]/35 bg-[var(--dash-success)]/[0.08] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--dash-success)]"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{accountConnectSuccess}</span>
                  </div>
                )}

                {accountConnectError && (
                  <div
                    role="alert"
                    className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-danger)]/35 bg-[var(--dash-danger)]/[0.08] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--dash-danger)]"
                  >
                    {accountConnectError}
                  </div>
                )}

                {/* Platform Selector — LinkedIn is the only active channel */}
                <div className="flex flex-wrap gap-2">
                  {ONBOARDING_PLATFORMS.map((p) => {
                    const cfg = getPlatformConfig(p);
                    const isSel = platform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPlatform(p)}
                        aria-pressed={isSel}
                        className={`flex items-center justify-center gap-2 rounded-[var(--dash-radius-md)] border px-2.5 py-2.5 text-[12px] font-medium transition-colors ${
                          isSel
                            ? "border-[var(--dash-accent)] bg-[var(--accent-soft)] text-[var(--dash-text-primary)]"
                            : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] text-[var(--dash-text-secondary)] hover:border-[var(--dash-divider-strong)] hover:text-[var(--dash-text-primary)]"
                        }`}
                      >
                        <PlatformChip platform={p} />
                        <span className="truncate">{cfg.displayName}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Planned channels: visible, never selectable or connectable */}
                <div className="flex flex-col gap-2" aria-label="Planned channels">
                  {COMING_SOON_PLATFORMS.map((p) => (
                    <PlatformAvailabilityNote key={p} platform={p} compact />
                  ))}
                </div>

                {/* Platform Input — LinkedIn only */}
                {platform === "linkedin" ? (
                  <div className="flex flex-col gap-3">
                    <div
                      className="flex flex-col gap-2.5 rounded-[var(--dash-radius-md)] border p-3.5"
                      style={{
                        borderColor: withAlpha(linkedinConfig.accentColor, 0.42),
                        backgroundColor: withAlpha(linkedinConfig.accentColor, 0.06),
                      }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex min-w-0 items-center gap-2 text-[12.5px] font-semibold text-[var(--dash-text-primary)]">
                          <PlatformChip platform="linkedin" />
                          <span className="truncate">Official LinkedIn publishing</span>
                        </span>
                        <span className="dash-chip dash-chip-plain shrink-0">OAuth 2.0</span>
                      </div>
                      <p className="text-[11.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                        Automated LinkedIn publishing requires official OAuth 2.0 authorization.
                        You can connect it now or configure it in Settings later.
                      </p>
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth redirect endpoint; next/link would prefetch it. */}
                      <a
                        href="/api/social-accounts/connect?platform=linkedin"
                        className="dash-btn dash-btn-secondary h-9 w-full text-[12px]"
                        style={{ borderColor: withAlpha(linkedinConfig.accentColor, 0.55) }}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>Authorize with LinkedIn</span>
                      </a>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      <label className="dash-label" htmlFor="onboarding-linkedin-reference">
                        Or save LinkedIn profile URL as reference context
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="onboarding-linkedin-reference"
                          type="url"
                          value={handle}
                          onChange={(e) => setHandle(e.target.value)}
                          placeholder="https://www.linkedin.com/in/yourprofile"
                          className="dash-field flex-1 font-[var(--font-geist-mono),monospace]"
                        />
                        <button
                          type="submit"
                          disabled={isConnectingAccount || !handle.trim()}
                          className="dash-btn dash-btn-secondary h-10 shrink-0 px-4 text-[12px]"
                        >
                          {isConnectingAccount ? (
                            <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" />
                          ) : (
                            <span>Save profile</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </form>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 5: CONTROL LEVEL                                 */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 5 && (
            <div className="flex flex-col gap-6">
              <StepHeading
                eyebrow="Control level"
                title="Choose how much control SOCIQ has"
                description="You can change this anytime from your dashboard with one click."
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Autonomous Mode */}
                <button
                  type="button"
                  onClick={() => setSelectedMode("autonomous")}
                  aria-pressed={selectedMode === "autonomous"}
                  className={`flex flex-col justify-between gap-5 rounded-[var(--dash-radius-lg)] border p-5 text-left transition-colors ${
                    selectedMode === "autonomous"
                      ? "border-[var(--dash-accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] hover:border-[var(--dash-divider-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="dash-chip dash-chip-plain border-[var(--dash-success)]/35 text-[var(--dash-success)]">
                      Recommended
                    </span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                        selectedMode === "autonomous"
                          ? "border-[var(--dash-accent)] bg-[var(--dash-accent)] text-white"
                          : "border-[var(--dash-divider-strong)]"
                      }`}
                      aria-hidden="true"
                    >
                      {selectedMode === "autonomous" && <Check className="h-3 w-3" />}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-[15.5px] font-semibold text-[var(--dash-text-primary)]">
                      Let SOCIQ handle it
                    </h3>
                    <p className="text-[12.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                      SOCIQ automatically looks for relevant topics, creates draft posts, and
                      prepares them for LinkedIn based on your settings.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 border-t border-[var(--dash-divider)] pt-3 text-[11px] font-semibold text-[var(--dash-success)]">
                    <Zap className="h-3.5 w-3.5 fill-current" />
                    <span>Autonomous background autopilot</span>
                  </div>
                </button>

                {/* Manual Mode */}
                <button
                  type="button"
                  onClick={() => setSelectedMode("manual")}
                  aria-pressed={selectedMode === "manual"}
                  className={`flex flex-col justify-between gap-5 rounded-[var(--dash-radius-lg)] border p-5 text-left transition-colors ${
                    selectedMode === "manual"
                      ? "border-[var(--dash-accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] hover:border-[var(--dash-divider-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="dash-chip dash-chip-plain border-[var(--dash-warning)]/35 text-[var(--dash-warning)]">
                      Manual control
                    </span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                        selectedMode === "manual"
                          ? "border-[var(--dash-accent)] bg-[var(--dash-accent)] text-white"
                          : "border-[var(--dash-divider-strong)]"
                      }`}
                      aria-hidden="true"
                    >
                      {selectedMode === "manual" && <Check className="h-3 w-3" />}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-[15.5px] font-semibold text-[var(--dash-text-primary)]">
                      I&apos;ll stay in control
                    </h3>
                    <p className="text-[12.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                      SOCIQ is on standby. It can find ideas and help write posts, but only
                      runs when you ask it to.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 border-t border-[var(--dash-divider)] pt-3 text-[11px] font-semibold text-[var(--dash-warning)]">
                    <Sliders className="h-3.5 w-3.5" />
                    <span>On-demand creator workflow</span>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* STEP 6: READY                                         */}
          {/* ═══════════════════════════════════════════════════════ */}
          {step === 6 && (
            <div className="flex flex-col gap-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-[var(--dash-radius-lg)] border border-[var(--dash-success)]/30 bg-[var(--dash-success)]/[0.09] text-[var(--dash-success)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <div className="flex flex-col gap-2.5">
                <span className="dash-eyebrow">Setup complete</span>
                <h2 className="dash-display text-[clamp(1.7rem,3.4vw,2.2rem)] text-[var(--dash-text-primary)]">
                  You&apos;re ready.
                </h2>
                <p className="max-w-[52ch] text-[14px] leading-[1.6] text-[var(--dash-text-secondary)]">
                  SOCIQ is configured and will look for topics that fit your interests.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-4 text-[13px]">
                <div className="flex items-center justify-between gap-4 text-[var(--dash-text-secondary)]">
                  <span>Persona</span>
                  <strong className="truncate text-[var(--dash-text-primary)]">{personaName}</strong>
                </div>
                <div className="flex items-center justify-between gap-4 text-[var(--dash-text-secondary)]">
                  <span>Interests</span>
                  <strong className="truncate text-[var(--dash-text-primary)]">
                    {selectedInterests.slice(0, 3).join(", ")}
                    {selectedInterests.length > 3 ? ` +${selectedInterests.length - 3}` : ""}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-4 text-[var(--dash-text-secondary)]">
                  <span>Mode</span>
                  <span className="font-[var(--font-geist-mono),monospace] text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--dash-success)]">
                    {selectedMode === "autonomous" ? "Autonomous autopilot" : "Manual standby"}
                  </span>
                </div>
              </div>

              <label className="flex cursor-pointer select-none items-center gap-2.5 text-[13px] text-[var(--dash-text-secondary)]">
                <input
                  type="checkbox"
                  checked={triggerInitialScan}
                  onChange={(e) => setTriggerInitialScan(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--dash-divider-strong)] accent-[var(--dash-accent)]"
                />
                <span>Find my first topics immediately on dashboard arrival</span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 1 ? (
          <footer className="flex shrink-0 flex-col-reverse items-center justify-between gap-3 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-6 py-4 sm:flex-row sm:px-8">
            <button
              type="button"
              onClick={handleSkipToDashboard}
              className="dash-btn dash-btn-quiet"
            >
              I&apos;ll explore first
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="dash-btn dash-btn-primary h-11 w-full px-6 sm:w-auto"
            >
              <span>Get started</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </footer>
        ) : step === 6 ? (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-6 py-4 sm:px-8">
            <button
              type="button"
              onClick={() => setStep(5)}
              className="dash-btn dash-btn-quiet inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={handleFinish}
              className="dash-btn dash-btn-primary h-11 px-6"
            >
              <span>Go to my dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </footer>
        ) : (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-6 py-4 sm:px-8">
            <button
              type="button"
              onClick={() => setStep((step - 1) as Step)}
              className="dash-btn dash-btn-quiet inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-3">
              {step === 4 && accounts.length === 0 && (
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="dash-btn dash-btn-quiet"
                >
                  Connect later
                </button>
              )}
              <button
                type="button"
                onClick={handleContinue}
                disabled={continueDisabled}
                className="dash-btn dash-btn-primary h-10 px-5"
              >
                {isSavingStep ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}

/** The shared heading for a wizard step. */
function StepHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="dash-eyebrow">{eyebrow}</p>
      <h2 className="dash-display text-[clamp(1.5rem,3vw,1.9rem)] text-[var(--dash-text-primary)]">
        {title}
      </h2>
      <p className="max-w-[54ch] text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
        {description}
      </p>
    </div>
  );
}
