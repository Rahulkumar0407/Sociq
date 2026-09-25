"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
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
  ShieldCheck,
  Compass,
} from "lucide-react";
import type { IPersona, ISocialAccount, SocialPlatform, IWorkspaceInterest } from "@/lib/types";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { connectSocialAccount } from "@/lib/dashboard/service";
import SociqLogo from "@/app/components/ui/SociqLogo";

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
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);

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
  const [platform, setPlatform] = useState<SocialPlatform>("x");
  const [handle, setHandle] = useState("");
  const [isConnectingAccount, setIsConnectingAccount] = useState(false);
  const [accountConnectError, setAccountConnectError] = useState<string | null>(null);
  const [accountConnectSuccess, setAccountConnectSuccess] = useState<string | null>(null);

  // Step 5: Mode state
  const [selectedMode, setSelectedMode] = useState<WorkspaceMode>(initialMode || "autonomous");

  // Step 6: Trigger initial scan
  const [triggerInitialScan, setTriggerInitialScan] = useState(true);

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
      await fetch("/api/persona", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: personaName.trim() || userName || "Creator",
          bio: bio.trim(),
          linkedinProfileUrl: linkedinProfileUrl.trim() || undefined,
        }),
      });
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
      await fetch("/api/persona", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expertise: selectedInterests,
        }),
      });

      // Save as workspace interests (first 5)
      for (const keyword of selectedInterests.slice(0, 5)) {
        await fetch("/api/persona/interests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keyword, sourceType: "all" }),
        }).catch(() => {
          // ignore duplicate errors
        });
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
        setAccountConnectSuccess("Saved LinkedIn profile reference for your persona context. Official publishing is connected via OAuth in Settings.");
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
  const handleFinish = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("sociq_onboarding_completed", "true");
    }
    onComplete({ triggerScan: triggerInitialScan });
    onClose();
  };

  const handleSkipToDashboard = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("sociq_onboarding_completed", "true");
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md motion-safe:animate-[fadeIn_0.2s_ease-out]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
    >
      <div
        className="relative w-full max-w-xl bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)] border border-[var(--dash-divider)] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Progress Bar */}
        <div className="w-full bg-black/5 dark:bg-white/5 h-1.5 shrink-0">
          <div
            className="bg-[var(--accent)] h-full transition-all duration-300 rounded-r-full"
            style={{ width: `${(step / 6) * 100}%` }}
          />
        </div>

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-[var(--dash-divider)] shrink-0">
          <div className="flex items-center gap-2.5">
            <SociqLogo variant="mark" size="sm" />
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)]">
              Quick Setup · Step {step} of 6
            </span>
          </div>

          <button
            type="button"
            onClick={handleSkipToDashboard}
            className="text-[12px] font-medium text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] transition-colors"
          >
            Skip to Dashboard
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 sm:p-8 flex flex-col gap-6 dash-scroll">
          {/* Error Banner */}
          {stepError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[13px] flex items-center justify-between">
              <span>{stepError}</span>
              <button
                type="button"
                onClick={() => setStepError(null)}
                className="text-rose-500 hover:opacity-80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 1: WELCOME */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 1 && (
            <div className="flex flex-col gap-6 text-center py-4 sm:py-6">
              <div className="w-16 h-16 rounded-3xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto mb-2 border border-[var(--accent)]/20 shadow-lg shadow-[var(--accent)]/10">
                <Sparkles className="w-8 h-8" />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.2em] text-[var(--accent)] uppercase">
                  Welcome to SOCIQ
                </span>
                <h2
                  id="onboarding-modal-title"
                  className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]"
                >
                  Meet your social AI.
                </h2>
                <p className="text-[14px] sm:text-[15px] text-[var(--dash-text-secondary)] leading-relaxed max-w-md mx-auto">
                  SOCIQ watches for things worth talking about, helps turn them into posts, and can publish them for you.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-left flex flex-col gap-2 text-[13px] text-[var(--dash-text-secondary)] max-w-md mx-auto">
                <div className="flex items-center gap-2.5 font-medium text-[var(--dash-text-primary)]">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Setup takes only ~2 minutes</span>
                </div>
                <div className="flex items-center gap-2.5 font-medium text-[var(--dash-text-primary)]">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Tailored completely to what you talk about</span>
                </div>
                <div className="flex items-center gap-2.5 font-medium text-[var(--dash-text-primary)]">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>You choose how much control SOCIQ has</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full bg-[var(--accent)] text-white text-[14px] font-semibold hover:opacity-90 transition-all shadow-md shadow-[var(--accent)]/20 active:scale-[0.98]"
                >
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSkipToDashboard}
                  className="w-full sm:w-auto px-6 py-3.5 rounded-full text-[13px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  I&apos;ll explore first
                </button>
              </div>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 2: PERSONA SETUP */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 2 && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.15em] text-[var(--accent)] uppercase">
                  Persona Setup
                </span>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--dash-text-primary)]">
                  Who is SOCIQ writing for?
                </h2>
                <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                  SOCIQ uses this to write posts in your authentic voice and point of view.
                </p>
              </div>

              <div className="flex flex-col gap-5">
                {/* Persona Name */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                    What should SOCIQ call your persona?
                  </label>
                  <input
                    type="text"
                    value={personaName}
                    onChange={(e) => setPersonaName(e.target.value)}
                    placeholder="e.g. Rahul Kumar or TechAuthority"
                    className="px-4 py-3 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[14px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                    required
                  />
                </div>

                {/* Bio / About */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                    Tell SOCIQ a little about yourself
                  </label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    rows={3}
                    placeholder="e.g. Software engineer building web apps and AI tools. Interested in clean code, productivity, and modern dev stacks."
                    className="px-4 py-3 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors leading-relaxed"
                  />
                </div>

                {/* LinkedIn Profile URL (Reference Context Only) */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                      LinkedIn Profile URL (Optional Reference)
                    </label>
                    <span className="text-[10px] text-[var(--dash-text-tertiary)]">Reference context only</span>
                  </div>
                  <input
                    type="url"
                    value={linkedinProfileUrl}
                    onChange={(e) => setLinkedinProfileUrl(e.target.value)}
                    placeholder="e.g. https://www.linkedin.com/in/yourprofile"
                    className="px-4 py-3 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                  />
                  <span className="text-[11px] text-[var(--dash-text-tertiary)] leading-normal">
                    Stored as reference background for your persona style. To enable automated publishing, connect via OAuth in Settings.
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)]">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleSavePersonaStep}
                  disabled={isSavingStep || !personaName.trim()}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all disabled:opacity-40"
                >
                  {isSavingStep ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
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
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 3: WHAT DO YOU TALK ABOUT? (INTERESTS) */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 3 && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.15em] text-[var(--accent)] uppercase">
                  Your Topics
                </span>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--dash-text-primary)]">
                  What do you usually talk about?
                </h2>
                <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                  SOCIQ uses this to find topics that are relevant to you and ignore the rest.
                </p>
              </div>

              {/* Topic Chips */}
              <div className="flex flex-wrap gap-2 pt-1">
                {POPULAR_INTERESTS.map((interest) => {
                  const isSelected = selectedInterests.includes(interest);
                  return (
                    <button
                      key={interest}
                      type="button"
                      onClick={() => toggleInterest(interest)}
                      className={`px-3.5 py-2 rounded-xl text-[12px] font-medium transition-all flex items-center gap-1.5 ${
                        isSelected
                          ? "bg-[var(--accent)] text-white shadow-xs"
                          : "bg-black/[0.03] dark:bg-white/[0.04] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] border border-[var(--dash-divider)]"
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      <span>{interest}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Interest Input */}
              <div className="flex flex-col gap-2 pt-2">
                <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Add custom topic or keyword
                </label>
                <div className="flex items-center gap-2">
                  <input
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
                    className="flex-1 px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={addCustomInterest}
                    disabled={!customInterest.trim()}
                    className="px-4 py-2 rounded-xl bg-black/5 dark:bg-white/10 hover:bg-[var(--accent)] hover:text-white text-[12px] font-semibold text-[var(--dash-text-primary)] transition-colors disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Selected Summary */}
              {selectedInterests.length > 0 && (
                <div className="p-3 rounded-xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[12px] text-[var(--dash-text-secondary)] flex items-center justify-between">
                  <span>
                    <strong>{selectedInterests.length}</strong> topic{selectedInterests.length > 1 ? "s" : ""} selected
                  </span>
                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-emerald-600 dark:text-emerald-400 font-semibold">
                    Ready for topic discovery
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)]">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveInterestsStep}
                  disabled={isSavingStep || selectedInterests.length === 0}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all disabled:opacity-40"
                >
                  {isSavingStep ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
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
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 4: CONNECT SOCIAL ACCOUNT */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 4 && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.15em] text-[var(--accent)] uppercase">
                  Publishing Channels
                </span>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--dash-text-primary)]">
                  Where should SOCIQ post?
                </h2>
                <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                  Connect a social account so SOCIQ knows where to publish your posts.
                </p>
              </div>

              {/* Already Connected Accounts (if any) */}
              {accounts.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                    Connected Accounts ({accounts.length})
                  </span>
                  <div className="flex flex-col divide-y divide-[var(--dash-divider)] border border-[var(--dash-divider)] rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] overflow-hidden">
                    {accounts.map((acc) => {
                      const pConfig = getPlatformConfig(acc.platform);
                      return (
                        <div
                          key={acc._id || acc.accountHandle}
                          className="p-3.5 flex items-center justify-between gap-3 text-[13px]"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                acc.hasApiAuth || acc.authType === "oauth" || acc.status === "connected"
                                  ? "bg-emerald-500"
                                  : "bg-amber-500"
                              }`}
                            />
                            <span className="font-semibold">{pConfig.displayName}</span>
                            <span className="font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)]">
                              {acc.accountHandle}
                            </span>
                          </div>
                          <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-semibold">
                            {acc.hasApiAuth || acc.authType === "oauth" || acc.status === "connected" ? (
                              <span className="text-emerald-600 dark:text-emerald-400">Connected</span>
                            ) : (
                              <span className="text-[var(--dash-text-tertiary)]">Assisted Profile</span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add Account Form */}
              <form onSubmit={handleConnectAccount} className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] flex flex-col gap-4">
                <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">
                  Connect a new channel
                </span>

                {accountConnectSuccess && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[12px] flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{accountConnectSuccess}</span>
                  </div>
                )}

                {accountConnectError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[12px]">
                    {accountConnectError}
                  </div>
                )}

                {/* Platform Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(["x", "linkedin", "threads", "instagram"] as SocialPlatform[]).map((p) => {
                    const cfg = getPlatformConfig(p);
                    const isSel = platform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPlatform(p)}
                        className={`p-2.5 rounded-xl text-[12px] font-medium border flex items-center justify-center gap-1.5 transition-all ${
                          isSel
                            ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)] font-semibold"
                            : "border-[var(--dash-divider)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                        }`}
                      >
                        <span>{cfg.displayName}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Platform Input */}
                {platform === "linkedin" ? (
                  <div className="flex flex-col gap-3">
                    <div className="p-3.5 rounded-xl bg-[#0A66C2]/10 border border-[#0A66C2]/30 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-[#0A66C2] dark:text-[#70B5F9]">
                          Official LinkedIn Publishing
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#0A66C2]/20 text-[#0A66C2] dark:text-[#70B5F9] font-[var(--font-geist-mono),monospace]">
                          OAUTH 2.0
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--dash-text-secondary)] leading-relaxed">
                        Automated LinkedIn publishing requires official OAuth 2.0 authorization. You can connect it now or configure it in Settings later.
                      </p>
                      <a
                        href="/api/social-accounts/connect?platform=linkedin"
                        className="mt-1 w-full py-2 px-3 rounded-lg bg-[#0A66C2] hover:bg-[#004182] text-white text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>Authorize with LinkedIn</span>
                      </a>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      <label className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase font-semibold">
                        Or save LinkedIn Profile URL as reference context:
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={handle}
                          onChange={(e) => setHandle(e.target.value)}
                          placeholder="https://www.linkedin.com/in/yourprofile"
                          className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-[var(--font-geist-mono),monospace]"
                        />
                        <button
                          type="submit"
                          disabled={isConnectingAccount || !handle.trim()}
                          className="px-4 py-2.5 rounded-xl bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-all disabled:opacity-40 shrink-0"
                        >
                          {isConnectingAccount ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>Save Profile</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder={`e.g. @your_${platform}_handle`}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-[var(--font-geist-mono),monospace]"
                    />
                    <button
                      type="submit"
                      disabled={isConnectingAccount || !handle.trim()}
                      className="px-4 py-2.5 rounded-xl bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-all disabled:opacity-40 shrink-0"
                    >
                      {isConnectingAccount ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>Connect</span>
                      )}
                    </button>
                  </div>
                )}
              </form>

              <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)]">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <div className="flex items-center gap-3">
                  {accounts.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setStep(5)}
                      className="text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                    >
                      Connect later
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 5: AUTONOMOUS VS MANUAL MODE */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 5 && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.15em] text-[var(--accent)] uppercase">
                  Control Level
                </span>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--dash-text-primary)]">
                  Choose how much control SOCIQ has
                </h2>
                <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                  You can change this anytime from your dashboard with one click.
                </p>
              </div>

              {/* Mode Options Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Autonomous Mode */}
                <button
                  type="button"
                  onClick={() => setSelectedMode("autonomous")}
                  className={`p-5 rounded-3xl border text-left flex flex-col justify-between gap-4 transition-all relative overflow-hidden ${
                    selectedMode === "autonomous"
                      ? "border-[var(--accent)] bg-[var(--accent)]/[0.04] shadow-md shadow-[var(--accent)]/10 ring-2 ring-[var(--accent)]/30"
                      : "border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02] hover:border-black/20 dark:hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-[var(--font-geist-mono),monospace] font-bold uppercase">
                      Recommended
                    </span>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        selectedMode === "autonomous"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--dash-divider)]"
                      }`}
                    >
                      {selectedMode === "autonomous" && <Check className="w-3 h-3" />}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-[16px] font-semibold text-[var(--dash-text-primary)]">
                      Let SOCIQ handle it
                    </h3>
                    <p className="text-[12px] text-[var(--dash-text-secondary)] leading-relaxed">
                      SOCIQ automatically looks for relevant topics, creates draft posts, and prepares them for your channels based on your settings.
                    </p>
                  </div>

                  <div className="pt-2 text-[11px] font-[var(--font-geist-mono),monospace] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    <span>Autonomous background autopilot</span>
                  </div>
                </button>

                {/* Manual Mode */}
                <button
                  type="button"
                  onClick={() => setSelectedMode("manual")}
                  className={`p-5 rounded-3xl border text-left flex flex-col justify-between gap-4 transition-all relative overflow-hidden ${
                    selectedMode === "manual"
                      ? "border-[var(--accent)] bg-[var(--accent)]/[0.04] shadow-md shadow-[var(--accent)]/10 ring-2 ring-[var(--accent)]/30"
                      : "border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02] hover:border-black/20 dark:hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10px] font-[var(--font-geist-mono),monospace] font-bold uppercase">
                      Manual Control
                    </span>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        selectedMode === "manual"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--dash-divider)]"
                      }`}
                    >
                      {selectedMode === "manual" && <Check className="w-3 h-3" />}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-[16px] font-semibold text-[var(--dash-text-primary)]">
                      I&apos;ll stay in control
                    </h3>
                    <p className="text-[12px] text-[var(--dash-text-secondary)] leading-relaxed">
                      SOCIQ is on standby. It can find ideas and help write posts, but only runs when you ask it to.
                    </p>
                  </div>

                  <div className="pt-2 text-[11px] font-[var(--font-geist-mono),monospace] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" />
                    <span>On-demand creator workflow</span>
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)]">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveModeStep}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* STEP 6: READY CONFIRMATION */}
          {/* ═════════════════════════════════════════════════════════ */}
          {step === 6 && (
            <div className="flex flex-col gap-6 text-center py-4 sm:py-6">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-2 border border-emerald-500/20 shadow-lg shadow-emerald-500/10">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.2em] text-emerald-600 dark:text-emerald-400 uppercase">
                  Setup Complete
                </span>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
                  You&apos;re ready.
                </h2>
                <p className="text-[14px] sm:text-[15px] text-[var(--dash-text-secondary)] leading-relaxed max-w-md mx-auto">
                  SOCIQ is configured and will look for topics that fit your interests.
                </p>
              </div>

              {/* Setup Summary Pill */}
              <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-left flex flex-col gap-2.5 text-[13px] max-w-md mx-auto">
                <div className="flex items-center justify-between text-[var(--dash-text-secondary)]">
                  <span>Persona:</span>
                  <strong className="text-[var(--dash-text-primary)]">{personaName}</strong>
                </div>
                <div className="flex items-center justify-between text-[var(--dash-text-secondary)]">
                  <span>Interests:</span>
                  <strong className="text-[var(--dash-text-primary)]">
                    {selectedInterests.slice(0, 3).join(", ")}
                    {selectedInterests.length > 3 ? ` +${selectedInterests.length - 3}` : ""}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-[var(--dash-text-secondary)]">
                  <span>Mode:</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 uppercase font-[var(--font-geist-mono),monospace] text-[11px]">
                    {selectedMode === "autonomous" ? "Autonomous Autopilot" : "Manual Standby"}
                  </span>
                </div>
              </div>

              {/* Trigger initial scan toggle */}
              <label className="flex items-center justify-center gap-2.5 text-[13px] text-[var(--dash-text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={triggerInitialScan}
                  onChange={(e) => setTriggerInitialScan(e.target.checked)}
                  className="rounded border-[var(--dash-divider)] text-[var(--accent)] focus:ring-[var(--accent)] w-4 h-4"
                />
                <span>Find my first topics immediately on dashboard arrival</span>
              </label>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[14px] font-semibold hover:opacity-90 transition-all shadow-md active:scale-[0.98]"
                >
                  <span>Go to my dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
