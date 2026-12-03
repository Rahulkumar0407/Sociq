"use client";

import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Copy,
  Check,
  Calendar,
  ChevronDown,
  ExternalLink,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";
import { generateContent } from "@/lib/dashboard/service";
import { buildLinkedInPreview } from "@/lib/publishing/linkedinLittleText";
import { getPlatformConfig, type PlatformConfig } from "@/lib/publication/platforms";
import {
  type IPublication,
  type IContentVariant,
  type IContentVariantMap,
  type IContent,
  type IMediaAsset,
  type SocialPlatform,
  type DeliveryMode,
  type ISocialAccount,
  type ContentDepth,
  type GenerationProvenance,
  type LengthAdvisory,
  type ISourceContext,
  type WritingPreferences,
  DEPTH_CONFIGS,
} from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GradientButton } from "@/components/kokonutui/gradient-button";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import FadeIn from "./FadeIn";
import DashboardPageIntro from "./DashboardPageIntro";
import PlatformAvailabilityNote from "./PlatformAvailabilityNote";
import { PlatformChip, PUBLICATION_STATUS_LABEL } from "./dash/primitives";
import { isAiProviderRequiredError } from "./AiProviderBanner";
import {
  ACTIVE_PLATFORMS,
  COMING_SOON_PLATFORMS,
  isPlatformActive,
  isPlatformComingSoon,
  type ComingSoonPlatform,
} from "@/lib/platformAvailability";

