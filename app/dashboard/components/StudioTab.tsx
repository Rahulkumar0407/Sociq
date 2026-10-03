"use client";

import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Copy,
  Check,
  Calendar,
  ExternalLink,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  RefreshCw,
  Send,
} from "lucide-react";
import { generateContent } from "@/lib/dashboard/service";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { REMINDER_OFFSET_PRESETS } from "@/lib/publication/lifecycle";
import type {
  IPublication,
  IContentVariant,
  IContentVariantMap,
  IContent,
  IMediaAsset,
  SocialPlatform,
  DeliveryMode,
  ISocialAccount,
} from "@/lib/types";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import FadeIn from "./FadeIn";

interface StudioTabProps {
  initialPrompt?: string;
  publicationId?: string | null;
  onNavigateToCalendar?: () => void;
}

interface PressureTestOutput {
  canonicalText?: string;
  quality?: { passed: boolean; rewrote: boolean } | null;
  hookFormulaId?: string;
  variants: IContentVariantMap;
}

interface PressureTestResult {
  supporter: string[];
  skeptic: string[];
  operator: string[];
  nextStep: string;
}

/**
 * 1B — Pressure-test: a deterministic, read-only rehearsal row.
 *
 * Derived entirely from the already-generated output (quality flag, hook id,
 * variant texts, real platform budgets). No LLM call, no API, no persistence.
 * Recomputes on every render so variant edits are reflected immediately.
 * Copy is careful by design: figures are "confirm they're yours", never an
 * accusation, because user-provided numbers are trusted input.
 */
export function getPressureTest(output: PressureTestOutput): PressureTestResult {
  const platforms = [
    { label: "LinkedIn", key: "linkedin" },
    { label: "X", key: "x" },
    { label: "Instagram", key: "instagram" },
  ] as const;

  const available = platforms.filter((p) => Boolean(output.variants[p.key]?.text?.trim()));
  const missing = platforms.filter((p) => !Boolean(output.variants[p.key]?.text?.trim()));

  const supporter: string[] = [];
  if (output.quality && !output.quality.passed) {
    supporter.push("Flagged for a quick review — that is the gate working, not failing.");
  } else if (output.quality) {
    supporter.push("Passed the writing gate in your voice.");
  } else {
    supporter.push("Draft ready for review.");
  }
  if (output.hookFormulaId) {
    supporter.push(`Hook structure: ${output.hookFormulaId}.`);
  }
  supporter.push(
    available.length === 3
      ? "All 3 platform drafts generated."
      : `${available.length} of 3 platform drafts generated.`,
  );

  const skeptic: string[] = [];
  const over: string[] = [];
  const near: string[] = [];
  for (const p of available) {
    const text = output.variants[p.key]?.text ?? "";
    const config = getPlatformConfig(p.key);
    if (text.length > config.charLimit) over.push(p.label);
    else if (text.length > config.warnThreshold) near.push(p.label);
  }
  if (output.quality && !output.quality.passed) {
    skeptic.push("Give this one a read before scheduling.");
  }
  if (over.length > 0) {
    skeptic.push(`Over budget on ${over.join(", ")} — trim before scheduling.`);
  }
  if (near.length > 0) {
    skeptic.push(`Near the limit on ${near.join(", ")}.`);
  }
  const allText = [output.canonicalText ?? "", ...available.map((p) => output.variants[p.key]?.text ?? "")].join(" ");
  if (/\d/.test(allText)) {
    skeptic.push("Contains figures — confirm they are yours or sourced.");
  }
  if (skeptic.length === 0) {
    skeptic.push("Nothing flagged. Budgets hold.");
  }

  const operator: string[] = [];
  for (const p of platforms) {
    const text = output.variants[p.key]?.text ?? "";
    const config = getPlatformConfig(p.key);
    if (!text.trim()) {
      operator.push(`${p.label}: missing — generate again.`);
    } else {
      operator.push(`${p.label}: ${text.length}/${config.charLimit}.`);
    }
  }
  operator.push("Instagram needs an image at publish time.");

  const nextStep =
    over.length > 0
      ? "Trim the over-budget draft first."
      : missing.length > 0
        ? `Generate the missing ${missing.map((p) => p.label).join(", ")} draft, then schedule.`
        : output.quality && !output.quality.passed
          ? "Review, then schedule."
          : "Ready to schedule.";

  return { supporter, skeptic, operator, nextStep };
}

