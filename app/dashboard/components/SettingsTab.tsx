"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, X, Check, Sparkles, Loader2, Radio, AlertTriangle, RotateCcw } from "lucide-react";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import type { StatusView } from "@/app/types";
import type { IPersona, IWorkspaceInterest, ISocialAccount, IAutomationStats } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { timeAgo } from "@/app/components/format";
import FadeIn from "./FadeIn";
import SocialAccountsModal from "./SocialAccountsModal";
import StoryBankSection from "./StoryBankSection";
import { disconnectSocialAccount } from "@/lib/dashboard/service";

interface SettingsTabProps {
  userName: string;
  userEmail: string;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  status: StatusView | null;
  onOpenOnboarding?: () => void;
}

const TONE_OPTIONS = [
  "Analytical",
  "Conversational",
  "Direct",
  "Educational",
  "Bold",
  "Professional",
];

const STYLE_OPTIONS = [
  "Editorial",
  "Short & punchy",
  "Detailed & technical",
  "Story-driven",
  "Educational breakdown",
];

export default function SettingsTab({
  userName,
  userEmail,
  mode,
  onModeChange,
  status,
  onOpenOnboarding,
}: SettingsTabProps) {
  // Persona State
  const [persona, setPersona] = useState<IPersona | null>(null);
  const [name, setName] = useState(userName || "Creator");
  const [bio, setBio] = useState("");
  const [linkedinProfileUrl, setLinkedinProfileUrl] = useState("");
  const [expertise, setExpertise] = useState<string[]>([]);
  const [expertiseInput, setExpertiseInput] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [tone, setTone] = useState("Analytical");
  const [writingStyle, setWritingStyle] = useState("Editorial");
  const [rules, setRules] = useState<string[]>([]);
  const [ruleInput, setRuleInput] = useState("");

  // Interests State
  const [interests, setInterests] = useState<IWorkspaceInterest[]>([]);
  const [newInterestInput, setNewInterestInput] = useState("");
  const [isAddingInterest, setIsAddingInterest] = useState(false);

  // Social Accounts & Integration State
  const [socialAccounts, setSocialAccounts] = useState<import("@/lib/types").ISocialAccount[]>([]);
  const [integrations, setIntegrations] = useState<{ linkedin?: { configured: boolean } }>({});
  const [isAccountsModalOpen, setIsAccountsModalOpen] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  // Status & Feedback States
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const searchParams = useSearchParams();

  // Watch for OAuth return query parameters (errors or success)
  useEffect(() => {
    if (!searchParams) return;
    const oauthError = searchParams.get("oauth_error");
    const connectedParam = searchParams.get("connected");

    if (oauthError) {
      setErrorMessage(oauthError);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("oauth_error");
        window.history.replaceState({}, "", url.toString());
      }
    } else if (connectedParam === "linkedin") {
      setSaveSuccess(true);
      reloadData();
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("connected");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, [searchParams]);

  // Automation Engine State
  const [automationStats, setAutomationStats] = useState<IAutomationStats | null>(null);
  const [isRetryingJobs, setIsRetryingJobs] = useState(false);
  const [showErrorDetails, setShowErrorDetails] = useState(false);

  // Fetch automation stats
  const reloadAutomationStats = async () => {
    try {
      const res = await fetch("/api/automation/status");
      const data = await res.json();
      if (data.success && data.stats) {
        setAutomationStats(data.stats);
      }
    } catch {
      // Fallback
    }
  };

  const handleModeToggle = async (newMode: WorkspaceMode) => {
    onModeChange(newMode);
    try {
      await fetch("/api/automation/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: newMode }),
      });
      await reloadAutomationStats();
    } catch {
      // Non-blocking
    }
  };

  const handleRetryJobs = async () => {
    setIsRetryingJobs(true);
    try {
      await fetch("/api/automation/trigger", { method: "POST" });
      await reloadAutomationStats();
    } finally {
      setIsRetryingJobs(false);
    }
  };

  // ─── Fetch Persona, Interests & Accounts ─────────────────
  const reloadData = async () => {
    try {
      setErrorMessage(null);
      const [personaRes, interestsRes, accountsRes] = await Promise.all([
        fetch("/api/persona").then((r) => r.json()),
        fetch("/api/persona/interests").then((r) => r.json()),
        fetch("/api/social-accounts").then((r) => r.json()).catch(() => ({ success: false })),
      ]);

      if (personaRes.success && personaRes.persona) {
        const p: IPersona = personaRes.persona;
        setPersona(p);
        setName(p.name || userName || "Creator");
        setBio(p.bio || "");
        if (p.linkedinProfileUrl) setLinkedinProfileUrl(p.linkedinProfileUrl);
        setExpertise(p.expertise || []);
        setTargetAudience(p.targetAudience || "");
        setTone(p.tone || "Analytical");
        setWritingStyle(p.writingStyle || "Editorial");
        setRules(p.rules || []);
      }

      if (interestsRes.success && Array.isArray(interestsRes.interests)) {
        setInterests(interestsRes.interests);
      }

      if (accountsRes.success && Array.isArray(accountsRes.accounts)) {
        setSocialAccounts(accountsRes.accounts);
      }
      if (accountsRes.integrations) {
        setIntegrations(accountsRes.integrations);
      }
    } catch {
      setErrorMessage("Failed to load settings.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    reloadData();
    reloadAutomationStats();
  }, [userName]);

  // Disconnect social account handler
  const handleDisconnectAccount = async (id: string) => {
    if (!id || disconnectingId) return;
    try {
      setDisconnectingId(id);
      const res = await disconnectSocialAccount(id);
      if (res.success) {
        reloadData();
      }
    } catch (err) {
      console.error("Failed to disconnect account:", err);
    } finally {
      setDisconnectingId(null);
    }
  };

  // ─── Save Persona ─────────────────────────────────────────
  const handleSavePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    try {
      setIsSaving(true);
      setErrorMessage(null);
      setSaveSuccess(false);

      const payload = {
        name: name.trim() || "Creator",
        bio: bio.trim(),
        linkedinProfileUrl: linkedinProfileUrl.trim() || undefined,
        expertise,
        targetAudience: targetAudience.trim(),
        tone,
        writingStyle,
        rules,
      };

      const res = await fetch("/api/persona", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save persona.");
      }

      setPersona(data.persona);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  // ─── Expertise Tags ───────────────────────────────────────
  const addExpertiseTag = () => {
    const trimmed = expertiseInput.trim();
    if (trimmed && !expertise.includes(trimmed)) {
      setExpertise([...expertise, trimmed]);
      setExpertiseInput("");
    }
  };

  const removeExpertiseTag = (tag: string) => {
    setExpertise(expertise.filter((t) => t !== tag));
  };

  // ─── Rules Management ─────────────────────────────────────
  const addRule = () => {
    const trimmed = ruleInput.trim();
    if (trimmed && !rules.includes(trimmed)) {
      setRules([...rules, trimmed]);
      setRuleInput("");
    }
  };

  const removeRule = (rule: string) => {
    setRules(rules.filter((r) => r !== rule));
  };

  // ─── Interests Management ─────────────────────────────────
  const handleAddInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newInterestInput.trim();
    if (!trimmed || isAddingInterest) return;

    try {
      setIsAddingInterest(true);
      setErrorMessage(null);

      const res = await fetch("/api/persona/interests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: trimmed }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to add interest.");
      }

      setInterests([data.interest, ...interests]);
      setNewInterestInput("");
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setIsAddingInterest(false);
    }
  };

  const handleRemoveInterest = async (id?: string) => {
    if (!id) return;
    try {
      const res = await fetch(`/api/persona/interests/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        setInterests(interests.filter((i) => i._id !== id));
      }
    } catch (err) {
      setErrorMessage("Failed to remove interest.");
    }
  };

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-center gap-3">
        <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" />
        <p className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider">
          Loading workspace persona…
        </p>
      </div>
    );
  }

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-12 max-w-2xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
              Workspace Settings
            </h2>
            <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
              Configure your persona, what you talk about, brand voice, and connected channels.
            </p>
          </div>

          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--dash-divider)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[12px] font-semibold text-[var(--dash-text-secondary)] transition-colors shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Reopen Setup Guide</span>
            </button>
          )}
        </div>

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[13px] flex items-center justify-between">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-500 hover:opacity-80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ─── 1. Brand Persona & Voice ────────────────────────── */}
        <form onSubmit={handleSavePersona} className="flex flex-col gap-6">
          <div className="flex items-center justify-between border-b border-[var(--dash-divider)] pb-2">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                Creator Persona & Voice
              </h3>
              <p className="text-[12px] text-[var(--dash-text-secondary)]">
                The autonomous AI engine uses these attributes to evaluate and synthesize content.
              </p>
            </div>
            {saveSuccess && (
              <span className="inline-flex items-center gap-1 text-[11px] font-[var(--font-geist-mono),monospace] text-emerald-600 dark:text-emerald-400 font-semibold motion-safe:animate-[fadeInUp_0.2s_ease-out]">
                <Check className="w-3.5 h-3.5" />
                <span>Saved to database</span>
              </span>
            )}
          </div>

          <div className="flex flex-col gap-5">
            {/* Name */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Persona Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rahul Kumar or TechAuthority"
                className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                required
              />
            </div>

            {/* Bio */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Bio / Identity Context
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="e.g. Autonomous systems architect & AI infrastructure engineer focused on runtime efficiency."
                className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] resize-none transition-colors"
              />
            </div>

            {/* Target Audience */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Target Audience
              </label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="e.g. AI engineers, systems architects, technical founders"
                className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
              />
            </div>

            {/* LinkedIn Profile Reference */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  LinkedIn Profile Reference (Optional)
                </label>
                <span className="text-[10px] text-[var(--dash-text-tertiary)]">Reference context only</span>
              </div>
              <input
                type="url"
                value={linkedinProfileUrl}
                onChange={(e) => setLinkedinProfileUrl(e.target.value)}
                placeholder="e.g. https://www.linkedin.com/in/yourprofile"
                className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
              />
              <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                Used to guide persona voice & expertise. To publish automatically to LinkedIn, connect your account below under Channels.
              </span>
            </div>

            {/* Tone & Writing Style Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Editorial Tone
                </label>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t} value={t} className="bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)]">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Writing Style
                </label>
                <select
                  value={writingStyle}
                  onChange={(e) => setWritingStyle(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                >
                  {STYLE_OPTIONS.map((s) => (
                    <option key={s} value={s} className="bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)]">
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Expertise Tags */}
            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Domain Expertise
              </label>
              <div className="flex flex-wrap gap-2">
                {expertise.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent)]/[0.08] text-[var(--accent)] border border-[var(--accent)]/20 text-[12px] font-medium"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeExpertiseTag(tag)}
                      className="hover:opacity-75 focus:outline-hidden"
                      aria-label={`Remove ${tag}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  value={expertiseInput}
                  onChange={(e) => setExpertiseInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addExpertiseTag();
                    }
                  }}
                  placeholder="Add expertise area (e.g. Distributed Systems)..."
                  className="flex-1 px-3.5 py-1.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                />
                <button
                  type="button"
                  onClick={addExpertiseTag}
                  className="px-3.5 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[12px] font-medium hover:bg-black/[0.08] transition-colors"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Content Rules & Constraints */}
            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Content Rules & Constraints
              </label>
              <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
                {rules.map((rule) => (
                  <div
                    key={rule}
                    className="flex items-center justify-between py-2 px-1 text-[13px] text-[var(--dash-text-primary)]"
                  >
                    <span>• {rule}</span>
                    <button
                      type="button"
                      onClick={() => removeRule(rule)}
                      className="text-[var(--dash-text-tertiary)] hover:text-rose-500 transition-colors p-1"
                      aria-label={`Remove rule: ${rule}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  value={ruleInput}
                  onChange={(e) => setRuleInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRule();
                    }
                  }}
                  placeholder="e.g. Never use exaggerated buzzwords like 'revolutionary'..."
                  className="flex-1 px-3.5 py-1.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
                />
                <button
                  type="button"
                  onClick={addRule}
                  className="px-3.5 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[12px] font-medium hover:bg-black/[0.08] transition-colors"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[13px] font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Save Persona</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* ─── 2. Workspace Interests ──────────────────────────── */}
        <section className="flex flex-col gap-4 pt-6 border-t border-[var(--dash-divider)]">
          <div className="flex flex-col gap-1">
            <h3 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
              Radar Target Interests
            </h3>
            <p className="text-[12px] text-[var(--dash-text-secondary)]">
              What topics and keywords should SOCIQ monitor across external discovery feeds?
            </p>
          </div>

          <form onSubmit={handleAddInterest} className="flex items-center gap-2">
            <input
              type="text"
              value={newInterestInput}
              onChange={(e) => setNewInterestInput(e.target.value)}
              placeholder="Add interest keyword (e.g. LLM routing, WebGPU, Agentic workflows)..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
            />
            <button
              type="submit"
              disabled={isAddingInterest || !newInterestInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[var(--accent)] hover:text-white text-[12px] font-semibold font-[var(--font-geist-mono),monospace] transition-all disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAddingInterest ? "Adding…" : "Add"}</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-2 pt-2">
            {interests.length > 0 ? (
              interests.map((item) => (
                <span
                  key={item._id || item.keyword}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02] text-[12px] font-medium text-[var(--dash-text-primary)]"
                >
                  <span>{item.keyword}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveInterest(item._id)}
                    className="text-[var(--dash-text-tertiary)] hover:text-rose-500 transition-colors"
                    aria-label={`Remove interest: ${item.keyword}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))
            ) : (
              <p className="text-[12px] text-[var(--dash-text-tertiary)] italic">
                No custom interests added yet. Default discovery radar is active.
              </p>
            )}
          </div>
        </section>

        {/* ─── 3. Story Bank ───────────────────────────────── */}
        <StoryBankSection />

        {/* ─── 4. Connected Social Accounts ────────────────────── */}
        <section className="flex flex-col gap-4 pt-6 border-t border-[var(--dash-divider)]">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-1">
              <h3 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                Connected Channels & Publishing Accounts
              </h3>
              <p className="text-[12px] text-[var(--dash-text-secondary)]">
                Manage which platforms SOCIQ targets for scheduled autonomous and assisted publishing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAccountsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-opacity"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Manage Channels</span>
            </button>
          </div>

          {/* Dedicated LinkedIn Channel Card */}
          {(() => {
            const linkedinAccount = socialAccounts.find((acc) => acc.platform === "linkedin");
            const isLinkedInConf = integrations.linkedin?.configured ?? false;

            return (
              <div className="p-5 rounded-2xl border bg-black/[0.015] dark:bg-white/[0.02] border-[var(--dash-divider)] flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#0A66C2]/15 text-[#0A66C2] dark:text-[#70B5F9] font-bold flex items-center justify-center text-[13px] shrink-0 font-[var(--font-geist-mono),monospace]">
                      in
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-bold text-[var(--dash-text-primary)] tracking-wide">
                          LINKEDIN
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#0A66C2]/15 text-[#0A66C2] dark:text-[#70B5F9] font-[var(--font-geist-mono),monospace]">
                          OFFICIAL OAUTH 2.0
                        </span>
                      </div>
                      <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                        Official Community Management API publishing (w_member_social)
                      </span>
                    </div>
                  </div>

                  <div>
                    {!linkedinAccount || !linkedinAccount.hasApiAuth ? (
                      <span className="px-2.5 py-1 rounded-full bg-black/5 dark:bg-white/5 border border-[var(--dash-divider)] text-[11px] font-medium text-[var(--dash-text-secondary)] font-[var(--font-geist-mono),monospace]">
                        {!isLinkedInConf ? "Not configured" : "Not connected"}
                      </span>
                    ) : linkedinAccount.status === "attention_required" || linkedinAccount.status === "expired" ? (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-600 dark:text-amber-400 font-[var(--font-geist-mono),monospace] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Needs attention
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 font-[var(--font-geist-mono),monospace] flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Connected
                      </span>
                    )}
                  </div>
                </div>

                {/* LinkedIn Details / Status Info */}
                {linkedinAccount && linkedinAccount.hasApiAuth && linkedinAccount.status === "connected" ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--dash-divider)]">
                    <div className="flex flex-col">
                      <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                        {linkedinAccount.displayName}
                      </span>
                      <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                        {linkedinAccount.accountHandle} {linkedinAccount.accountId ? `· ID: ${linkedinAccount.accountId}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href="/api/social-accounts/connect?platform=linkedin"
                        className="px-3 py-1.5 rounded-xl border border-[var(--dash-divider)] hover:border-[#0A66C2] text-[11px] font-semibold text-[var(--dash-text-secondary)] hover:text-[#0A66C2] transition-colors flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reconnect</span>
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(disconnectingId)}
                        onClick={() => handleDisconnectAccount(linkedinAccount._id!)}
                        className="px-3 py-1.5 rounded-xl border border-rose-500/30 hover:bg-rose-500/10 text-[11px] font-semibold text-rose-500 transition-colors disabled:opacity-40"
                      >
                        {disconnectingId === linkedinAccount._id ? "Disconnecting…" : "Disconnect"}
                      </button>
                    </div>
                  </div>
                ) : linkedinAccount && (linkedinAccount.status === "attention_required" || linkedinAccount.status === "expired") ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--dash-divider)]">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                        {linkedinAccount.displayName}
                      </span>
                      <span className="text-[11px] text-amber-500">
                        Authorization expired or was revoked by member. Reconnection required to resume automated publishing.
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href="/api/social-accounts/connect?platform=linkedin"
                        className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reconnect</span>
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(disconnectingId)}
                        onClick={() => handleDisconnectAccount(linkedinAccount._id!)}
                        className="px-3 py-1.5 rounded-xl border border-rose-500/30 hover:bg-rose-500/10 text-[11px] font-semibold text-rose-500 transition-colors disabled:opacity-40"
                      >
                        {disconnectingId === linkedinAccount._id ? "Disconnecting…" : "Disconnect"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--dash-divider)]">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[12px] text-[var(--dash-text-secondary)]">
                        No authenticated LinkedIn account. Connect via OAuth 2.0 to unlock automated publishing.
                      </span>
                      {linkedinProfileUrl && (
                        <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                          Profile reference: {linkedinProfileUrl} (Context only)
                        </span>
                      )}
                    </div>
                    <div>
                      {!isLinkedInConf ? (
                        <span className="text-[11px] text-[var(--dash-text-tertiary)] italic">
                          Integration not configured
                        </span>
                      ) : (
                        <a
                          href="/api/social-accounts/connect?platform=linkedin"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-[12px] font-semibold transition-colors shadow-xs"
                        >
                          <Radio className="w-3.5 h-3.5" />
                          <span>Connect LinkedIn</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Other Connected Accounts Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {socialAccounts.filter((acc) => acc.platform !== "linkedin").length > 0 ? (
              socialAccounts
                .filter((acc) => acc.platform !== "linkedin")
                .map((acc) => {
                  const cfg = getPlatformConfig(acc.platform);
                  return (
                    <div
                      key={acc._id}
                      className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                        acc.isActive
                          ? "bg-[var(--accent)]/[0.04] border-[var(--accent)]/40"
                          : "bg-black/[0.015] dark:bg-white/[0.02] border-[var(--dash-divider)]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center text-[12px] font-bold shrink-0">
                          {cfg.displayName.charAt(0)}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[13px] font-semibold text-[var(--dash-text-primary)] truncate">
                            {acc.displayName}
                          </span>
                          {acc.status === "attention_required" ? (
                            <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-amber-500 font-medium flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Needs Attention
                            </span>
                          ) : (
                            <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                              {acc.accountHandle} · {acc.platform === "x" && acc.encryptedAccessToken ? "BYO API" : acc.status}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {acc.status === "attention_required" && (
                          <a
                            href={`/api/social-accounts/connect?platform=${acc.platform}`}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reconnect</span>
                          </a>
                        )}
                        {acc.isActive && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-[var(--font-geist-mono),monospace] font-bold shrink-0">
                            PRIMARY
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
            ) : null}
          </div>
        </section>

        {/* Social Accounts Modal */}
        <SocialAccountsModal
          isOpen={isAccountsModalOpen}
          onClose={() => setIsAccountsModalOpen(false)}
          accounts={socialAccounts}
          onAccountsChange={reloadData}
        />

        {/* ─── 5. Operating Mode & Automation Engine ─────────── */}
        <section className="flex flex-col gap-4 pt-6 border-t border-[var(--dash-divider)]">
          <h3 className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-[0.15em]">
            AUTOMATION
          </h3>

          <div className="p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                Autonomous Engine Cadence
              </span>
              <p className="text-[12px] text-[var(--dash-text-secondary)]">
                {mode === "autonomous"
                  ? "SOCIQ discovers, evaluates, and prepares content in the background on Supabase."
                  : "SOCIQ waits for manual triggers and user input."}
              </p>
            </div>

            <div className="flex rounded-lg bg-black/[0.04] dark:bg-white/[0.06] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleModeToggle("autonomous")}
                className={`text-[11px] font-semibold px-3.5 py-1.5 rounded-md transition-all ${
                  mode === "autonomous"
                    ? "bg-white dark:bg-white/10 text-[var(--dash-text-primary)] shadow-xs"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                }`}
              >
                AUTO
              </button>
              <button
                type="button"
                onClick={() => handleModeToggle("manual")}
                className={`text-[11px] font-semibold px-3.5 py-1.5 rounded-md transition-all ${
                  mode === "manual"
                    ? "bg-white dark:bg-white/10 text-[var(--dash-text-primary)] shadow-xs"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                }`}
              >
                MANUAL
              </button>
            </div>
          </div>

          {/* Automation Dashboard Card */}
          <div className="p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    mode === "autonomous"
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-[var(--dash-text-tertiary)]"
                  }`}
                />
                <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                  Status: {mode === "autonomous" ? "Active" : "Paused (Manual)"}
                </span>
              </div>
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                Supabase Cron + Edge Functions
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[var(--dash-divider)] text-[12px]">
              <div>
                <span className="text-[11px] text-[var(--dash-text-tertiary)] block uppercase tracking-wider font-[var(--font-geist-mono),monospace]">
                  Last run:
                </span>
                <span className="font-medium text-[var(--dash-text-primary)] font-[var(--font-geist-mono),monospace]">
                  {automationStats?.lastRunAt
                    ? timeAgo(
                        typeof automationStats.lastRunAt === "string"
                          ? automationStats.lastRunAt
                          : automationStats.lastRunAt.toISOString(),
                      )
                    : "Never"}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--dash-text-tertiary)] block uppercase tracking-wider font-[var(--font-geist-mono),monospace]">
                  Next run:
                </span>
                <span className="font-medium text-[var(--dash-text-primary)] font-[var(--font-geist-mono),monospace]">
                  {mode === "manual"
                    ? "Manual trigger only"
                    : automationStats?.nextRunAt
                    ? (() => {
                        const target = new Date(automationStats.nextRunAt).getTime();
                        const diff = target - Date.now();
                        if (diff <= 0) return "Due now";
                        const mins = Math.ceil(diff / (60 * 1000));
                        return mins < 60 ? `${mins} minutes` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
                      })()
                    : "18 minutes"}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--dash-text-tertiary)] block uppercase tracking-wider font-[var(--font-geist-mono),monospace]">
                  Jobs:
                </span>
                <span className="font-medium text-[var(--dash-text-primary)] font-[var(--font-geist-mono),monospace]">
                  {automationStats?.completedJobs ?? 0} completed · {(automationStats?.failedJobs ?? 0) + (automationStats?.deadLetterJobs ?? 0)} failed · {automationStats?.queuedJobs ?? 0} queued
                </span>
              </div>
            </div>

            {/* Failure state alert banner if any jobs failed */}
            {((automationStats?.failedJobs ?? 0) > 0 || (automationStats?.deadLetterJobs ?? 0) > 0) && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-col gap-2.5 mt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold text-[13px]">
                    <AlertTriangle className="w-4 h-4" />
                    <span>AUTOMATION ISSUE</span>
                  </div>
                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-amber-600/90 dark:text-amber-400/90">
                    {(automationStats?.failedJobs ?? 0) + (automationStats?.deadLetterJobs ?? 0)} job(s) failed
                  </span>
                </div>
                <p className="text-[12px] text-[var(--dash-text-secondary)]">
                  One automation job failed during background processing. Publications remain safe and can be retried immediately.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleRetryJobs}
                    disabled={isRetryingJobs}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition-colors flex items-center gap-1.5"
                  >
                    {isRetryingJobs ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowErrorDetails(!showErrorDetails)}
                    className="text-[11px] font-medium px-3 py-1.5 rounded-lg border border-[var(--dash-divider)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                  >
                    {showErrorDetails ? "Hide details" : "View details"}
                  </button>
                </div>
                {showErrorDetails && (
                  <div className="p-3 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)]">
                    Queue status: {automationStats?.failedJobs} retryable error(s), {automationStats?.deadLetterJobs} permanent error(s). Safe exponential backoff is active.
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ─── 4. Account Details ──────────────────────────────── */}
        <section className="flex flex-col gap-4 pt-6 border-t border-[var(--dash-divider)]">
          <h3 className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-[0.15em]">
            ACCOUNT DETAILS
          </h3>
          <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
            <div className="flex items-center justify-between py-3 px-1">
              <span className="text-[13px] text-[var(--dash-text-primary)]">Email Address</span>
              <span className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)]">
                {userEmail || "user@sociq.ai"}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-1">
              <span className="text-[13px] text-[var(--dash-text-primary)]">Display Name</span>
              <span className="text-[13px] text-[var(--dash-text-secondary)]">{name || userName}</span>
            </div>
            <div className="flex items-center justify-between py-3 px-1">
              <span className="text-[13px] text-[var(--dash-text-primary)]">Active Workspace</span>
              <span className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)]">
                Personal Workspace (Default)
              </span>
            </div>
          </div>
        </section>
      </div>
    </FadeIn>
  );
}