interface StudioTabProps {
  initialPrompt?: string;
  initialSourceContext?: ISourceContext;
  publicationId?: string | null;
  onNavigateToCalendar?: () => void;
  onNavigateToAiSettings?: () => void;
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
 * The channels the Studio can actively switch between.
 *
 * Derived from the shared availability contract: LinkedIn is the only
 * selectable platform. Planned channels are rendered separately as non
 * interactive Coming Soon notes and never enter this list.
 */
const STUDIO_PLATFORMS: readonly SocialPlatform[] = ACTIVE_PLATFORMS;

/**
 * The planned channels, visible but never selectable in the active workflow.
 */
function StudioComingSoonOptions() {
  return (
    <div className="flex flex-col gap-2" aria-label="Planned channels">
      {COMING_SOON_PLATFORMS.map((key) => (
        <PlatformAvailabilityNote key={key} platform={key} compact />
      ))}
    </div>
  );
}

type BudgetState = "ok" | "warn" | "over";

/**
 * The character budget for a draft, derived from the real platform limit.
 *
 * `percent` is the true fill of the meter — it is never a decorative value.
 */
function readBudget(text: string, config: PlatformConfig) {
  const count = text.length;
  const limit = config.charLimit;
  const remaining = limit - count;
  const percent = limit > 0 ? Math.min(100, (count / limit) * 100) : 0;
  const state: BudgetState =
    count > limit ? "over" : count > config.warnThreshold ? "warn" : "ok";
  return { count, limit, remaining, percent, state };
}

const BUDGET_FILL: Record<BudgetState, string> = {
  ok: "bg-[var(--dash-accent-strong)]",
  warn: "bg-[var(--dash-warning)]",
  over: "bg-[var(--dash-danger)]",
};

const BUDGET_TEXT: Record<BudgetState, string> = {
  ok: "text-[var(--dash-text-tertiary)]",
  warn: "text-[var(--dash-warning)]",
  over: "text-[var(--dash-danger)]",
};

/**
 * A quiet, real progress affordance for the character budget.
 *
 * The fill width is the actual ratio of characters used to characters
 * allowed; the numeral is the number of characters still remaining.
 */
function BudgetMeter({
  count,
  limit,
  state,
  className = "",
}: {
  count: number;
  limit: number;
  state: BudgetState;
  className?: string;
}) {
  const percent = limit > 0 ? Math.min(100, (count / limit) * 100) : 0;
  const remaining = limit - count;

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(count, limit)}
        aria-label={`Character budget: ${count} of ${limit}`}
        className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--dash-surface-muted)]"
      >
        <div
          className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 ${BUDGET_FILL[state]}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span
        className={`dash-figure shrink-0 text-[11px] font-semibold ${BUDGET_TEXT[state]}`}
      >
        {remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`}
      </span>
    </div>
  );
}

/**
 * Local `datetime-local` value for a moment `minutesFromNow` away.
 */
function localIsoFromNow(minutesFromNow: number): string {
  const d = new Date(Date.now() + minutesFromNow * 60 * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

/**
 * Local `datetime-local` value for tomorrow at `hour` local time.
 */
function localIsoTomorrow(hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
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
  // LinkedIn is the sole active channel. Planned channels never produce a
  // draft, so they must not appear as "missing" work here.
  const key = "linkedin" as const;
  const label = "LinkedIn";
  const config = getPlatformConfig(key);
  const text = output.variants[key]?.text ?? "";
  const hasDraft = Boolean(text.trim());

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
  supporter.push(hasDraft ? "LinkedIn draft generated." : "LinkedIn draft pending.");

  const skeptic: string[] = [];
  const over = text.length > config.charLimit;
  const near = !over && text.length > config.warnThreshold;
  if (output.quality && !output.quality.passed) {
    skeptic.push("Give this one a read before scheduling.");
  }
  if (over) {
    skeptic.push("Over budget on LinkedIn — trim before scheduling.");
  } else if (near) {
    skeptic.push("Near the limit on LinkedIn.");
  }
  const allText = [output.canonicalText ?? "", text].join(" ");
  if (/\d/.test(allText)) {
    skeptic.push("Contains figures — confirm they are yours or sourced.");
  }
  if (skeptic.length === 0) {
    skeptic.push("Nothing flagged. Budget holds.");
  }

  const operator: string[] = [
    hasDraft
      ? `${label}: ${text.length}/${config.charLimit}.`
      : `${label}: waiting for a draft.`,
  ];

  const nextStep = over
    ? "Trim the over-budget draft first."
    : !hasDraft
      ? "Generate the LinkedIn draft, then schedule."
      : output.quality && !output.quality.passed
        ? "Review, then schedule."
        : "Ready to schedule.";

  return { supporter, skeptic, operator, nextStep };
}

export default function StudioTab({
  initialPrompt = "",
  initialSourceContext,
  publicationId = null,
  onNavigateToCalendar,
  onNavigateToAiSettings,
}: StudioTabProps) {
  const scheduleModalRef = React.useRef<HTMLDivElement>(null);

  // ─── Freeform Generator State ─────────────────────────────
  const [prompt, setPrompt] = useState(initialPrompt);
  const [overrideAcknowledged, setOverrideAcknowledged] = useState(false);
  const [sourceContext, setSourceContext] = useState<ISourceContext | undefined>(initialSourceContext);
  const [isGenerating, setIsGenerating] = useState(false);
  const [hookStyle, setHookStyle] = useState<string>("auto");
  const [writingModeOverride, setWritingModeOverride] = useState<"workspace" | "simple" | "advanced">("workspace");
  const [useEmojisOverride, setUseEmojisOverride] = useState<boolean>(false);
  const [highlightOverride, setHighlightOverride] = useState<boolean>(false);
  const [includeHashtagsOverride, setIncludeHashtagsOverride] = useState<boolean>(true);
  const [output, setOutput] = useState<{
    canonicalText?: string;
    title?: string;
    contentId?: string;
    quality?: { passed: boolean; rewrote: boolean } | null;
    hookFormulaId?: string;
    angleScore?: number;
    provenance?: GenerationProvenance;
    variants: IContentVariantMap;
    platformErrors?: Record<string, string>;
    isBlocked?: boolean;
    blockedReason?: string;
    blockingCodes?: string[];
    blockedStatements?: string[];
    blockedDraftText?: string;
    lengthAdvisory?: LengthAdvisory;
  } | null>(null);
  const [activePlatform, setActivePlatform] = useState<SocialPlatform>("linkedin");

  // ─── Assisted Publishing / Pre-filled State ───────────────
  const [loadingPublication, setLoadingPublication] = useState(false);
  const [publication, setPublication] = useState<IPublication | null>(null);
  const [variant, setVariant] = useState<IContentVariant | null>(null);
  const [content, setContent] = useState<IContent | null>(null);
  // Identity-keyed draft state. A single shared string is unsafe across platform
  // tabs (edited LinkedIn text could leak into X/Instagram). Key by content
  // identity + platform so edits never cross drafts.
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});
  const [editedBlockedTexts, setEditedBlockedTexts] = useState<Record<string, string>>({});
  const draftIdentity = content?._id || publication?._id || output?.contentId || "new";
  const draftKey = (platform: SocialPlatform) => `${draftIdentity}::${platform}`;
  const editedText = editedTexts[draftKey(activePlatform)] ?? "";
  const editedBlockedText = editedBlockedTexts[draftKey(activePlatform)] ?? "";
  const [mediaAssets, setMediaAssets] = useState<IMediaAsset[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // ─── Scheduling Modal State ───────────────────────────────
  const [schedulingVariant, setSchedulingVariant] = useState<{
    variantId?: string;
    platform: SocialPlatform;
    text: string;
    originalText?: string;
    origin?: string;
    validated?: boolean;
    mediaUrl?: string;
  } | null>(null);
  const [scheduledDateTime, setScheduledDateTime] = useState("");
  const [reminderOffset, setReminderOffset] = useState<number>(15);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("assisted");
  const [selectedDepth, setSelectedDepth] = useState<ContentDepth>("detailed");
  const [customMinChars, setCustomMinChars] = useState<number>(1200);
  const [customMaxChars, setCustomMaxChars] = useState<number>(2000);
  const [optionalContext, setOptionalContext] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  useModalA11y(Boolean(schedulingVariant), () => setSchedulingVariant(null), scheduleModalRef);
  const [connectedSocialAccounts, setConnectedSocialAccounts] = useState<ISocialAccount[]>([]);
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleSuccess, setScheduleSuccess] = useState<string | null>(null);

  // ─── Interaction Feedback States ──────────────────────────
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isConfirmingPublish, setIsConfirmingPublish] = useState(false);
  const [publishConfirmed, setPublishConfirmed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorRequiresAiProvider, setErrorRequiresAiProvider] = useState(false);

  // When initialPrompt changes, automatically generate if prompt is new
  useEffect(() => {
    if (initialPrompt && initialPrompt !== prompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    if (initialSourceContext) {
      setSourceContext(initialSourceContext);
    }
  }, [initialSourceContext]);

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
            setEditedTexts((prev) => ({
              ...prev,
              [`${data.publication?._id || data.content?._id || "new"}::linkedin`]:
                data.publication.metadata?.customEditedText || data.contentVariant?.text || "",
            }));
            if (data.publication.status === "user_published") {
              setPublishConfirmed(true);
            }
          } else {
            setErrorMessage(data.error || "Could not load publication.");
          }
        }
      } catch {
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
  const handleGenerate = async (
    e?: React.FormEvent,
    options?: { expandShortDraft?: boolean },
  ) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setOutput(null);
    setErrorMessage(null);
    setErrorRequiresAiProvider(false);

    try {
      // LinkedIn-only generation. `generateContent` intentionally takes no
      // platform list; the API normalizes an omitted list to ACTIVE_PLATFORMS
      // (["linkedin"]) through the shared availability contract. This UI
      // never requests an X or Instagram variant.
      const effectivePrompt = optionalContext.trim()
        ? `${prompt.trim()}\n\nContext: ${optionalContext.trim()}`
        : prompt;
      const perPostWritingPrefs: Partial<WritingPreferences> | undefined =
        writingModeOverride === "workspace"
          ? undefined
          : {
              writingMode: writingModeOverride,
              useEmojis: useEmojisOverride,
              highlightImportantText: highlightOverride,
              includeHashtags: includeHashtagsOverride,
            };
      const result = await generateContent(effectivePrompt, {
        hookStyle,
        contentDepth: selectedDepth,
        targetMinChars: selectedDepth === "custom" ? customMinChars : undefined,
        targetMaxChars: selectedDepth === "custom" ? customMaxChars : undefined,
        expandShortDraft: options?.expandShortDraft,
        sourceContext,
        writingPreferences: perPostWritingPrefs,
      });

      if (result.success && result.data) {
        const content = result.data.content;
        const canonicalText = content?.canonicalText?.trim();
        const metadata = content?.metadata as Record<string, unknown> | undefined;
        const gate = metadata?.qualityGate as
          | { passed?: unknown; rewrote?: unknown }
          | undefined;
        const hookFormulaId = typeof metadata?.hookFormulaId === "string"
          ? metadata.hookFormulaId
          : undefined;
        const selectedAngle = metadata?.selectedAngle as
          | { score?: unknown }
          | undefined;
        const angleScore =
          typeof selectedAngle?.score === "number" && Number.isFinite(selectedAngle.score)
            ? selectedAngle.score
            : undefined;

        const isBlocked = Boolean(
          result.data.isBlocked ||
          content?.status === "needs-review" ||
          metadata?.blockedReason
        );
        const blockedReason =
          result.data.blockedReason ||
          (typeof metadata?.blockedReason === "string" ? metadata.blockedReason : undefined);
        const blockingCodes =
          result.data.blockingCodes ||
          (Array.isArray(metadata?.blockingCodes)
            ? (metadata.blockingCodes as string[])
            : undefined);
        const blockedStatements =
          result.data.blockedStatements ||
          (Array.isArray(metadata?.blockedStatements)
            ? (metadata.blockedStatements as string[])
            : undefined);
        const blockedDraftText =
          result.data.blockedDraftText ||
          (typeof metadata?.blockedDraftText === "string" ? metadata.blockedDraftText : undefined);
        const lengthAdvisory =
          result.data.lengthAdvisory ||
          (metadata?.lengthAdvisory as LengthAdvisory | undefined);

        if (!canonicalText && !isBlocked) {
          setErrorMessage("The generated canonical thought is unavailable.");
        }

        const variants = result.data.variants ?? {};
        const firstDrafted = STUDIO_PLATFORMS.find((p) => Boolean(variants[p]?.text?.trim()));
        const platformErrors = (metadata as Record<string, unknown> | undefined)?.platformErrors as
          | Record<string, string>
          | undefined;

        if (blockedDraftText) {
          setEditedBlockedTexts((prev) => ({
            ...prev,
            [`${content?._id || "new"}::${firstDrafted ?? "linkedin"}`]: blockedDraftText,
          }));
        }

        setOutput({
          canonicalText,
          title: content?.title,
          contentId: content?._id,
          quality: gate && typeof gate.passed === "boolean"
            ? { passed: gate.passed, rewrote: gate.rewrote === true }
            : null,
          hookFormulaId,
          angleScore,
          provenance: (content?.metadata as Record<string, unknown> | undefined)?.generation as GenerationProvenance | undefined,
          variants,
          platformErrors,
          isBlocked,
          blockedReason,
          blockingCodes,
          blockedStatements,
          blockedDraftText,
          lengthAdvisory,
        });
        setActivePlatform(firstDrafted ?? "linkedin");
      } else {
        const errorMsg = result.error || "Content generation unavailable.";
        const needsProvider = isAiProviderRequiredError(result.code, errorMsg);
        setErrorRequiresAiProvider(needsProvider);
        const is503 = errorMsg.includes("503") || errorMsg.includes("LLM_SERVICE_UNAVAILABLE") || errorMsg.includes("providers failed");
        setErrorMessage(
          needsProvider
            ? "Connect a Groq or Gemini API key in Settings → AI Provider to generate or regenerate drafts."
            : is503
              ? "AI generation service is temporarily busy. Transient upstream load prevented completion. Please click 'Create Posts' to retry."
              : errorMsg,
        );
      }
    } catch {
      setErrorMessage("Content synthesis encountered an error.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleEditorialOverride = async () => {
    if (!publicationId || !overrideAcknowledged) return;
    try {
      const res = await fetch(`/api/publications/${publicationId}/editorial-override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledgement: true, findings: [] }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "Override failed");
        return;
      }
      setOverrideAcknowledged(false);
    } catch (e) {
      alert("Override failed");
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
    // Planned/unsupported platforms never open a composer or log an action.
    if (!isPlatformActive(platform)) return;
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

  const openScheduleModal = (v: {
    variantId?: string;
    platform: SocialPlatform;
    text: string;
    originalText?: string;
    origin?: string;
    validated?: boolean;
    mediaUrl?: string;
  }) => {
    // Only the active platform can be scheduled from this workspace.
    if (!isPlatformActive(v.platform)) return;
    // Default to 30 minutes in future
    setScheduledDateTime(localIsoFromNow(30));
    setReminderOffset(15);
    const initialMediaUrl = v.mediaUrl || mediaAssets[0]?.publicUrl || undefined;
    setSchedulingVariant({ ...v, originalText: v.originalText ?? v.text, mediaUrl: initialMediaUrl });
    setScheduleSuccess(null);
    setErrorMessage(null);

    // Auto-detect if API delivery is available for this platform AND content is model-verified
    const account =
      connectedSocialAccounts.find((a) => a.platform === v.platform && a.isActive) ??
      connectedSocialAccounts.find((a) => a.platform === v.platform);
    const hasMedia = mediaAssets.length > 0 || !!initialMediaUrl;
    const isAccountReady = Boolean(
      account &&
      account.status !== "attention_required" &&
      account.status !== "expired" &&
      account.status !== "error" &&
      account.hasApiAuth &&
      account.publishingSupported &&
      !(v.platform === "instagram" && !hasMedia)
    );
    const isEdited = (v.text || "").trim() !== (v.originalText || "").trim();
    const isContentEligible = v.origin === "model" && v.validated === true && !isEdited;
    setDeliveryMode(isContentEligible && isAccountReady ? "api" : "assisted");
  };

  const applyTimePreset = (minutesFromNow: number) => {
    setScheduledDateTime(localIsoFromNow(minutesFromNow));
  };

  const applyTomorrowPreset = (hour: number) => {
    setScheduledDateTime(localIsoTomorrow(hour));
  };

  const handleConfirmSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingVariant || !scheduledDateTime || isScheduling) return;
    // Defense in depth: no planned or unsupported platform may be scheduled.
    if (!isPlatformActive(schedulingVariant.platform)) return;

    try {
      setIsScheduling(true);
      setErrorMessage(null);

      const targetDate = new Date(scheduledDateTime);
      if (targetDate.getTime() <= Date.now()) {
        throw new Error("Please select a future time for scheduling.");
      }

      const isDet = schedulingVariant.origin === "deterministic";
      const isEd = schedulingVariant.text.trim() !== (schedulingVariant.originalText || "").trim();
      const isModelElig = schedulingVariant.origin === "model" && Boolean(schedulingVariant.validated) && !isEd;
      if (deliveryMode === "api" && !isModelElig) {
        throw new Error(
          isDet
            ? "Deterministic preview content cannot be published autonomously. Use Assisted mode."
            : "Edited content requires manual confirmation. Use Assisted mode.",
        );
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
          title: (output?.title || prompt).trim() || undefined,
          idea: prompt.trim() || undefined,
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
      <div className="flex flex-col gap-6 py-20" role="status" aria-live="polite">
        <div className="flex items-center gap-2.5">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--dash-accent)]" />
          <p className="dash-eyebrow">Loading your post</p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="dash-skeleton-line h-3 w-40" />
          <div className="dash-skeleton-line h-3 w-full" />
          <div className="dash-skeleton-line h-3 w-[88%]" />
          <div className="dash-skeleton-line h-3 w-[64%]" />
        </div>
      </div>
    );
  }

  if (publication) {
    const platform = publication.platform || variant?.platform || "linkedin";
    const config = getPlatformConfig(platform);
    // Legacy X / Instagram publications stay readable as historical records,
    // but every publishing action is locked for non-active platforms.
    const platformIsActive = isPlatformActive(platform);
    const comingSoonPlatform = isPlatformComingSoon(platform)
      ? (platform as ComingSoonPlatform)
      : null;
    const charCount = editedText.length;
    const budget = readBudget(editedText, config);
    const isOverLimit = budget.state === "over";
    const isNearLimit = budget.state === "warn";

    const steps = [
      {
        id: "prepare",
        n: "01",
        label: "Prepare",
        copy: "SOCIQ wrote this draft in your voice.",
        done: true,
        active: false,
      },
      {
        id: "inspect",
        n: "02",
        label: "Inspect",
        copy: platformIsActive
          ? "Read it, edit it, check the character budget."
          : "Read the saved copy and its character budget.",
        done: publishConfirmed,
        active: !publishConfirmed,
      },
      {
        id: "publish",
        n: "03",
        label: "Publish",
        copy: platformIsActive
          ? "Copy it, open the composer, confirm it went out."
          : "Historical record only. Publishing on this channel is unavailable.",
        done: publishConfirmed,
        active: false,
      },
    ];

    return (
      <FadeIn delay={30}>
        <div className="flex flex-col gap-8">
          {/* Header */}
          <header className="flex flex-col justify-between gap-4 border-b border-[var(--dash-divider)] pb-5 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2.5">
                <PlatformChip platform={platform} />
                <span className="dash-eyebrow">
                  {platformIsActive ? "Review & publish" : "Historical record"}
                </span>
              </div>
              <h1 className="dash-display text-[clamp(2rem,4vw,2.7rem)] text-[var(--dash-text-primary)]">
                Here&apos;s what SOCIQ came up with.
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`dash-chip ${
                  publication.status === "user_published"
                    ? "border-[var(--dash-success)]/40 text-[var(--dash-success)]"
                    : publication.status === "ready_to_publish"
                      ? "border-[var(--dash-accent)]/40 text-[var(--dash-accent)] motion-safe:animate-pulse"
                      : ""
                }`}
              >
                {PUBLICATION_STATUS_LABEL[publication.status] ??
                  publication.status.toUpperCase()}
              </span>
            </div>
          </header>

          {/* Read-only historical record for a planned / unsupported channel */}
          {!platformIsActive && (
            <div className="flex flex-col gap-2">
              <p className="dash-eyebrow text-[var(--dash-text-secondary)]">
                Historical record · read only
              </p>
              {comingSoonPlatform ? (
                <PlatformAvailabilityNote platform={comingSoonPlatform} />
              ) : (
                <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                  This channel is not currently supported. The draft is kept for reference and cannot be published from SOCIQ.
                </p>
              )}
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 border-l-[3px] border-l-[var(--dash-danger)] bg-[var(--dash-danger)]/[0.06] px-4 py-3.5"
            >
              <span className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--dash-text-primary)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dash-danger)]" />
                {errorMessage}
              </span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss message"
                className="shrink-0 text-[var(--dash-danger)] transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-danger)]/40 rounded-sm"
              >
                ×
              </button>
            </div>
          )}

          {/* Media Required / Attached Banner */}
          {platformIsActive && config.requiresMedia && mediaAssets.length === 0 && (
            <div className="flex items-start gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-warning)]/30 border-l-[3px] border-l-[var(--dash-warning)] bg-[var(--dash-warning)]/[0.07] px-4 py-3.5">
              <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dash-warning)]" />
              <div className="flex flex-col gap-1 text-[13px]">
                <span className="font-semibold text-[var(--dash-text-primary)]">
                  Media Required for {config.displayName}
                </span>
                <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                  Instagram posts require an image or carousel asset. Ensure you attach visual creative when publishing.
                </p>
              </div>
            </div>
          )}

          {/* The three-step human-in-the-loop rail */}
          <ol className="grid grid-cols-1 gap-px overflow-hidden rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-divider)] sm:grid-cols-3">
            {steps.map((step) => (
              <li
                key={step.id}
                className="flex items-start gap-3 bg-[var(--dash-surface-solid)] px-4 py-3.5"
              >
                <span
                  className={`dash-figure mt-px flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                    step.done
                      ? "border-[var(--dash-success)]/50 bg-[var(--dash-success)]/10 text-[var(--dash-success)]"
                      : step.active
                        ? "border-[var(--dash-accent)]/50 bg-[var(--dash-accent)]/10 text-[var(--dash-accent)]"
                        : "border-[var(--dash-divider-strong)] text-[var(--dash-text-tertiary)]"
                  }`}
                >
                  {step.done ? <Check className="h-3 w-3" /> : step.n}
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-[var(--dash-text-primary)]">
                    {step.label}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-snug text-[var(--dash-text-secondary)]">
                    {step.copy}
                  </span>
                </span>
              </li>
            ))}
          </ol>

          <div className="grid grid-cols-1 gap-y-8 xl:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] xl:gap-x-10">
            {/* ── The draft itself ── */}
            <section aria-label="Post content" className="min-w-0 xl:col-start-1">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dash-divider)] pb-3">
                <span className="dash-label mb-0">Post Content</span>
                <span
                  className={`dash-figure text-[11px] font-semibold ${
                    isOverLimit
                      ? "text-[var(--dash-danger)]"
                      : isNearLimit
                        ? "text-[var(--dash-warning)]"
                        : "text-[var(--dash-text-tertiary)]"
                  }`}
                >
                  {charCount} / {config.charLimit}
                </span>
              </div>

              <div className="mt-4 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-5 transition-colors focus-within:border-[var(--dash-accent-strong)] sm:p-6">
                <textarea
                  rows={8}
                  value={editedText}
                  onChange={(e) =>
                    setEditedTexts((prev) => ({ ...prev, [draftKey(activePlatform)]: e.target.value }))}
                  readOnly={!platformIsActive}
                  placeholder={`Your ${config.displayName} content will appear here...`}
                  aria-label="Post content"
                  className="w-full max-w-[68ch] resize-none bg-transparent font-sans text-[14px] leading-[1.6] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden"
                />

                <div className="mt-5 flex flex-col gap-3 border-t border-[var(--dash-divider)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[11.5px] leading-snug text-[var(--dash-text-tertiary)]">
                    {config.notes}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveTextEdit}
                    disabled={!platformIsActive || isSavingEdit || editedText === (variant?.text || "")}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-sm text-[11.5px] font-semibold text-[var(--dash-accent)] transition-colors hover:text-[var(--dash-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSavingEdit ? "Saving…" : copiedKey === "save_success" ? "Saved!" : "Save edits"}
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <BudgetMeter
                  count={budget.count}
                  limit={budget.limit}
                  state={budget.state}
                />
              </div>

              {content?.canonicalText && (
                <div className="mt-6 border-l-2 border-[var(--dash-divider-strong)] pl-4">
                  <p className="dash-eyebrow">Canonical thought</p>
                  <p className="mt-2 max-w-[62ch] text-[13px] leading-relaxed text-[var(--dash-text-secondary)]">
                    {content.canonicalText}
                  </p>
                </div>
              )}
            </section>

            {/* ── The assisted actions ── */}
            <aside className="flex min-w-0 flex-col gap-5 xl:col-start-2 xl:border-l xl:border-[var(--dash-divider)] xl:pl-8">
              <div className="rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-5">
                <div className="flex flex-col gap-1">
                  <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                    {platformIsActive ? "Ready to Publish" : "Reference draft"}
                  </span>
                  <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                    {platformIsActive
                      ? "Copy your content, open the native composer, and post."
                      : "Kept from an earlier record. This channel is not currently supported for publishing."}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {/* Copy Button */}
                  <button
                    type="button"
                    onClick={() => copyToClipboard(editedText, "assisted_copy")}
                    className="dash-btn dash-btn-secondary h-10 px-4 text-[12px]"
                  >
                    {copiedKey === "assisted_copy" ? (
                      <>
                        <Check className="h-4 w-4 text-[var(--dash-success)]" />
                        <span>{config.copiedLabel}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>{config.copyLabel}</span>
                      </>
                    )}
                  </button>

                  {/* Open Platform Button — only for the active channel */}
                  {platformIsActive && (
                    <button
                      type="button"
                      onClick={() => handleOpenPlatform(publication._id, platform)}
                      className="dash-btn dash-btn-primary h-10 px-4 text-[12px]"
                    >
                      <span>{config.openLabel}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {!platformIsActive && comingSoonPlatform && (
                  <div className="mt-4">
                    <PlatformAvailabilityNote platform={comingSoonPlatform} compact />
                  </div>
                )}
              </div>

              {/* User Confirmation Step */}
              <div
                className={`rounded-[var(--dash-radius-lg)] border p-5 transition-colors ${
                  publishConfirmed
                    ? "border-[var(--dash-success)]/40 bg-[var(--dash-success)]/[0.06]"
                    : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)]"
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex items-start gap-3">
                    {publishConfirmed ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--dash-success)]" />
                    ) : (
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--dash-text-tertiary)]" />
                    )}
                    <div className="flex flex-col gap-1">
                      <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                        {publishConfirmed
                          ? "Post Confirmed & Logged"
                          : platformIsActive
                            ? "Did you publish this post on " + config.displayName + "?"
                            : "Publication status"}
                      </span>
                      <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                        {publishConfirmed
                          ? "Marked as Published. Your analytics and calendar have been updated."
                          : platformIsActive
                            ? "Confirming updates your workspace publishing record."
                            : "This is a historical record from a channel that is not currently supported."}
                      </p>
                    </div>
                  </div>

                  {!publishConfirmed && !platformIsActive && (
                    <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                      Publishing confirmation is unavailable for this channel. No action is required.
                    </p>
                  )}

                  {!publishConfirmed && platformIsActive && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleConfirmPublished}
                        disabled={isConfirmingPublish}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dash-success)]/45 bg-[var(--dash-success)]/10 px-4 py-2 text-[12px] font-semibold text-[var(--dash-success)] transition-colors hover:bg-[var(--dash-success)]/20 active:scale-[0.98] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-success)]/45"
                      >
                        {isConfirmingPublish ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Confirming…</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>I have published this post</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onNavigateToCalendar}
                        className="rounded-full px-3.5 py-2 text-[12px] font-medium text-[var(--dash-text-secondary)] transition-colors hover:text-[var(--dash-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40"
                      >
                        Not yet
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </FadeIn>
    );
  }

  // ─── RENDER: Generator Studio View ────────────────────────
  const draftedCount = output
    ? STUDIO_PLATFORMS.filter((p) => Boolean(output.variants[p]?.text?.trim())).length
    : 0;

  const onSwitcherKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    key: SocialPlatform,
  ) => {
    const index = STUDIO_PLATFORMS.indexOf(key);
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      next = (index + 1) % STUDIO_PLATFORMS.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      next = (index - 1 + STUDIO_PLATFORMS.length) % STUDIO_PLATFORMS.length;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = STUDIO_PLATFORMS.length - 1;
    }
    if (next < 0) return;
    e.preventDefault();
    const target = STUDIO_PLATFORMS[next];
    setActivePlatform(target);
    window.requestAnimationFrame(() => {
      document.getElementById(`studio-tab-${target}`)?.focus();
    });
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8">
        <DashboardPageIntro
          eyebrow="Studio"
          title={prompt ? "Here's what SOCIQ came up with" : "Start with an idea"}
          description="Write a thought, a link, or a headline. SOCIQ will shape it into a LinkedIn post in your voice."
        />

        {/* Global Error */}
        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 border-l-[3px] border-l-[var(--dash-danger)] bg-[var(--dash-danger)]/[0.06] px-4 py-3.5"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dash-danger)]" />
              <span className="text-[13px] leading-relaxed text-[var(--dash-text-primary)]">
                {errorMessage}
              </span>
            </div>
            {errorRequiresAiProvider && onNavigateToAiSettings && (
              <button
                type="button"
                onClick={onNavigateToAiSettings}
                className="dash-btn dash-btn-secondary h-8 shrink-0 px-3 text-[12px]"
              >
                Set up API key
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-y-10 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] xl:gap-x-12">
          {/* ─── LEFT: the canonical thought ─────────────────── */}
          <section aria-label="Canonical thought" className="min-w-0 xl:col-start-1 xl:row-start-1">
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--dash-divider)] pb-3">
              <p className="dash-eyebrow">Canonical thought</p>
              {output?.angleScore !== undefined && (
                <p className="dash-figure text-[11px] font-semibold text-[var(--dash-text-tertiary)]">
                  {output.angleScore.toFixed(1)}{" "}
                  <span className="font-normal text-[var(--dash-text-tertiary)]">angle fit</span>
                </p>
              )}
            </div>

            <form onSubmit={handleGenerate} className="mt-4">
              <div className="rounded-[var(--dash-radius-xl)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-5 shadow-[var(--dash-shadow-sm)] transition-colors focus-within:border-[var(--dash-accent-strong)] sm:p-7">
                <label htmlFor="studio-idea" className="sr-only">
                  Post idea prompt
                </label>
                <textarea
                  id="studio-idea"
                  rows={6}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. Why autonomous AI coding agents are transforming developer workflows..."
                  className="w-full resize-none bg-transparent text-[16px] leading-[1.62] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden"
                />

                <div className="mt-5 flex flex-col gap-4 border-t border-[var(--dash-divider)] pt-5">
                  {/* Optional Context */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="studio-context" className="dash-label mb-0">
                      Context <span className="font-normal text-[var(--dash-text-tertiary)]">(optional)</span>
                    </label>
                    <input
                      id="studio-context"
                      type="text"
                      value={optionalContext}
                      onChange={(e) => setOptionalContext(e.target.value)}
                      disabled={isGenerating}
                      placeholder="Audience, key takeaway, or personal story to weave in..."
                      className="dash-field h-9 text-[13px] disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>

                  {/* Simple Depth Selector */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="content-depth" className="dash-label mb-0">
                        Post Length
                      </label>
                      <span className="dash-eyebrow">Default: Detailed</span>
                    </div>
                    <select
                      id="content-depth"
                      value={selectedDepth}
                      onChange={(e) => {
                        const next = e.target.value as ContentDepth;
                        setSelectedDepth(next);
                        if (next === "custom") setShowAdvanced(true);
                      }}
                      disabled={isGenerating}
                      className="dash-field h-9 py-0 pr-8 text-[12.5px] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="detailed">Detailed (1,500–2,200 chars) • Recommended for LinkedIn</option>
                      <option value="standard">Standard (1,000–1,500 chars)</option>
                      <option value="quick">Quick thought (600–900 chars)</option>
                      <option value="deep_dive">Deep dive (2,200–2,800 chars)</option>
                      <option value="custom">Custom target range…</option>
                    </select>
                  </div>

                  {/* Expandable Advanced Options */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowAdvanced((prev) => !prev)}
                      aria-expanded={showAdvanced}
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${showAdvanced ? "rotate-180" : ""}`}
                      />
                      <span>Advanced options</span>
                    </button>

                    {showAdvanced && (
                      <div className="mt-3 flex flex-col gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] p-4">
                        {/* Hook Style */}
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="hook-style" className="dash-label mb-0">
                            Hook Formula
                          </label>
                          <select
                            id="hook-style"
                            value={hookStyle}
                            onChange={(e) => setHookStyle(e.target.value)}
                            disabled={isGenerating}
                            className="dash-field h-9 py-0 pr-8 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <option value="auto">Automatic (Best fit)</option>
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
                        </div>

                        {/* Custom range controls if selected */}
                        {selectedDepth === "custom" && (
                          <div className="flex flex-wrap items-center gap-3 text-[12px]">
                            <span className="font-semibold text-[var(--dash-text-primary)]">Custom Bounds:</span>
                            <div className="flex items-center gap-2">
                              <label htmlFor="custom-min" className="text-[11px] text-[var(--dash-text-secondary)]">Min:</label>
                              <input
                                id="custom-min"
                                type="number"
                                min={200}
                                max={5000}
                                value={customMinChars}
                                onChange={(e) => setCustomMinChars(Number(e.target.value))}
                                className="dash-field h-7 w-20 py-0 text-[11px] font-[var(--font-geist-mono),monospace]"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <label htmlFor="custom-max" className="text-[11px] text-[var(--dash-text-secondary)]">Max:</label>
                              <input
                                id="custom-max"
                                type="number"
                                min={200}
                                max={5000}
                                value={customMaxChars}
                                onChange={(e) => setCustomMaxChars(Number(e.target.value))}
                                className="dash-field h-7 w-20 py-0 text-[11px] font-[var(--font-geist-mono),monospace]"
                              />
                            </div>
                            <span className="text-[11px] text-[var(--dash-text-tertiary)]">characters</span>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                      <label className="flex items-center gap-1.5">
                        <span>Writing mode</span>
                        <select
                          value={writingModeOverride}
                          onChange={(e) =>
                            setWritingModeOverride(e.target.value as "workspace" | "simple" | "advanced")
                          }
                          className="dash-field h-7 px-2 text-[11px]"
                        >
                          <option value="workspace">Workspace default</option>
                          <option value="simple">Simple &amp; Conversational</option>
                          <option value="advanced">Advanced &amp; Professional</option>
                        </select>
                      </label>
                      {writingModeOverride !== "workspace" && (
                        <>
                          <label className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={useEmojisOverride}
                              onChange={(e) => setUseEmojisOverride(e.target.checked)}
                            />
                            Emojis
                          </label>
                          <label className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={highlightOverride}
                              onChange={(e) => setHighlightOverride(e.target.checked)}
                            />
                            Highlight
                          </label>
                          <label className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={includeHashtagsOverride}
                              onChange={(e) => setIncludeHashtagsOverride(e.target.checked)}
                            />
                            Hashtags
                          </label>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <p className="text-[12px] text-[var(--dash-text-tertiary)]">
                      Target: <span className="font-semibold text-[var(--dash-text-primary)]">{DEPTH_CONFIGS[selectedDepth]?.label ?? "Detailed"}</span> ({DEPTH_CONFIGS[selectedDepth]?.minChars ?? customMinChars}–{DEPTH_CONFIGS[selectedDepth]?.maxChars ?? customMaxChars} chars)
                    </p>
                    <GradientButton
                      type="submit"
                      variant="orange"
                      disabled={isGenerating || !prompt.trim()}
                      className="h-10 shrink-0 px-6 text-[13px] w-full sm:w-auto"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Synthesizing draft…</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Create Posts</span>
                        </>
                      )}
                    </GradientButton>
                  </div>
                </div>
              </div>
            </form>

            {/* The generated canonical thesis */}
            {isGenerating ? (
              <div className="mt-6 flex flex-col gap-3" role="status" aria-live="polite">
                <span className="sr-only">Writing your post…</span>
                <div className="dash-skeleton-line h-3 w-28" aria-hidden="true" />
                <div className="dash-skeleton-line h-3 w-full" aria-hidden="true" />
                <div className="dash-skeleton-line h-3 w-[92%]" aria-hidden="true" />
                <div className="dash-skeleton-line h-3 w-[68%]" aria-hidden="true" />
              </div>
            ) : output ? (
              <div className="mt-7 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="dash-eyebrow text-[var(--dash-accent)]">Topic Angle</p>
                  {output.quality && !output.quality.passed ? (
                    <p className="dash-eyebrow text-[var(--dash-warning)]">NEEDS A QUICK REVIEW</p>
                  ) : output.quality ? (
                    <p className="dash-eyebrow text-[var(--dash-success)]">WRITTEN IN YOUR VOICE</p>
                  ) : (
                    <p className="dash-eyebrow text-[var(--dash-success)]">READY</p>
                  )}
                </div>
                {output.hookFormulaId && (
                  <p className="dash-eyebrow">Hook: {output.hookFormulaId}</p>
                )}
                {output.canonicalText ? (
                  <>
                    <p className="max-w-[62ch] text-[15px] leading-[1.6] text-[var(--dash-text-primary)]">
                      {output.canonicalText}
                    </p>
                    {output.variants?.linkedin?.text && (
                      <p className="text-[11px] text-[var(--dash-text-tertiary)]">
                        LinkedIn Little Text transport:{" "}
                        {buildLinkedInPreview(output.variants.linkedin.text).hashtags.length} hashtag(s) formatted,{" "}
                        {buildLinkedInPreview(output.variants.linkedin.text).commentaryLength}/3000 chars.
                      </p>
                    )}
                  </>
                ) : (
                  <p role="status" className="text-[13px] text-[var(--dash-text-tertiary)]">
                    Canonical thought unavailable.
                  </p>
                )}
              </div>
            ) : null}
          </section>

          {/* ─── RIGHT: the platform variants ────────────────── */}
          <aside
            aria-label="Platform variants"
            className="min-w-0 xl:col-start-2 xl:row-start-1 xl:border-l xl:border-[var(--dash-divider)] xl:pl-10"
          >
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--dash-divider)] pb-3">
              <p className="dash-eyebrow">Platform variants</p>
              {output && (
                <p className="dash-figure text-[11px] font-semibold text-[var(--dash-text-tertiary)]">
                  {draftedCount} {draftedCount === 1 ? "draft" : "drafts"}
                </p>
              )}
            </div>

            {isGenerating ? (
              <div className="mt-4 flex flex-col gap-4" role="status" aria-live="polite">
                <span className="sr-only">Writing platform drafts…</span>
                <div className="flex flex-wrap gap-2" aria-hidden="true">
                  {STUDIO_PLATFORMS.map((key) => (
                    <div key={key} className="skeleton h-9 w-24 rounded-[var(--dash-radius-md)]" />
                  ))}
                </div>
                <div className="rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-5">
                  <div className="dash-skeleton-line h-3 w-32" aria-hidden="true" />
                  <div className="mt-4 flex flex-col gap-2.5" aria-hidden="true">
                    <div className="dash-skeleton-line h-3 w-full" />
                    <div className="dash-skeleton-line h-3 w-[94%]" />
                    <div className="dash-skeleton-line h-3 w-[76%]" />
                    <div className="dash-skeleton-line h-3 w-[48%]" />
                  </div>
                </div>
              </div>
            ) : output ? (
              <>
                {/* The switcher */}
                <div
                  role="tablist"
                  aria-label="Platform variants"
                  className="mt-4 flex flex-wrap gap-2"
                >
                  {STUDIO_PLATFORMS.map((key) => {
                    const cfg = getPlatformConfig(key);
                    const variantText = output.variants[key]?.text ?? "";
                    const hasDraft = Boolean(variantText.trim());
                    const isActive = key === activePlatform;

                    return (
                      <button
                        key={key}
                        id={`studio-tab-${key}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="studio-variant-panel"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => setActivePlatform(key)}
                        onKeyDown={(e) => onSwitcherKeyDown(e, key)}
                        className={`flex min-h-[44px] items-center gap-2 rounded-[var(--dash-radius-md)] border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/45 ${
                          isActive
                            ? "border-[var(--dash-accent)]/45 bg-[var(--dash-surface-solid)] shadow-[var(--dash-shadow-sm)]"
                            : "border-[var(--dash-divider)] hover:border-[var(--dash-divider-strong)]"
                        }`}
                      >
                        <PlatformChip platform={key} />
                        <span className="flex flex-col leading-none">
                          <span
                            className={`text-[12px] ${
                              isActive
                                ? "font-semibold text-[var(--dash-text-primary)]"
                                : "font-medium text-[var(--dash-text-secondary)]"
                            }`}
                          >
                            {cfg.displayName}
                          </span>
                          <span className="dash-figure mt-1 text-[10px] text-[var(--dash-text-tertiary)]">
                            {hasDraft
                              ? `${variantText.length} chars`
                              : output.platformErrors?.[key]
                              ? "Length notice"
                              : "No draft"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Planned channels: visible, never selectable */}
                <div className="mt-3">
                  <p className="dash-eyebrow">Also planned</p>
                  <div className="mt-2">
                    <StudioComingSoonOptions />
                  </div>
                </div>

                {/* The active variant, read as a post */}
                <div
                  id="studio-variant-panel"
                  role="tabpanel"
                  aria-labelledby={`studio-tab-${activePlatform}`}
                  className="mt-4"
                >
                  {(() => {
                    const cfg = getPlatformConfig(activePlatform);
                    const activeVariant = output.variants[activePlatform];
                    const text = activeVariant?.text ?? "";
                    const hasDraft = Boolean(text.trim());

                    if (!hasDraft) {
                      const platformError = output.platformErrors?.[activePlatform];
                      const isBlocked = Boolean(output.isBlocked || output.blockedDraftText);

                      // If this platform has a blocked draft (or LinkedIn was gated), render the Needs Review panel
                      if (isBlocked && output.blockedDraftText && (activePlatform === "linkedin" || !hasDraft)) {
                        const blockedText = editedBlockedText || output.blockedDraftText;
                        const blockedBudget = readBudget(blockedText, cfg);
                        const blockingCodes = output.blockingCodes ?? [];

                        return (
                          <div className="flex flex-col gap-4">
                            {/* Blocked / Needs Review Banner */}
                            <div className="rounded-[var(--dash-radius-lg)] border border-[var(--dash-warning)] bg-[rgba(245,158,11,0.06)] p-5">
                              <div className="flex items-start gap-3">
                                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--dash-warning)]" />
                                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="dash-chip gap-1 bg-[rgba(245,158,11,0.15)] text-[var(--dash-warning)] font-semibold text-[11px]">
                                      Needs Review · Publishing Blocked
                                    </span>
                                    <span className="text-[12px] text-[var(--dash-text-secondary)]">
                                      Some technical claims could not be verified.
                                    </span>
                                  </div>
                                  <h4 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                                    {output.blockedReason || "Some technical claims could not be verified."}
                                  </h4>
                                  <ul className="mt-1 list-disc pl-4 text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                                    {output.blockedStatements && output.blockedStatements.length > 0 && output.blockedStatements.map((stmt, idx) => (
                                      <li key={`stmt-${idx}`}>{stmt}</li>
                                    ))}
                                    {blockingCodes.includes("unsupported-claim") && (
                                      <li>
                                        <strong>Unsupported claim detected:</strong> The draft contains factual assertions, statistics, or invented metrics not grounded in verified sources.
                                      </li>
                                    )}
                                    {blockingCodes.includes("triad-overuse") && (
                                      <li>
                                        <strong>Structural pattern:</strong> Repetitive three-item list structures detected.
                                      </li>
                                    )}
                                    {blockingCodes.includes("excessive-em-dashes") && (
                                      <li>
                                        <strong>Punctuation density:</strong> High frequency of em-dashes detected.
                                      </li>
                                    )}
                                    {blockingCodes.length === 0 && (
                                      <li>Review the draft below and remove ungrounded claims or structural clichés before publishing.</li>
                                    )}
                                  </ul>
                                </div>
                              </div>
                            </div>

                            {/* Blocked Draft Editor Article */}
                            <article className="overflow-hidden rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] shadow-[var(--dash-shadow-sm)]">
                              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dash-divider)] px-5 py-3.5">
                                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                                  <PlatformChip platform={activePlatform} />
                                  <h3 className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                                    {cfg.displayName} (Draft Under Review)
                                  </h3>
                                  <span className="dash-chip text-[var(--dash-warning)] font-mono text-[11px]">
                                    Unverified Draft
                                  </span>
                                </div>
                                <span className="dash-figure text-[11px] font-semibold text-[var(--dash-text-tertiary)]">
                                  {blockedBudget.count} / {blockedBudget.limit}
                                </span>
                              </header>

                              <div className="px-5 py-4 sm:px-6 sm:py-5">
                                <label htmlFor={`studio-variant-blocked-${activePlatform}`} className="sr-only">
                                  Review and edit blocked draft content
                                </label>
                                <textarea
                                  id={`studio-variant-blocked-${activePlatform}`}
                                  rows={10}
                                  value={blockedText}
                                  onChange={(e) =>
                                    setEditedBlockedTexts((prev) => ({ ...prev, [draftKey(activePlatform)]: e.target.value }))}
                                  className="dash-field min-h-[220px] w-full resize-y font-[var(--font-geist-sans),sans-serif] text-[13.5px] leading-relaxed text-[var(--dash-text-primary)] focus:outline-none"
                                />
                              </div>

                              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] px-5 py-3 text-[12px]">
                                <div className="flex items-center gap-2 text-[var(--dash-warning)] text-[11.5px]">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>Publishing &amp; scheduling are locked until quality gate passes.</span>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => void handleGenerate()}
                                    disabled={isGenerating}
                                    className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                                  >
                                    Fix unsupported claims
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const el = document.getElementById(`studio-variant-blocked-${activePlatform}`);
                                      if (el) (el as HTMLTextAreaElement).focus();
                                    }}
                                    className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                                  >
                                    Edit draft manually
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const el = document.getElementById("studio-context");
                                      if (el) (el as HTMLInputElement).focus();
                                    }}
                                    className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                                  >
                                    Add supporting context
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleGenerate()}
                                    disabled={isGenerating}
                                    className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                                  >
                                    Recheck draft
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(blockedText, `copy-blocked-${activePlatform}`)}
                                    className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                                  >
                                    {copiedKey === `copy-blocked-${activePlatform}` ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-[var(--dash-success)]" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" />
                                        <span>Copy draft</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={true}
                                    title="Publishing is disabled while this draft is in Needs Review status"
                                    className="dash-btn dash-btn-accent h-9 px-3.5 text-[12px] opacity-40 cursor-not-allowed"
                                  >
                                    <Calendar className="h-3.5 w-3.5" />
                                    <span>Schedule (Locked)</span>
                                  </button>
                                  <label className="flex items-center gap-2 text-[11.5px] text-[var(--dash-text-secondary)]">
                                    <input
                                      type="checkbox"
                                      checked={overrideAcknowledged}
                                      onChange={(e) => setOverrideAcknowledged(e.target.checked)}
                                    />
                                    I have reviewed the flagged claims and accept responsibility for publishing this content.
                                  </label>
                                  <button
                                    type="button"
                                    disabled={!overrideAcknowledged || !publicationId}
                                    onClick={() => void handleEditorialOverride()}
                                    className="dash-btn dash-btn-accent h-9 px-3.5 text-[12px]"
                                  >
                                    <Calendar className="h-3.5 w-3.5" />
                                    <span>Continue anyway</span>
                                  </button>
                                </div>
                              </footer>
                            </article>
                          </div>
                        );
                      }

                      return (
                        <div className="flex flex-col items-start rounded-[var(--dash-radius-lg)] border border-dashed border-[var(--dash-divider-strong)] px-5 py-8">
                          <p className="dash-eyebrow">No draft</p>
                          <h3 className="dash-display mt-2 text-[1.3rem] text-[var(--dash-text-primary)]">
                            There is no {cfg.displayName} draft for this idea.
                          </h3>
                          <p className="mt-2 max-w-[50ch] text-[13px] leading-relaxed text-[var(--dash-text-secondary)]">
                            {platformError
                              ? `Validation notice: ${platformError}`
                              : "Pick a channel that has one, or write a new idea to generate a fresh set."}
                          </p>
                        </div>
                      );
                    }

                    const activeBudget = readBudget(text, cfg);

                    return (
                      <article className="overflow-hidden rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] shadow-[var(--dash-shadow-sm)]">
                        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dash-divider)] px-5 py-3.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                            <PlatformChip platform={activePlatform} />
                            <h3 className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                              {cfg.displayName}
                            </h3>
                            {cfg.requiresMedia && (
                              <span className="dash-chip gap-1 text-[var(--dash-warning)]">
                                <ImageIcon className="h-3 w-3" />
                                Media required
                              </span>
                            )}
                          </div>
                          <span className="dash-figure text-[11px] font-semibold text-[var(--dash-text-tertiary)]">
                            {activeBudget.count} / {activeBudget.limit}
                          </span>
                        </header>

                        {output.lengthAdvisory &&
                          output.lengthAdvisory.platform === activePlatform &&
                          output.lengthAdvisory.status !== "within_preferred" && (
                            <div
                              role="status"
                              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dash-warning)]/25 bg-[var(--dash-warning)]/[0.06] px-5 py-2.5 text-[12px] text-[var(--dash-text-secondary)]"
                            >
                              <span className="min-w-0">
                                <strong className="font-semibold text-[var(--dash-text-primary)]">
                                  Length note:
                                </strong>{" "}
                                {output.lengthAdvisory.message ??
                                  `${text.length.toLocaleString()} chars (preferred ${output.lengthAdvisory.preferredMinChars ?? 0}–${output.lengthAdvisory.preferredMaxChars ?? activeBudget.limit}).`}{" "}
                                You can keep, edit, or regenerate.
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleGenerate(undefined, {
                                    expandShortDraft: output.lengthAdvisory?.status === "below_preferred",
                                  })
                                }
                                disabled={isGenerating}
                                className="dash-btn dash-btn-secondary h-7 shrink-0 px-2.5 text-[11px]"
                              >
                                {output.lengthAdvisory.status === "below_preferred"
                                  ? "Try fuller draft"
                                  : "Try shorter draft"}
                              </button>
                            </div>
                          )}

                        <div className="px-5 py-4 sm:px-6 sm:py-5">
                          <label
                            htmlFor={`studio-variant-${activePlatform}`}
                            className="sr-only"
                          >
                            {cfg.displayName} post variant content
                          </label>
                          <textarea
                            id={`studio-variant-${activePlatform}`}
                            rows={8}
                            value={text}
                            onChange={(e) => {
                              const val = e.target.value;
                              setOutput((prev) => {
                                if (!prev) return prev;
                                const current = prev.variants[activePlatform];
                                if (!current) return prev;
                                const initialText = (current as { _originalText?: string })._originalText ?? current.text;
                                return {
                                  ...prev,
                                  variants: {
                                    ...prev.variants,
                                    [activePlatform]: {
                                      ...current,
                                      _originalText: initialText,
                                      text: val,
                                    },
                                  },
                                };
                              });
                            }}
                            placeholder={`Draft for ${cfg.displayName}...`}
                            className="w-full max-w-[68ch] resize-none bg-transparent font-sans text-[14px] leading-[1.6] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden"
                          />
                        </div>

                        <footer className="flex flex-col gap-3 border-t border-[var(--dash-divider)] px-5 py-3.5 sm:px-6">
                          <BudgetMeter
                            count={activeBudget.count}
                            limit={activeBudget.limit}
                            state={activeBudget.state}
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(text, activePlatform)}
                              className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                            >
                              {copiedKey === activePlatform ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[var(--dash-success)]" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>{cfg.copyLabel}</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenPlatform(undefined, activePlatform)}
                              className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                            >
                              <span>{cfg.openLabel}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openScheduleModal({
                                  variantId: activeVariant?._id,
                                  platform: activePlatform,
                                  text,
                                  originalText: (activeVariant as { _originalText?: string } | undefined)?._originalText ?? activeVariant?.text ?? text,
                                  origin: (activeVariant?.metadata?.generation as GenerationProvenance | undefined)?.origin ?? output?.provenance?.origin ?? "unknown",
                                  validated: Boolean((activeVariant?.metadata?.generation as GenerationProvenance | undefined)?.validated),
                                })
                              }
                              className="dash-btn dash-btn-accent h-9 px-3.5 text-[12px]"
                            >
                              <Calendar className="h-3.5 w-3.5" />
                              <span>Schedule</span>
                            </button>
                          </div>
                        </footer>
                      </article>
                    );
                  })()}
                </div>
              </>
            ) : (
              <>
                {/* Nothing generated yet — say what to do next. */}
                <div className="mt-4 flex flex-col items-start rounded-[var(--dash-radius-lg)] border border-dashed border-[var(--dash-divider-strong)] px-5 py-8">
                  <p className="dash-eyebrow">No drafts yet</p>
                  <h3 className="dash-display mt-2 text-[1.3rem] text-[var(--dash-text-primary)]">
                    Nothing written yet
                  </h3>
                  <p className="mt-2 max-w-[42ch] text-[13px] leading-relaxed text-[var(--dash-text-secondary)]">
                    Write an idea on the left and press Create posts. SOCIQ returns one LinkedIn
                    draft, sized to LinkedIn&apos;s character limit.
                  </p>
                </div>
                <div className="mt-6">
                  <p className="dash-eyebrow">Also planned</p>
                  <div className="mt-2">
                    <StudioComingSoonOptions />
                  </div>
                </div>
              </>
            )}
          </aside>

          {/* ─── The pressure-test rehearsal ─────────────────── */}
          {output && (
            <section
              aria-label="Pressure-test: rehearsal before scheduling"
              className="min-w-0 xl:col-span-2 xl:row-start-2"
            >
              {(() => {
                const test = getPressureTest(output);
                const cards = [
                  { title: "Supporter", lines: test.supporter },
                  { title: "Skeptic", lines: test.skeptic },
                  { title: "Operator", lines: test.operator },
                ];
                return (
                  <div className="border-t border-[var(--dash-divider)] pt-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="dash-eyebrow text-[var(--dash-accent)]">Pressure-test</p>
                      <p className="dash-eyebrow">Read-only · before you schedule</p>
                    </div>
                    <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-3">
                      {cards.map((card) => (
                        <div key={card.title} className="flex flex-col gap-2">
                          <p className="dash-eyebrow text-[var(--dash-text-secondary)]">
                            {card.title}
                          </p>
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
                    <p className="mt-5 border-t border-[var(--dash-divider)] pt-3 text-[12px] font-medium text-[var(--dash-text-secondary)]">
                      Next: {test.nextStep}
                    </p>
                  </div>
                );
              })()}
            </section>
          )}
        </div>

        {/* ─── 8. Scheduling Modal (Radix Dialog Portal) ───────── */}
        <Dialog
          open={Boolean(schedulingVariant)}
          onOpenChange={(open) => {
            if (!open) {
              setSchedulingVariant(null);
              setErrorMessage(null);
            }
          }}
        >
          <DialogContent className="max-w-md w-full bg-[var(--dash-surface-solid)] border-[var(--dash-divider)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] rounded-[var(--dash-radius-xl)] p-6 max-h-[90vh] overflow-y-auto">
            <DialogHeader className="border-b border-[var(--dash-divider)] pb-3">
              <div className="flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[var(--dash-accent)]" />
                <DialogTitle className="text-[16px] font-semibold text-[var(--dash-text-primary)]">
                  When should this go out?
                </DialogTitle>
              </div>
            </DialogHeader>

            {scheduleSuccess ? (
              <div
                role="status"
                className="flex flex-col items-center justify-center gap-2 py-8 text-center"
              >
                <CheckCircle2 className="h-10 w-10 text-[var(--dash-success)]" />
                <span className="text-[15px] font-semibold text-[var(--dash-text-primary)]">{scheduleSuccess}</span>
                <p className="text-[12px] text-[var(--dash-text-secondary)]">Your post has been added to your calendar.</p>
              </div>
            ) : schedulingVariant ? (
              <form onSubmit={handleConfirmSchedule} className="flex flex-col gap-4">
                {(() => {
                  const isDeterministic = schedulingVariant.origin === "deterministic";
                  const isEdited = schedulingVariant.text.trim() !== (schedulingVariant.originalText || "").trim();
                  const isModelEligible = schedulingVariant.origin === "model" && Boolean(schedulingVariant.validated) && !isEdited;

                  let contentEligibilityReason = "";
                  if (isDeterministic) {
                    contentEligibilityReason = "Deterministic template fallback. Autonomous publishing requires a verified AI model.";
                  } else if (isEdited) {
                    contentEligibilityReason = "Post was edited after validation. Manual edits must be published via Assisted mode.";
                  } else if (!schedulingVariant.validated) {
                    contentEligibilityReason = "Draft has not been accepted by final publishability validation.";
                  } else if (schedulingVariant.origin !== "model") {
                    contentEligibilityReason = "Content origin is not eligible for autonomous publishing.";
                  }

                  const platform = schedulingVariant.platform;
                  const account =
                    connectedSocialAccounts.find(
                      (a) => a.platform === platform && a.isActive,
                    ) ??
                    connectedSocialAccounts.find((a) => a.platform === platform);
                  const hasMedia = mediaAssets.length > 0 || !!schedulingVariant.mediaUrl;

                  let accountReadinessReason = "";
                  if (!account) {
                    accountReadinessReason = "No authorized account. Connect in Settings.";
                  } else if (account.status === "attention_required" || account.status === "expired" || account.status === "error") {
                    accountReadinessReason = "Account needs attention. Reconnect in Settings.";
                  } else if (!account.hasApiAuth) {
                    accountReadinessReason = "Handle only. Connect OAuth / API in Settings.";
                  } else if (!account.publishingSupported) {
                    accountReadinessReason = account.readiness?.reasons.includes(
                      "missing_w_member_social",
                    )
                      ? "LinkedIn needs w_member_social. Reconnect in Settings."
                      : "Account is connected but not ready for API publishing. Reconnect in Settings.";
                  } else if (platform === "instagram" && !hasMedia) {
                    accountReadinessReason = "Attach an image below to enable automatic publishing.";
                  }

                  const isAutoAvailable = isModelEligible && !accountReadinessReason;
                  const autoUnavailableReason = contentEligibilityReason || accountReadinessReason;
                  const effectiveDeliveryMode = isAutoAvailable ? deliveryMode : "assisted";

                  return (
                    <>
                      {/* Compact Status Indicator Bar */}
                      {errorMessage ? (
                        <div
                          role="alert"
                          className="flex items-center gap-2 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 bg-[var(--dash-danger)]/[0.06] px-3 py-2 text-[12px] text-[var(--dash-danger)]"
                        >
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span className="flex-1 leading-tight">{errorMessage}</span>
                        </div>
                      ) : isDeterministic ? (
                        <div
                          role="status"
                          className="flex items-center justify-between gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-warning)]/30 bg-[var(--dash-warning)]/[0.06] px-3 py-2 text-[11.5px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="dash-chip border-[var(--dash-warning)]/40 text-[var(--dash-warning)] text-[9px] font-bold shrink-0">
                              PREVIEW ONLY
                            </span>
                            <span className="truncate text-[var(--dash-text-secondary)]">
                              Deterministic template fallback (no AI key). Assisted mode required.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSchedulingVariant(null);
                              handleGenerate(undefined);
                            }}
                            className="dash-btn dash-btn-secondary shrink-0 h-6 px-2 text-[10.5px]"
                          >
                            Retry generation
                          </button>
                        </div>
                      ) : isEdited ? (
                        <div
                          role="status"
                          className="flex items-center gap-2 rounded-[var(--dash-radius-md)] border border-[var(--dash-accent)]/30 bg-[var(--dash-accent)]/[0.06] px-3 py-2 text-[11.5px]"
                        >
                          <span className="dash-chip border-[var(--dash-accent)]/40 text-[var(--dash-accent)] text-[9px] font-bold shrink-0">
                            MANUAL EDIT
                          </span>
                          <span className="text-[var(--dash-text-secondary)]">
                            Edits invalidate model validation. Assisted mode selected for manual confirmation.
                          </span>
                        </div>
                      ) : isModelEligible ? (
                        <div
                          role="status"
                          className="flex items-center justify-between gap-2 rounded-[var(--dash-radius-md)] border border-[var(--dash-success)]/30 bg-[var(--dash-success)]/[0.05] px-3 py-2 text-[11.5px]"
                        >
                          <div className="flex items-center gap-2">
                            <span className="dash-chip border-[var(--dash-success)]/40 text-[var(--dash-success)] text-[9px] font-bold shrink-0">
                              VERIFIED MODEL
                            </span>
                            <span className="text-[var(--dash-text-secondary)]">
                              Validated AI output. Eligible for autonomous publishing.
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {/* Channel preview */}
                      <div className="flex items-center justify-between rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] px-3 py-2.5 text-[12px]">
                        <div className="flex items-center gap-2">
                          <span className="dash-status-dot bg-[var(--dash-success)]" />
                          <span className="font-semibold text-[var(--dash-text-primary)]">
                            {getPlatformConfig(schedulingVariant.platform).displayName}
                          </span>
                        </div>
                        <span className="dash-eyebrow">Target Channel</span>
                      </div>

                      {/* Exact Scheduled Content Review/Edit */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <label htmlFor="schedule-text" className="dash-label mb-0">
                            Post Content (Exact Text Scheduled)
                          </label>
                          <span className="dash-eyebrow">Exact scheduled content</span>
                        </div>
                        <textarea
                          id="schedule-text"
                          rows={4}
                          value={schedulingVariant.text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSchedulingVariant({ ...schedulingVariant, text: val });
                            if (deliveryMode === "api" && val.trim() !== (schedulingVariant.originalText || "").trim()) {
                              setDeliveryMode("assisted");
                            }
                          }}
                          className="dash-field resize-none font-sans leading-relaxed"
                          required
                        />
                      </div>

                      {/* Date & Time Input */}
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="schedule-datetime" className="dash-label mb-0">
                          Date &amp; Time
                        </label>
                        <input
                          id="schedule-datetime"
                          type="datetime-local"
                          value={scheduledDateTime}
                          onChange={(e) => setScheduledDateTime(e.target.value)}
                          className="dash-field font-[var(--font-geist-mono),monospace]"
                          required
                        />
                      </div>

                      {/* Quick Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "In 30 mins", onClick: () => applyTimePreset(30) },
                          { label: "Tomorrow 9 AM", onClick: () => applyTomorrowPreset(9) },
                          { label: "Tomorrow 5 PM", onClick: () => applyTomorrowPreset(17) },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={preset.onClick}
                            className="rounded-full border border-[var(--dash-divider)] px-2.5 py-1 text-[11px] font-medium text-[var(--dash-text-secondary)] transition-colors hover:border-[var(--dash-divider-strong)] hover:text-[var(--dash-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {/* Delivery Mode Selection */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="dash-label mb-0">Delivery Mode</span>
                          {!isAutoAvailable && (
                            <span className="text-[10.5px] font-medium text-[var(--dash-text-tertiary)]">
                              Assisted only
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {/* Assisted Mode */}
                          <button
                            type="button"
                            onClick={() => setDeliveryMode("assisted")}
                            aria-pressed={effectiveDeliveryMode === "assisted"}
                            className={`flex flex-col gap-1 rounded-[var(--dash-radius-md)] border p-3 text-left transition-colors ${
                              effectiveDeliveryMode === "assisted"
                                ? "border-[var(--dash-accent)]/50 bg-[var(--dash-accent)]/[0.08]"
                                : "border-[var(--dash-divider)] hover:border-[var(--dash-divider-strong)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">Assisted</span>
                              <span className="dash-chip dash-chip-plain text-[9px]">MANUAL</span>
                            </div>
                            <span className="text-[11px] leading-snug text-[var(--dash-text-secondary)]">Review &amp; confirm before posting</span>
                          </button>

                          {/* Automatic Mode */}
                          <button
                            type="button"
                            disabled={!isAutoAvailable}
                            onClick={() => isAutoAvailable && setDeliveryMode("api")}
                            aria-pressed={effectiveDeliveryMode === "api"}
                            className={`flex flex-col gap-1 rounded-[var(--dash-radius-md)] border p-3 text-left transition-colors ${
                              !isAutoAvailable
                                ? "cursor-not-allowed border-[var(--dash-divider)] bg-[var(--dash-surface-muted)]/50 opacity-55 text-[var(--dash-text-tertiary)]"
                                : effectiveDeliveryMode === "api"
                                  ? "border-[var(--dash-accent)]/50 bg-[var(--dash-accent)]/[0.08]"
                                  : "border-[var(--dash-divider)] hover:border-[var(--dash-divider-strong)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">Automatic</span>
                              {isAutoAvailable ? (
                                <span className="dash-chip dash-chip-plain text-[9px] text-[var(--dash-success)]">
                                  API
                                </span>
                              ) : (
                                <span className="dash-chip dash-chip-plain text-[9px] text-[var(--dash-text-tertiary)]">
                                  DISABLED
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] leading-snug text-[var(--dash-text-secondary)]">
                              {isAutoAvailable ? "Autonomous API publish" : autoUnavailableReason}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Instagram Media Input */}
                      {schedulingVariant.platform === "instagram" && (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="schedule-media" className="dash-label mb-0 flex items-center justify-between gap-3">
                            <span>Image URL (Required for Instagram)</span>
                            {schedulingVariant.mediaUrl && (
                              <span className="text-[10px] font-medium normal-case tracking-normal text-[var(--dash-success)]">
                                attached
                              </span>
                            )}
                          </label>
                          <input
                            id="schedule-media"
                            type="url"
                            placeholder="https://... (public HTTPS image URL)"
                            value={schedulingVariant.mediaUrl || ""}
                            onChange={(e) =>
                              setSchedulingVariant({ ...schedulingVariant, mediaUrl: e.target.value })
                            }
                            className="dash-field font-[var(--font-geist-mono),monospace]"
                          />
                        </div>
                      )}

                      {/* Post Content Snippet */}
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="dash-label mb-0">Post Preview</span>
                          <span className="dash-eyebrow text-[10px]">
                            {schedulingVariant.text.length} chars • Exact scheduled text
                          </span>
                        </div>
                        <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] p-3 text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                          {schedulingVariant.text}
                        </div>
                      </div>
                    </>
                  );
                })()}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSchedulingVariant(null);
                        setErrorMessage(null);
                      }}
                      className="dash-btn dash-btn-quiet px-4 py-2 text-[13px]"
                    >
                      Cancel
                    </button>
                    <GradientButton
                      type="submit"
                      variant="orange"
                      disabled={isScheduling}
                      className="h-10 px-5 text-[12px]"
                    >
                      {isScheduling ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Scheduling…</span>
                        </>
                      ) : (
                        <span>Schedule post</span>
                      )}
                    </GradientButton>
                  </div>
                </form>
              ) : null}
          </DialogContent>
        </Dialog>
      </div>
    </FadeIn>
  );
}