export default function StudioTab({
  initialPrompt = "",
  publicationId = null,
  onNavigateToCalendar,
}: StudioTabProps) {
  const scheduleModalRef = React.useRef<HTMLDivElement>(null);

  // ─── Freeform Generator State ─────────────────────────────
  const [prompt, setPrompt] = useState(initialPrompt);
  const [isGenerating, setIsGenerating] = useState(false);
  const [hookStyle, setHookStyle] = useState<string>("auto");
  const [output, setOutput] = useState<{
    canonicalText?: string;
    contentId?: string;
    quality?: { passed: boolean; rewrote: boolean } | null;
    hookFormulaId?: string;
    variants: IContentVariantMap;
  } | null>(null);

  // ─── Assisted Publishing / Pre-filled State ───────────────
  const [loadingPublication, setLoadingPublication] = useState(false);
  const [publication, setPublication] = useState<IPublication | null>(null);
  const [variant, setVariant] = useState<IContentVariant | null>(null);
  const [content, setContent] = useState<IContent | null>(null);
  const [mediaAssets, setMediaAssets] = useState<IMediaAsset[]>([]);
  const [editedText, setEditedText] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // ─── Scheduling Modal State ───────────────────────────────
  const [schedulingVariant, setSchedulingVariant] = useState<{
    variantId?: string;
    platform: SocialPlatform;
    text: string;
    mediaUrl?: string;
  } | null>(null);
  const [scheduledDateTime, setScheduledDateTime] = useState("");
  const [reminderOffset, setReminderOffset] = useState<number>(15);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("assisted");

  useModalA11y(Boolean(schedulingVariant), () => setSchedulingVariant(null), scheduleModalRef);
  const [connectedSocialAccounts, setConnectedSocialAccounts] = useState<ISocialAccount[]>([]);
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleSuccess, setScheduleSuccess] = useState<string | null>(null);

  // ─── Interaction Feedback States ──────────────────────────
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isConfirmingPublish, setIsConfirmingPublish] = useState(false);
  const [publishConfirmed, setPublishConfirmed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // When initialPrompt changes, automatically generate if prompt is new
  useEffect(() => {
    if (initialPrompt && initialPrompt !== prompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  // Load connected social accounts to check API publishing availability
  useEffect(() => {
    fetch("/api/social-accounts")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.accounts)) {
          setConnectedSocialAccounts(data.accounts);
        }
      })
      .catch(() => {});
  }, []);

  // ─── 1. Load Pre-filled Publication if ID provided ────────
  useEffect(() => {
    if (!publicationId) {
      setPublication(null);
      setVariant(null);
      return;
    }

    let mounted = true;
    async function loadPub() {
      try {
        setLoadingPublication(true);
        setErrorMessage(null);
        const res = await fetch(`/api/publications/${publicationId}`);
        const data = await res.json();

        if (mounted) {
          if (data.success && data.publication) {
            setPublication(data.publication);
            setVariant(data.contentVariant || null);
            setContent(data.content || null);
            setMediaAssets(data.mediaAssets || []);
            setEditedText(data.publication.metadata?.customEditedText || data.contentVariant?.text || "");
            if (data.publication.status === "user_published") {
              setPublishConfirmed(true);
            }
          } else {
            setErrorMessage(data.error || "Could not load publication.");
          }
        }
      } catch (err) {
        if (mounted) setErrorMessage("Failed to load publication details.");
      } finally {
        if (mounted) setLoadingPublication(false);
      }
    }

    loadPub();
    return () => {
      mounted = false;
    };
  }, [publicationId]);

  // ─── 2. Freeform Generation Handler ───────────────────────
  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setOutput(null);
    setErrorMessage(null);

    try {
      const result = await generateContent(prompt, { hookStyle });

      if (result.success && result.data) {
        const content = result.data.content;
        const canonicalText = content?.canonicalText?.trim();
        const metadata = content?.metadata;
        const gate = metadata?.qualityGate as
          | { passed?: unknown; rewrote?: unknown }
          | undefined;
        const hookFormulaId = typeof metadata?.hookFormulaId === "string"
          ? metadata.hookFormulaId
          : undefined;

        if (!canonicalText) {
          setErrorMessage("The generated canonical thought is unavailable.");
        }

        setOutput({
          canonicalText,
          contentId: content?._id,
          quality: gate && typeof gate.passed === "boolean"
            ? { passed: gate.passed, rewrote: gate.rewrote === true }
            : null,
          hookFormulaId,
          variants: result.data.variants ?? {},
        });
      } else {
        setErrorMessage(result.error || "Content generation unavailable.");
      }
    } catch {
      setErrorMessage("Content synthesis encountered an error.");
    } finally {
      setIsGenerating(false);
    }
  };

  // ─── 3. Copy to Clipboard Action ──────────────────────────
  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      setErrorMessage("Could not copy to clipboard. Please copy manually.");
    }
  };

  // ─── 4. Open External Platform & Log Activity ─────────────
  const handleOpenPlatform = async (pubId?: string, platform?: SocialPlatform) => {
    const config = getPlatformConfig(platform);
    if (config.webComposerUrl) {
      window.open(config.webComposerUrl, "_blank", "noopener,noreferrer");
    }

    if (pubId) {
      try {
        await fetch(`/api/publications/${pubId}/open`, { method: "POST" });
      } catch {
        // Non-blocking telemetry
      }
    }
  };

  // ─── 5. Confirm User Published ────────────────────────────
  const handleConfirmPublished = async () => {
    if (!publication?._id || isConfirmingPublish) return;

    try {
      setIsConfirmingPublish(true);
      setErrorMessage(null);

      const res = await fetch(`/api/publications/${publication._id}/confirm-published`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to confirm publication.");
      }

      setPublication(data.publication);
      setPublishConfirmed(true);
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setIsConfirmingPublish(false);
    }
  };

  // ─── 6. Save In-Place Text Edits ──────────────────────────
  const handleSaveTextEdit = async () => {
    if (!publication?._id || !editedText.trim() || isSavingEdit) return;

    try {
      setIsSavingEdit(true);
      if (variant?._id) {
        // Update variant text if variant ID is known
        await fetch(`/api/publications/${publication._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            metadata: { ...publication.metadata, customEditedText: editedText },
          }),
        });
      }
      setCopiedKey("save_success");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMessage("Failed to save edited draft.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ─── 7. Schedule Modal Submit ─────────────────────────────
  const openScheduleModal = (v: { variantId?: string; platform: SocialPlatform; text: string; mediaUrl?: string }) => {
    // Default to 30 minutes in future
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setScheduledDateTime(localIso);
    setReminderOffset(15);
    const initialMediaUrl = v.mediaUrl || mediaAssets[0]?.publicUrl || undefined;
    setSchedulingVariant({ ...v, mediaUrl: initialMediaUrl });
    setScheduleSuccess(null);
    setErrorMessage(null);
  };

  const applyTimePreset = (minutesFromNow: number) => {
    const d = new Date(Date.now() + minutesFromNow * 60 * 1000);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setScheduledDateTime(localIso);
  };

  const applyTomorrowPreset = (hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setScheduledDateTime(localIso);
  };

  const handleConfirmSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingVariant || !scheduledDateTime || isScheduling) return;

    try {
      setIsScheduling(true);
      setErrorMessage(null);

      const targetDate = new Date(scheduledDateTime);
      if (targetDate.getTime() <= Date.now()) {
        throw new Error("Please select a future time for scheduling.");
      }

      const effectiveMediaUrl = schedulingVariant.mediaUrl || mediaAssets[0]?.publicUrl;
      const exactText = schedulingVariant.text.trim();

      const res = await fetch("/api/publications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentVariantId: schedulingVariant.variantId || undefined,
          text: exactText,
          customText: exactText,
           idea: output?.canonicalText || prompt,
          platform: schedulingVariant.platform,
          scheduledAt: targetDate.toISOString(),
          deliveryMode,
          reminderOffsetMinutes: reminderOffset,
          metadata: effectiveMediaUrl ? { mediaUrl: effectiveMediaUrl } : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to schedule publication.");
      }

      const formatted = targetDate.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      setScheduleSuccess(`Scheduled for ${formatted}!`);
      setTimeout(() => {
        setSchedulingVariant(null);
        setScheduleSuccess(null);
      }, 2000);
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setIsScheduling(false);
    }
  };

  // ─── RENDER: Pre-filled Assisted Publishing View ───────────
  if (loadingPublication) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-center gap-3">
        <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" />
        <p className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider">
          Loading your post…
        </p>
      </div>
    );
  }

  if (publication) {
    const platform = publication.platform || variant?.platform || "linkedin";
    const config = getPlatformConfig(platform);
    const charCount = editedText.length;
    const isOverLimit = charCount > config.charLimit;
    const isNearLimit = charCount > config.warnThreshold;

    return (
      <FadeIn delay={30}>
        <div className="flex flex-col gap-8 max-w-3xl">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--dash-divider)] pb-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2.5">
                <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-[var(--font-geist-mono),monospace] uppercase font-bold border ${config.badgeClass}`}>
                  {config.displayName}
                </span>
                <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                  Review & Publish
                </span>
              </div>
              <h2 className="text-[20px] sm:text-[24px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
                Here&apos;s what SOCIQ came up with
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className={`text-[11px] font-[var(--font-geist-mono),monospace] font-bold px-3 py-1 rounded-full uppercase ${
                publication.status === "user_published"
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                  : publication.status === "ready_to_publish"
                  ? "bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 motion-safe:animate-pulse"
                  : "bg-black/[0.04] dark:bg-white/[0.06] text-[var(--dash-text-secondary)]"
              }`}>
                {publication.status === "user_published"
                  ? "PUBLISHED"
                  : publication.status === "ready_to_publish"
                  ? "READY TO PUBLISH"
                  : publication.status.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[13px] flex items-center justify-between">
              <span>{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)} className="text-rose-500 hover:opacity-80">
                ×
              </button>
            </div>
          )}

          {/* Media Required / Attached Banner */}
          {config.requiresMedia && mediaAssets.length === 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1 text-[13px]">
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  Media Required for {config.displayName}
                </span>
                <p className="text-amber-600 dark:text-amber-400/90 text-[12px]">
                  Instagram posts require an image or carousel asset. Ensure you attach visual creative when publishing.
                </p>
              </div>
            </div>
          )}

          {/* Pre-Filled Editor Box */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Post Content
              </label>
              <div className="flex items-center gap-2">
                <span className={`text-[11px] font-[var(--font-geist-mono),monospace] font-bold ${
                  isOverLimit ? "text-rose-500" : isNearLimit ? "text-amber-500" : "text-[var(--dash-text-tertiary)]"
                }`}>
                  {charCount} / {config.charLimit} chars
                </span>
              </div>
            </div>

            <div className="relative rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] p-5 focus-within:border-[var(--accent)] transition-colors">
              <textarea
                rows={8}
                value={editedText}
                onChange={(e) => setEditedText(e.target.value)}
                placeholder={`Your ${config.displayName} content will appear here...`}
                className="w-full bg-transparent resize-none text-[14px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden leading-relaxed font-sans"
              />

              <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)] mt-2">
                <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                  {config.notes}
                </span>
                <button
                  type="button"
                  onClick={handleSaveTextEdit}
                  disabled={isSavingEdit || editedText === (variant?.text || "")}
                  className="text-[11px] font-[var(--font-geist-mono),monospace] font-semibold text-[var(--accent)] hover:opacity-80 disabled:opacity-30 transition-opacity"
                >
                  {isSavingEdit ? "Saving…" : copiedKey === "save_success" ? "Saved!" : "Save edits"}
                </button>
              </div>
            </div>
          </div>

          {/* Primary Assisted Actions */}
          <div className="p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-col gap-1 text-center sm:text-left">
              <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                Ready to Publish
              </span>
              <p className="text-[12px] text-[var(--dash-text-secondary)]">
                Copy your content, open the native composer, and post.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Copy Button */}
              <button
                type="button"
                onClick={() => copyToClipboard(editedText, "assisted_copy")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] text-[13px] font-semibold text-[var(--dash-text-primary)] transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              >
                {copiedKey === "assisted_copy" ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500" />
                    <span>{config.copiedLabel}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{config.copyLabel}</span>
                  </>
                )}
              </button>

              {/* Open Platform Button */}
              <button
                type="button"
                onClick={() => handleOpenPlatform(publication._id, platform)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[13px] font-semibold hover:opacity-90 transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              >
                <span>{config.openLabel}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* User Confirmation Step */}
          <div className={`p-6 rounded-2xl border transition-all ${
            publishConfirmed
              ? "bg-emerald-500/[0.04] border-emerald-500/20"
              : "bg-black/[0.015] dark:bg-white/[0.02] border-[var(--dash-divider)]"
          }`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                {publishConfirmed ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-5 h-5 text-[var(--dash-text-tertiary)] shrink-0 mt-0.5" />
                )}
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                    {publishConfirmed ? "Post Confirmed & Logged" : "Did you publish this post on " + config.displayName + "?"}
                  </span>
                  <p className="text-[12px] text-[var(--dash-text-secondary)]">
                    {publishConfirmed
                      ? "Marked as Published. Your analytics and calendar have been updated."
                      : "Confirming updates your workspace publishing record."}
                  </p>
                </div>
              </div>

              {!publishConfirmed && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmPublished}
                    disabled={isConfirmingPublish}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold transition-all active:scale-[0.98] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    {isConfirmingPublish ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Confirming…</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Yes, published</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateToCalendar}
                    className="px-3.5 py-2 rounded-full text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
                  >
                    Not yet
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </FadeIn>
    );
  }

  // ─── RENDER: Generator Studio View ────────────────────────
  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8 max-w-3xl">
        {/* Header */}
        <div className="flex flex-col gap-1">
          <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
            {prompt ? "Here's what SOCIQ came up with" : "Create a Post"}
          </h2>
          <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
            Enter an idea or topic. SOCIQ creates tailored posts for your social channels in your tone.
          </p>
        </div>

        {/* Global Error */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[13px]">
            {errorMessage}
          </div>
        )}

        {/* Input area */}
        <form onSubmit={handleGenerate} className="flex flex-col gap-4">
          <div className="relative rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] p-5 focus-within:border-[var(--accent)] transition-colors">
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Why autonomous AI coding agents are transforming developer workflows..."
              className="w-full bg-transparent resize-none text-[14px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden leading-relaxed"
              aria-label="Post idea prompt"
            />

            <div className="flex items-center justify-between pt-4 border-t border-[var(--dash-divider)] mt-2">
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                Tone & Voice Engine
              </span>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="hook-style"
                  className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]"
                >
                  Hook style
                </label>
                <select
                  id="hook-style"
                  value={hookStyle}
                  onChange={(e) => setHookStyle(e.target.value)}
                  disabled={isGenerating}
                  className="text-[11px] font-[var(--font-geist-mono),monospace] bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--dash-divider)] rounded-full px-2.5 py-1 text-[var(--dash-text-secondary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
                >
                  <option value="auto">Automatic</option>
                  <option value="observation-implication">Observation → Implication</option>
                  <option value="contrarian-reasoning">Contrarian → Reasoning</option>
                  <option value="problem-cause-lesson">Problem → Cause → Lesson</option>
                  <option value="before-change-result">Before → Change → Result</option>
                  <option value="receipt-insight">Receipt → Insight</option>
                  <option value="mistake-mechanism-lesson">Mistake → Lesson</option>
                  <option value="claim-evidence-conclusion">Claim → Evidence</option>
                  <option value="earned-observation">Earned Observation</option>
                  <option value="myth-correction">Belief → Correction</option>
                  <option value="question-earned">Earned Question</option>
                </select>
              <button
                type="submit"
                disabled={isGenerating || !prompt.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--accent)] hover:opacity-90 text-white text-[12px] font-semibold transition-all active:scale-[0.97] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Writing post…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Create Posts</span>
                  </>
                )}
              </button>
              </div>
            </div>
          </div>
        </form>

        {/* Generated Output */}
        {output && (
          <div className="flex flex-col gap-6 motion-safe:animate-[fadeInUp_0.35s_ease-out_both]">
            {/* Canonical Thesis */}
            <div className="p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)]">
              <div className="flex items-center justify-between mb-2 text-[10px] font-[var(--font-geist-mono),monospace] font-bold">
                <span className="text-[var(--accent)] tracking-wider uppercase">Topic Angle</span>
                {output.quality && !output.quality.passed ? (
                  <span className="text-amber-600 dark:text-amber-400">NEEDS A QUICK REVIEW</span>
                ) : output.quality ? (
                  <span className="text-emerald-600 dark:text-emerald-400">WRITTEN IN YOUR VOICE</span>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400">READY</span>
                )}
              </div>
              {output.hookFormulaId && (
                <p className="mb-2 text-[10px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)]">
                  Hook: {output.hookFormulaId}
                </p>
              )}
              {output.canonicalText ? (
                <p className="text-[14px] font-medium text-[var(--dash-text-primary)] leading-relaxed">
                  {output.canonicalText}
                </p>
              ) : (
                <p role="status" className="text-[13px] text-[var(--dash-text-tertiary)]">
                  Canonical thought unavailable.
                </p>
              )}
            </div>

            {/* Platform Variants */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {([
                { label: "LinkedIn", key: "linkedin" },
                { label: "X Post", key: "x" },
                { label: "Instagram", key: "instagram" },
              ] as const).map((item) => {
                const pConfig = getPlatformConfig(item.key);
                const variant = output.variants[item.key];
                const text = variant?.text ?? "";
                const isAvailable = Boolean(text.trim());

                return (
                  <div
                    key={item.key}
                    className="p-4 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-[var(--font-geist-mono),monospace] uppercase font-bold px-2 py-0.5 rounded-md inline-block w-fit border ${pConfig.badgeClass}`}>
                          {item.label}
                        </span>
                        <span className="text-[10px] text-[var(--dash-text-tertiary)] font-[var(--font-geist-mono),monospace]">
                          {isAvailable ? "Editable draft" : "Unavailable"}
                        </span>
                      </div>
                      {isAvailable ? (
                        <textarea
                          rows={6}
                          value={text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOutput((prev) => {
                              if (!prev) return prev;
                              const current = prev.variants[item.key];
                              if (!current) return prev;
                              return {
                                ...prev,
                                variants: {
                                  ...prev.variants,
                                  [item.key]: {
                                    ...current,
                                    text: val,
                                  },
                                },
                              };
                            });
                          }}
                          placeholder={`Draft for ${item.label}...`}
                          className="w-full bg-black/[0.02] dark:bg-white/[0.02] border border-transparent focus:border-[var(--dash-divider)] rounded-xl p-2.5 text-[12px] text-[var(--dash-text-primary)] resize-none leading-relaxed font-sans focus:outline-hidden transition-colors"
                          aria-label={`${item.label} post variant content`}
                        />
                      ) : (
                        <div
                          role="status"
                          aria-live="polite"
                          className="min-h-24 rounded-xl border border-dashed border-[var(--dash-divider)] p-3 text-[12px] leading-relaxed text-[var(--dash-text-tertiary)]"
                        >
                          Variant unavailable. Generate again to create this platform draft.
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 pt-2 border-t border-[var(--dash-divider)]">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => copyToClipboard(text, item.key)}
                          className="flex items-center gap-1.5 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-primary)] font-semibold hover:opacity-80 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {copiedKey === item.key ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={!isAvailable}
                          onClick={() =>
                            openScheduleModal({
                              variantId: variant?._id,
                              platform: item.key,
                              text,
                            })
                          }
                          className="flex items-center gap-1.5 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--accent)] font-semibold hover:opacity-80 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Schedule</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pressure-test — read-only rehearsal, derived from the output above */}
            {(() => {
              const test = getPressureTest(output);
              const cards = [
                { title: "Supporter", lines: test.supporter },
                { title: "Skeptic", lines: test.skeptic },
                { title: "Operator", lines: test.operator },
              ];
              return (
                <section
                  aria-label="Pressure-test: rehearsal before scheduling"
                  className="p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)]"
                >
                  <div className="flex items-center justify-between mb-4 text-[10px] font-[var(--font-geist-mono),monospace] font-bold">
                    <span className="text-[var(--accent)] tracking-wider uppercase">Pressure-test</span>
                    <span className="text-[var(--dash-text-tertiary)] tracking-wider uppercase">
                      Read-only · before you schedule
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {cards.map((card) => (
                      <div key={card.title} className="flex flex-col gap-2">
                        <span className="text-[10px] font-[var(--font-geist-mono),monospace] uppercase font-bold text-[var(--dash-text-secondary)]">
                          {card.title}
                        </span>
                        <ul className="flex flex-col gap-1.5">
                          {card.lines.map((line, i) => (
                            <li
                              key={i}
                              className="text-[12px] leading-relaxed text-[var(--dash-text-primary)]"
                            >
                              {line}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 pt-3 border-t border-[var(--dash-divider)] text-[12px] font-medium text-[var(--dash-text-secondary)]">
                    Next: {test.nextStep}
                  </p>
                </section>
              );
            })()}
          </div>
        )}

        {/* ─── 8. Scheduling Modal / Popover ─────────────────────── */}
        {schedulingVariant && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setSchedulingVariant(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md motion-safe:animate-[fadeIn_0.15s_ease-out]"
          >
            <div
              ref={scheduleModalRef}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[var(--dash-surface-solid)] border border-[var(--dash-divider)] rounded-3xl p-6 shadow-2xl flex flex-col gap-5 outline-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--dash-divider)] pb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-[16px] font-semibold text-[var(--dash-text-primary)]">
                    When should this go out?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSchedulingVariant(null)}
                  className="p-1 rounded-md text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                >
                  ✕
                </button>
              </div>

              {scheduleSuccess ? (
                <div className="py-8 flex flex-col items-center justify-center text-center gap-2 text-emerald-500">
                  <CheckCircle2 className="w-10 h-10" />
                  <span className="text-[15px] font-semibold text-[var(--dash-text-primary)]">{scheduleSuccess}</span>
                  <p className="text-[12px] text-[var(--dash-text-secondary)]">Your post has been added to your calendar.</p>
                </div>
              ) : (
                <form onSubmit={handleConfirmSchedule} className="flex flex-col gap-4">
                  {/* Channel preview */}
                  <div className="p-3 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] flex items-center justify-between text-[12px]">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="font-semibold text-[var(--dash-text-primary)]">
                        {getPlatformConfig(schedulingVariant.platform).displayName}
                      </span>
                    </div>
                    <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase">
                      Target Channel
                    </span>
                  </div>

                  {/* Exact Scheduled Content Review/Edit */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                        Post Content (Exact Text Scheduled)
                      </label>
                      <span className="text-[10px] text-[var(--accent)] font-[var(--font-geist-mono),monospace]">
                        Exact scheduled content
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={schedulingVariant.text}
                      onChange={(e) =>
                        setSchedulingVariant({ ...schedulingVariant, text: e.target.value })
                      }
                      className="p-3 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-sans resize-none leading-relaxed"
                      required
                    />
                  </div>

                  {/* Date & Time Input */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                      Date & Time
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduledDateTime}
                      onChange={(e) => setScheduledDateTime(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-[var(--font-geist-mono),monospace]"
                      required
                    />
                  </div>

                  {/* Quick Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyTimePreset(30)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-black/5 dark:bg-white/5 hover:bg-black/10 text-[var(--dash-text-secondary)]"
                    >
                      In 30 mins
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTomorrowPreset(9)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-black/5 dark:bg-white/5 hover:bg-black/10 text-[var(--dash-text-secondary)]"
                    >
                      Tomorrow 9 AM
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTomorrowPreset(17)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-black/5 dark:bg-white/5 hover:bg-black/10 text-[var(--dash-text-secondary)]"
                    >
                      Tomorrow 5 PM
                    </button>
                  </div>

                  {/* Delivery Mode Selection */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                      Delivery Mode
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {/* Assisted Mode */}
                      <button
                        type="button"
                        onClick={() => setDeliveryMode("assisted")}
                        className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                          deliveryMode === "assisted"
                            ? "border-[var(--accent)] bg-[var(--accent)]/[0.08]"
                            : "border-[var(--dash-divider)] bg-black/[0.01] dark:bg-white/[0.02] hover:border-black/20 dark:hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">Assisted</span>
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-sm bg-black/5 dark:bg-white/10 text-[var(--dash-text-tertiary)] font-[var(--font-geist-mono),monospace]">
                            MANUAL
                          </span>
                        </div>
                        <span className="text-[11px] text-[var(--dash-text-secondary)]">Review & confirm before posting</span>
                      </button>

                      {/* Automatic Mode */}
                      {(() => {
                        const platform = schedulingVariant.platform;
                        const account = connectedSocialAccounts.find(
                          (a) => a.platform === platform && (a.status === "connected" || a.hasApiAuth),
                        );
                        const hasMedia = mediaAssets.length > 0 || !!schedulingVariant.mediaUrl;

                        let isAvailable = false;
                        let unavailableReason = "";

                        if (!account) {
                          unavailableReason = "No authorized account. Connect in Settings.";
                        } else if (account.status === "attention_required" || account.status === "expired" || account.status === "error") {
                          unavailableReason = "Account needs attention. Reconnect in Settings.";
                        } else if (account.status === "assisted_profile" || (!account.hasApiAuth && account.authType !== "oauth" && account.status !== "connected")) {
                          unavailableReason = "Handle only. Connect OAuth / API in Settings.";
                        } else if (platform === "instagram" && !hasMedia) {
                          unavailableReason = "Attach an image below to enable automatic publishing.";
                        } else {
                          isAvailable = true;
                        }

                        return (
                          <button
                            type="button"
                            disabled={!isAvailable}
                            onClick={() => isAvailable && setDeliveryMode("api")}
                            className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                              !isAvailable
                                ? "opacity-50 cursor-not-allowed border-[var(--dash-divider)] bg-black/[0.01] dark:bg-white/[0.01]"
                                : deliveryMode === "api"
                                ? "border-[var(--accent)] bg-[var(--accent)]/[0.08]"
                                : "border-[var(--dash-divider)] bg-black/[0.01] dark:bg-white/[0.02] hover:border-black/20 dark:hover:border-white/20"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">Automatic</span>
                              {isAvailable && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-sm bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-[var(--font-geist-mono),monospace]">
                                  API
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[var(--dash-text-secondary)]">
                              {isAvailable ? "Autonomous API publish" : unavailableReason}
                            </span>
                          </button>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Instagram Media Input */}
                  {schedulingVariant.platform === "instagram" && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold flex items-center justify-between">
                        <span>Image URL (Required for Instagram)</span>
                        {schedulingVariant.mediaUrl && (
                          <span className="text-emerald-500 text-[10px] font-medium lowercase">attached</span>
                        )}
                      </label>
                      <input
                        type="url"
                        placeholder="https://... (public HTTPS image URL)"
                        value={schedulingVariant.mediaUrl || ""}
                        onChange={(e) =>
                          setSchedulingVariant({ ...schedulingVariant, mediaUrl: e.target.value })
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-[var(--font-geist-mono),monospace]"
                      />
                    </div>
                  )}

                  {/* Post Content Snippet */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                      Post Preview
                    </span>
                    <div className="p-3 rounded-xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[12px] text-[var(--dash-text-secondary)] line-clamp-3 leading-relaxed">
                      {schedulingVariant.text}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setSchedulingVariant(null)}
                      className="px-4 py-2 rounded-full text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isScheduling}
                      className="inline-flex items-center gap-2 px-6 py-2 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all disabled:opacity-40 shadow-xs"
                    >
                      {isScheduling ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Scheduling…</span>
                        </>
                      ) : (
                        <span>Schedule post</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </FadeIn>
  );
}
