"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  fetchWithLocalLlmKeys,
  loadLocalLlmKeys,
  maskLocalLlmKey,
  removeLocalLlmKey,
  saveLocalLlmKey,
  updateLocalLlmKeyVerification,
  type LocalLlmKeyRecord,
} from "@/lib/client/localLlmKeys";
import {
  testLLMProviderConnection,
  validateUserLLMApiKey,
} from "@/lib/security/llmCredentialProviders";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import type { StatusView } from "@/app/types";
import type {
  AutomationFailureCategory,
  AutomationOperationalStatus,
  IPersona,
  IWorkspaceInterest,
  ISocialAccount,
  IAutomationStats,
} from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { timeAgo } from "@/app/components/format";
import FadeIn from "./FadeIn";
import DashboardPageIntro from "./DashboardPageIntro";
import SocialAccountsModal from "./SocialAccountsModal";
import StoryBankSection from "./StoryBankSection";
import TimePicker from "./TimePicker";
import VoiceProfileSection from "./VoiceProfileSection";
import { CreatorMark, PlatformChip } from "./dash/primitives";
import PlatformAvailabilityNote from "./PlatformAvailabilityNote";
import { isAiProviderRequiredError } from "./AiProviderBanner";
import { disconnectSocialAccount, formatTimeUntil } from "@/lib/dashboard/service";
import {
  COMING_SOON_PLATFORMS,
  isPlatformActive,
  isPlatformComingSoon,
  type ComingSoonPlatform,
} from "@/lib/platformAvailability";

interface SettingsTabProps {
  userName: string;
  userEmail: string;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  status: StatusView | null;
  onOpenOnboarding?: () => void;
  initialPersona?: IPersona | null;
  onPersonaChange?: (persona: IPersona) => void;
  requestedSection?: { section: SettingsSection; nonce: number } | null;
  onCredentialsChanged?: () => void;
}

type LLMProvider = "groq" | "gemini";
type LLMProviderCredentialStatus = {
  configured: boolean;
  valid: boolean;
  errorCode: string | null;
  lastVerifiedAt: string | null;
  maskedHint: string | null;
  maskedApiKey: string | null;
};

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

const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST)" },
  { value: "Australia/Adelaide", label: "Australia/Adelaide (ACST)" },
];

const OPERATIONAL_STATUS_META: Record<
  AutomationOperationalStatus,
  { label: string; dot: string; defaultMessage: string }
> = {
  disabled: {
    label: "Disabled",
    dot: "var(--dash-text-tertiary)",
    defaultMessage: "Automation is paused. Trigger runs manually when needed.",
  },
  scheduled: {
    label: "Scheduled",
    dot: "var(--dash-success)",
    defaultMessage: "Scheduler is active and waiting for the next run.",
  },
  running: {
    label: "Running",
    dot: "var(--dash-accent-strong)",
    defaultMessage: "Automation job is currently in progress.",
  },
  delayed: {
    label: "Delayed",
    dot: "var(--dash-warning)",
    defaultMessage: "A scheduled run is overdue.",
  },
  needs_attention: {
    label: "Needs attention",
    dot: "var(--dash-warning)",
    defaultMessage: "One or more automation issues require your attention.",
  },
  scheduler_unavailable: {
    label: "Scheduler unavailable",
    dot: "var(--dash-danger)",
    defaultMessage: "Background scheduler is currently unavailable.",
  },
};

const FAILURE_CATEGORY_META: Record<
  AutomationFailureCategory,
  { label: string; color: string }
> = {
  retryable: { label: "Retryable", color: "var(--dash-warning)" },
  requires_user_action: { label: "Action needed", color: "var(--dash-danger)" },
  terminal: { label: "Historical", color: "var(--dash-text-tertiary)" },
  ambiguous: { label: "Needs check", color: "var(--dash-warning)" },
};

function formatTimeHHmm(hhmm: string | undefined, fallback: string): string {
  const raw = hhmm && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hhmm) ? hhmm : fallback;
  const [hStr, mStr] = raw.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

function formatFrequencyLabel(freq: string | undefined): string {
  if (freq === "weekdays") return "Weekdays";
  if (freq === "three_per_week") return "3x / week";
  return "Daily";
}

function formatTimestampInTz(
  value: string | Date | undefined,
  timeZone: string,
  emptyLabel: string,
): string {
  if (!value) return emptyLabel;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return emptyLabel;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
}

/**
 * Account status vocabulary.
 *
 * The literal status from the API is never rewritten — each one only gets
 * a readable label and a semantic colour. Nothing here invents a state.
 */
const ACCOUNT_STATUS: Record<string, { label: string; dot: string }> = {
  connected: { label: "Connected", dot: "var(--dash-success)" },
  disconnected: { label: "Disconnected", dot: "var(--dash-text-tertiary)" },
  expired: { label: "Expired", dot: "var(--dash-warning)" },
  error: { label: "Error", dot: "var(--dash-danger)" },
  attention_required: { label: "Needs attention", dot: "var(--dash-warning)" },
  assisted_profile: { label: "Handle only", dot: "var(--dash-text-tertiary)" },
};

/* ─── Local presentation pieces ────────────────────────────────────── */

/**
 * The section header used across Settings: mono eyebrow, serif heading, a
 * short explanatory line and an optional right-hand action.
 */
function SettingsHead({
  id,
  eyebrow,
  title,
  description,
  action,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--dash-divider)] pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="dash-eyebrow">{eyebrow}</p>
        <h2
          id={id}
          className="dash-display mt-2 text-[1.45rem] text-[var(--dash-text-primary)] sm:text-[1.6rem]"
        >
          {title}
        </h2>
        <p className="mt-2 max-w-[64ch] text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
          {description}
        </p>
      </div>
      {action ? (
        <div className="flex shrink-0 items-center gap-3 sm:pb-1">{action}</div>
      ) : null}
    </div>
  );
}

/** A small mono status pill with a semantic dot. */
function StatusPill({ label, dot }: { label: string; dot: string }) {
  return (
    <span className="dash-chip dash-chip-plain shrink-0">
      <span className="dash-status-dot" style={{ backgroundColor: dot }} aria-hidden="true" />
      {label}
    </span>
  );
}

/** A select that looks like the rest of the dashboard fields. */
function SelectField({
  id,
  value,
  onChange,
  options,
  className = "",
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  className?: string;
  disabled?: boolean;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="dash-field cursor-pointer appearance-none pr-9 disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
      >
        {options.map((option) => (
          <option
            key={option}
            value={option}
            className="bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)]"
          >
            {option}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dash-text-tertiary)]"
        aria-hidden="true"
      />
    </div>
  );
}

/** A removable pill (expertise, rules, interests). */
function RemovablePill({
  label,
  onRemove,
  removeLabel,
}: {
  label: string;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dash-divider-strong)] bg-[var(--dash-surface-muted)] py-1 pl-3 pr-1 text-[12px] text-[var(--dash-text-primary)]">
      <span className="max-w-[220px] truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="dash-focus inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-danger)]"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}

/** `timeAgo` that tolerates the two shapes a timestamp arrives in. */
function safeTimeAgo(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return timeAgo(date.toISOString());
}

export type SettingsSection = "profile" | "automation" | "accounts" | "ai" | "account";

const SETTINGS_SECTIONS: Array<{ id: SettingsSection; label: string }> = [
  { id: "profile", label: "Profile & Voice" },
  { id: "automation", label: "Automation" },
  { id: "accounts", label: "Connected Accounts" },
  { id: "ai", label: "AI Provider" },
  { id: "account", label: "Account" },
];

export default function SettingsTab({
  userName,
  userEmail,
  mode,
  onModeChange,
  status,
  onOpenOnboarding,
  initialPersona,
  onPersonaChange,
  requestedSection,
  onCredentialsChanged,
}: SettingsTabProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(
    requestedSection?.section ?? "profile",
  );

  useEffect(() => {
    if (requestedSection?.section) {
      setActiveSection(requestedSection.section);
    }
  }, [requestedSection]);
  // Persona State
  const [persona, setPersona] = useState<IPersona | null>(initialPersona ?? null);
  const [name, setName] = useState(initialPersona?.name || userName || "Creator");
  const [bio, setBio] = useState(initialPersona?.bio || "");
  const [linkedinProfileUrl, setLinkedinProfileUrl] = useState(initialPersona?.linkedinProfileUrl || "");
  const [expertise, setExpertise] = useState<string[]>(initialPersona?.expertise || []);
  const [expertiseInput, setExpertiseInput] = useState("");
  const [targetAudience, setTargetAudience] = useState(initialPersona?.targetAudience || "");
  const [tone, setTone] = useState(initialPersona?.tone || "Analytical");
  const [writingStyle, setWritingStyle] = useState(initialPersona?.writingStyle || "Editorial");
  const [rules, setRules] = useState<string[]>(initialPersona?.rules || []);
  const [ruleInput, setRuleInput] = useState("");
  const [profileUrlError, setProfileUrlError] = useState<string | null>(null);

  // Interests State
  const [interests, setInterests] = useState<IWorkspaceInterest[]>([]);
  const [newInterestInput, setNewInterestInput] = useState("");
  const [isAddingInterest, setIsAddingInterest] = useState(false);

  // Social Accounts & Integration State
  const [socialAccounts, setSocialAccounts] = useState<ISocialAccount[]>([]);
  const [integrations, setIntegrations] = useState<{ linkedin?: { configured: boolean } }>({});
  const [isAccountsModalOpen, setIsAccountsModalOpen] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  // Provider keys are stored ONLY in this browser's localStorage (see
  // lib/client/localLlmKeys.ts) — never uploaded to or saved on SOCIQ
  // servers. They are sent transiently, per-request, only when the user
  // starts a generation/test from this browser.
  const groqApiKeyInputRef = useRef<HTMLInputElement>(null);
  const geminiApiKeyInputRef = useRef<HTMLInputElement>(null);
  const [llmCredentialStatus, setLLMCredentialStatus] = useState<
    Record<LLMProvider, LLMProviderCredentialStatus>
  >({
    groq: {
      configured: false,
      valid: false,
      errorCode: null,
      lastVerifiedAt: null,
      maskedHint: null,
      maskedApiKey: null,
    },
    gemini: {
      configured: false,
      valid: false,
      errorCode: null,
      lastVerifiedAt: null,
      maskedHint: null,
      maskedApiKey: null,
    },
  });
  const [isLoadingLLMCredentials, setIsLoadingLLMCredentials] = useState(true);
  const [llmCredentialAction, setLLMCredentialAction] = useState<string | null>(null);
  const [llmCredentialFeedback, setLLMCredentialFeedback] = useState<string | null>(null);
  const [storedLocalKeys, setStoredLocalKeys] = useState<LocalLlmKeyRecord>({
    groq: null,
    gemini: null,
  });
  const [revealedLocalKeys, setRevealedLocalKeys] = useState<Record<LLMProvider, boolean>>({
    groq: false,
    gemini: false,
  });
  // Providers that still have a legacy server-stored copy (pre local-only
  // storage). Surfaced so the user can purge the server copy.
  const [serverLegacyProviders, setServerLegacyProviders] = useState<LLMProvider[]>([]);

  // Status & Feedback States
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [connectedPlatform, setConnectedPlatform] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // An OAuth error is a message the user must actually see, so a background
  // reload must never wipe it. It is cleared by an explicit dismiss or by the
  // next user action, never by a data refresh.
  const pendingOAuthErrorRef = useRef<string | null>(null);

  const searchParams = useSearchParams();

  const reloadLLMCredentialStatus = async () => {
    // Primary source of truth: keys stored locally in this browser.
    const record = loadLocalLlmKeys();
    setStoredLocalKeys(record);
    const toStatus = (
      entry: LocalLlmKeyRecord[LLMProvider],
    ): LLMProviderCredentialStatus => ({
      configured: Boolean(entry),
      valid: entry ? entry.status !== "invalid" : false,
      errorCode: entry
        ? entry.status === "invalid"
          ? "INVALID_API_KEY"
          : entry.status === "rate_limited"
            ? "RATE_LIMITED"
            : null
        : null,
      lastVerifiedAt: entry?.lastVerifiedAt ?? null,
      maskedHint: entry ? maskLocalLlmKey(entry.apiKey) : null,
      maskedApiKey: entry ? maskLocalLlmKey(entry.apiKey) : null,
    });
    setLLMCredentialStatus({
      groq: toStatus(record.groq),
      gemini: toStatus(record.gemini),
    });
    setIsLoadingLLMCredentials(false);

    // Best-effort legacy check: is a copy still stored on SOCIQ servers
    // (from before local-only storage)? If so, surface a purge action.
    try {
      const response = await fetch("/api/settings/llm-credentials", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = await response.json();
      const legacy: LLMProvider[] = [];
      if (result?.credentials?.groq?.configured) legacy.push("groq");
      if (result?.credentials?.gemini?.configured) legacy.push("gemini");
      setServerLegacyProviders(legacy);
    } catch {
      // Offline / unauthenticated — the local state above already applied.
    }
  };

  /** Best-effort deletion of any legacy server-stored copy of a key. */
  const purgeServerCredentialCopy = async (provider: LLMProvider) => {
    try {
      await fetch("/api/settings/llm-credentials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
    } catch {
      // Local-only storage is already in effect; purge is opportunistic.
    }
  };

  const handleSaveLLMCredential = async (provider: LLMProvider) => {
    if (llmCredentialAction) return;
    const input =
      provider === "groq" ? groqApiKeyInputRef.current : geminiApiKeyInputRef.current;
    const apiKey = validateUserLLMApiKey(input?.value ?? "");
    if (!apiKey) {
      setLLMCredentialFeedback("Enter a valid API key (at least 8 characters).");
      return;
    }

    try {
      setLLMCredentialAction(`${provider}:save`);
      setLLMCredentialFeedback(null);
      // Stored locally in this browser only — never sent to SOCIQ servers
      // for storage. Any legacy server-stored copy is purged best-effort.
      saveLocalLlmKey(provider, apiKey);
      void purgeServerCredentialCopy(provider);
      setServerLegacyProviders((prev) => prev.filter((p) => p !== provider));

      await reloadLLMCredentialStatus();
      onCredentialsChanged?.();
      setLLMCredentialFeedback(
        `${provider === "groq" ? "Groq" : "Gemini"} key saved in this browser only — not on SOCIQ servers.`,
      );
    } catch (error) {
      setLLMCredentialFeedback((error as Error).message);
    } finally {
      if (input) input.value = "";
      setLLMCredentialAction(null);
    }
  };

  const handleTestLLMCredential = async (provider: LLMProvider) => {
    if (llmCredentialAction) return;
    const entry = loadLocalLlmKeys()[provider];
    if (!entry) {
      setLLMCredentialFeedback("Save a key in this browser before testing.");
      return;
    }
    try {
      setLLMCredentialAction(`${provider}:test`);
      setLLMCredentialFeedback(null);

      // The connection test runs directly from this browser to the provider
      // with the locally stored key — SOCIQ servers never see or save it.
      let observedStatus: number | null = null;
      const statusCapturingFetch: typeof fetch = async (input, init) => {
        const res = await fetch(input, init);
        observedStatus = res.status;
        return res;
      };
      const result = await testLLMProviderConnection(
        provider,
        entry.apiKey,
        statusCapturingFetch,
      );
      const verifiedAt = new Date().toISOString();

      if (result.success) {
        updateLocalLlmKeyVerification(provider, {
          status: "valid",
          lastVerifiedAt: verifiedAt,
        });
        setLLMCredentialFeedback(
          `${provider === "groq" ? "Groq" : "Gemini"} connection verified from this browser.`,
        );
      } else if (observedStatus === 429) {
        updateLocalLlmKeyVerification(provider, {
          status: "rate_limited",
          lastVerifiedAt: verifiedAt,
        });
        setLLMCredentialFeedback(
          "Provider rate limit reached. Your locally stored key is saved; try again shortly.",
        );
      } else if (observedStatus === 401 || observedStatus === 403) {
        updateLocalLlmKeyVerification(provider, {
          status: "invalid",
          lastVerifiedAt: verifiedAt,
        });
        setLLMCredentialFeedback(
          result.error || "The provider rejected this key. Check it with your provider.",
        );
      } else {
        setLLMCredentialFeedback(
          result.error || "Connection test failed. Check your connection and try again.",
        );
      }

      await reloadLLMCredentialStatus();
      onCredentialsChanged?.();
    } catch (error) {
      setLLMCredentialFeedback((error as Error).message);
    } finally {
      setLLMCredentialAction(null);
    }
  };

  const handleDeleteLLMCredential = async (provider: LLMProvider) => {
    if (llmCredentialAction) return;
    try {
      setLLMCredentialAction(`${provider}:delete`);
      setLLMCredentialFeedback(null);
      // Removed from this browser's local storage (and any legacy server
      // copy is purged best-effort so it exists nowhere).
      removeLocalLlmKey(provider);
      void purgeServerCredentialCopy(provider);
      setServerLegacyProviders((prev) => prev.filter((p) => p !== provider));
      await reloadLLMCredentialStatus();
      onCredentialsChanged?.();
      setLLMCredentialFeedback(
        `${provider === "groq" ? "Groq" : "Gemini"} key removed from this browser.`,
      );
    } catch (error) {
      setLLMCredentialFeedback((error as Error).message);
    } finally {
      setLLMCredentialAction(null);
    }
  };

  const handleCopyLocalKey = async (provider: LLMProvider) => {
    const entry = loadLocalLlmKeys()[provider];
    if (!entry) return;
    try {
      await navigator.clipboard.writeText(entry.apiKey);
      setLLMCredentialFeedback(
        `${provider === "groq" ? "Groq" : "Gemini"} key copied to clipboard.`,
      );
    } catch {
      setLLMCredentialFeedback("Copy failed — reveal the key and copy it manually.");
    }
  };

  // ─── Fetch Persona, Interests & Accounts ─────────────────
  const reloadData = async () => {
    try {
      if (!pendingOAuthErrorRef.current) setErrorMessage(null);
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
        onPersonaChange?.(p);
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

  // Clear the "channel connected" confirmation after a few seconds.
  useEffect(() => {
    if (!connectedPlatform) return;
    const timer = setTimeout(() => setConnectedPlatform(null), 4000);
    return () => clearTimeout(timer);
  }, [connectedPlatform]);

  // Automation Engine State
  const [automationStats, setAutomationStats] = useState<IAutomationStats | null>(null);
  const [isRetryingJobs, setIsRetryingJobs] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [automationSaveState, setAutomationSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [automationSaveError, setAutomationSaveError] = useState<string | null>(null);
  const [expandedFailureIds, setExpandedFailureIds] = useState<Record<string, boolean>>({});
  const [showResolvedFailures, setShowResolvedFailures] = useState(false);
  const [acknowledgingJobId, setAcknowledgingJobId] = useState<string | null>(null);

  useEffect(() => {
    if (automationSaveState !== "saved") return;
    const timer = setTimeout(() => setAutomationSaveState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [automationSaveState]);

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
    if (isSwitchingMode) return;
    const prevMode = mode;
    const prevStats = automationStats;
    onModeChange(newMode);
    if (prevStats) {
      setAutomationStats({ ...prevStats, activeMode: newMode });
    }
    setAutomationSaveState("saving");
    setAutomationSaveError(null);
    try {
      setIsSwitchingMode(true);
      const res = await fetchWithLocalLlmKeys("/api/automation/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: newMode }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Failed to update automation mode.");
      }
      setAutomationSaveState("saved");
      await reloadAutomationStats();
    } catch (err) {
      onModeChange(prevMode);
      setAutomationStats(prevStats);
      setAutomationSaveState("error");
      setAutomationSaveError(
        err instanceof Error ? err.message : "Failed to update automation mode.",
      );
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleAutomationPrefUpdate = async (patch: {
    dailyDiscoveryEnabled?: boolean;
    dailyDiscoveryTime?: string;
    autoPublishEnabled?: boolean;
    publishingConsent?: boolean;
    allowRejectedIdeas?: boolean;
    postingTime?: string;
    postingTimes?: string[];
    writingPreferences?: {
      writingMode?: "simple" | "advanced";
      englishComplexity?: "simple" | "advanced";
      useEmojis?: boolean;
      highlightImportantText?: boolean;
      highlightImportant?: boolean;
      includeHashtags?: boolean;
    };
    timezone?: string;
    postingFrequency?: "daily" | "weekdays" | "three_per_week";
  }) => {
    if (isSwitchingMode) return;
    const prevStats = automationStats;
    if (prevStats) {
      setAutomationStats({ ...prevStats, ...patch });
    }
    setAutomationSaveState("saving");
    setAutomationSaveError(null);
    try {
      setIsSwitchingMode(true);
      const res = await fetchWithLocalLlmKeys("/api/automation/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Failed to save automation preferences.");
      }
      setAutomationSaveState("saved");
      await reloadAutomationStats();
    } catch (err) {
      setAutomationStats(prevStats);
      setAutomationSaveState("error");
      setAutomationSaveError(
        err instanceof Error ? err.message : "Failed to save automation preferences.",
      );
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleRetryEligible = async () => {
    setIsRetryingJobs(true);
    setAutomationSaveError(null);
    try {
      const res = await fetch("/api/automation/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry_eligible" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Failed to retry eligible jobs.");
      }
      await reloadAutomationStats();
    } catch (err) {
      setAutomationSaveError(
        err instanceof Error ? err.message : "Failed to retry eligible jobs.",
      );
    } finally {
      setIsRetryingJobs(false);
    }
  };

  const handleAcknowledgeFailure = async (jobId: string) => {
    setAcknowledgingJobId(jobId);
    setAutomationSaveError(null);
    try {
      const res = await fetch("/api/automation/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "acknowledge_historical", jobIds: [jobId] }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Failed to acknowledge issue.");
      }
      await reloadAutomationStats();
    } catch (err) {
      setAutomationSaveError(
        err instanceof Error ? err.message : "Failed to acknowledge issue.",
      );
    } finally {
      setAcknowledgingJobId(null);
    }
  };

  useEffect(() => {
    if (initialPersona) {
      setPersona(initialPersona);
      setName(initialPersona.name || userName || "Creator");
      setBio(initialPersona.bio || "");
      if (initialPersona.linkedinProfileUrl) setLinkedinProfileUrl(initialPersona.linkedinProfileUrl);
      setExpertise(initialPersona.expertise || []);
      setTargetAudience(initialPersona.targetAudience || "");
      setTone(initialPersona.tone || "Analytical");
      setWritingStyle(initialPersona.writingStyle || "Editorial");
      setRules(initialPersona.rules || []);
    }
  }, [initialPersona]);

  useEffect(() => {
    reloadData();
    reloadAutomationStats();
    reloadLLMCredentialStatus();
  }, [userName]);

  // Watch for OAuth return query parameters (errors or success)
  useEffect(() => {
    if (!searchParams) return;
    const oauthError = searchParams.get("oauth_error");
    const connectedParam = searchParams.get("connected");

    if (oauthError) {
      pendingOAuthErrorRef.current = oauthError;
      setErrorMessage(oauthError);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("oauth_error");
        window.history.replaceState({}, "", url.toString());
      }
    } else if (connectedParam) {
      setConnectedPlatform(connectedParam);
      reloadData();
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("connected");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, [searchParams]);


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
      pendingOAuthErrorRef.current = null;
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
      onPersonaChange?.(data.persona);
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
      pendingOAuthErrorRef.current = null;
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
    } catch {
      setErrorMessage("Failed to remove interest.");
    }
  };

  // ─── Derived channel state ────────────────────────────────
  const linkedinAccount = socialAccounts.find((acc) => acc.platform === "linkedin") ?? null;
  const otherAccounts = socialAccounts.filter((acc) => acc.platform !== "linkedin");
  const linkedinConfigured = integrations.linkedin?.configured ?? false;
  const linkedinConfig = getPlatformConfig("linkedin");
  const linkedinReadiness = linkedinAccount?.readiness;
  const linkedinScopeMissing =
    linkedinReadiness?.reasons.includes("missing_w_member_social") ?? false;
  const linkedinAuthIncomplete = Boolean(
    linkedinAccount?.hasApiAuth && !linkedinAccount?.publishingSupported,
  );

  const linkedinStatus = (() => {
    if (!linkedinAccount) {
      return linkedinConfigured
        ? { label: "Not connected", dot: "var(--dash-text-tertiary)" }
        : { label: "Not configured", dot: "var(--dash-text-tertiary)" };
    }
    if (linkedinAuthIncomplete) {
      return { label: "Reconnect required", dot: "var(--dash-warning)" };
    }
    return ACCOUNT_STATUS[linkedinAccount.status] ?? {
      label: linkedinAccount.status,
      dot: "var(--dash-text-tertiary)",
    };
  })();

  const linkedinNeedsReconnect =
    linkedinAccount?.status === "attention_required" ||
    linkedinAccount?.status === "expired" ||
    linkedinAuthIncomplete;

  const lastRunLabel = (() => {
    const fromStats = safeTimeAgo(automationStats?.lastRunAt);
    if (fromStats) return fromStats;
    const fromStatus = safeTimeAgo(status?.lastRunAt);
    if (fromStatus) return fromStatus;
    return "Never";
  })();

  const nextRunLabel = (() => {
    if (mode === "manual") return "Manual trigger only";
    const format = (value: string | Date) => {
      const formatted = formatTimeUntil(value);
      return formatted === "soon" ? "Due now" : formatted;
    };
    if (automationStats?.nextRunAt) return format(automationStats.nextRunAt);
    if (status?.nextScheduledRun) return format(status.nextScheduledRun);
    return "Not scheduled";
  })();

  const failedJobCount = (automationStats?.failedJobs ?? 0) + (automationStats?.deadLetterJobs ?? 0);
  const hasFailures = failedJobCount > 0;

  const personaUpdatedAt = safeTimeAgo(persona?.updatedAt);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-8" role="status" aria-label="Loading your workspace settings">
        <span className="sr-only">Loading your workspace settings…</span>
        <div className="flex flex-col gap-4">
          <div className="dash-skeleton-line w-28" />
          <div className="dash-skeleton-line h-11 w-[min(420px,70%)] rounded-md" />
          <div className="dash-skeleton-line h-3 w-[min(360px,55%)]" />
        </div>
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex flex-col gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex flex-col gap-3 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-5"
              >
                <div className="dash-skeleton-line w-32" />
                <div className="dash-skeleton-line h-9 w-full rounded-md" />
                <div className="dash-skeleton-line h-3 w-[min(480px,85%)]" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-5">
              <div className="dash-skeleton-line w-28" />
              <div className="dash-skeleton-line h-9 w-full rounded-md" />
            </div>
            <div className="flex flex-col gap-3 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-5">
              <div className="dash-skeleton-line w-24" />
              <div className="dash-skeleton-line h-3 w-[min(300px,80%)]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-10">
        <DashboardPageIntro
          eyebrow="Settings"
          title="Make it sound like you"
          description="Your persona, your voice, and the channels your work goes out on. These details shape every draft SOCIQ writes."
        >
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="dash-btn dash-btn-secondary h-9 px-4 text-[12px]"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Setup guide</span>
            </button>
          )}
        </DashboardPageIntro>

        {/* Global Error Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 bg-[var(--dash-danger)]/[0.08] px-4 py-3 text-[13px] text-[var(--dash-danger)]"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => {
                pendingOAuthErrorRef.current = null;
                setErrorMessage(null);
              }}
              aria-label="Dismiss error"
              className="dash-focus shrink-0 rounded-sm text-[var(--dash-danger)] transition-opacity hover:opacity-70"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* 5-Section Settings Navigation */}
        <nav
          aria-label="Settings sections"
          className="flex flex-wrap items-center gap-1.5 border-b border-[var(--dash-divider)] pb-3"
          role="tablist"
        >
          {SETTINGS_SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveSection(sec.id)}
                className={`rounded-md px-3 py-1.5 text-[12.5px] transition-colors ${
                  active
                    ? "bg-[var(--dash-surface-muted)] font-semibold text-[var(--dash-text-primary)]"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </nav>

        <div className="flex max-w-3xl flex-col gap-12">
          {/* ══ 1. Profile & Voice ══════════════════════════════════ */}
          {activeSection === "profile" && (
            <div className="flex min-w-0 flex-col gap-12">
            {/* Writing preferences */}
            <div className="flex flex-col gap-4 rounded-lg border border-[var(--dash-divider)] p-4">
              <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">Writing preferences</p>
              <label className="flex items-center justify-between text-[12px]">
                <span>Writing mode</span>
                <select
                  value={
                    (automationStats?.writingPreferences as any)?.writingMode ??
                    automationStats?.writingPreferences?.englishComplexity ??
                    "simple"
                  }
                  disabled={isSwitchingMode}
                  onChange={(e) => {
                    const modeVal = e.target.value as "simple" | "advanced";
                    void handleAutomationPrefUpdate({
                      writingPreferences: {
                        ...(automationStats?.writingPreferences ?? {}),
                        writingMode: modeVal,
                        englishComplexity: modeVal,
                      },
                    });
                  }}
                  className="dash-field h-9 px-2.5 text-[12px]"
                >
                  <option value="simple">Simple & Conversational</option>
                  <option value="advanced">Advanced & Professional</option>
                </select>
              </label>
              {[
                { key: "useEmojis", label: "Use emojis" },
                { key: "highlightImportantText", legacyKey: "highlightImportant", label: "Highlight important text" },
                { key: "includeHashtags", label: "Include hashtags" },
              ].map((opt) => {
                const wp = automationStats?.writingPreferences as Record<string, unknown> | undefined;
                const checked = Boolean(
                  wp?.[opt.key] ?? (opt.legacyKey ? wp?.[opt.legacyKey] : undefined) ?? opt.key === "includeHashtags",
                );
                return (
                  <label key={opt.key} className="flex items-center justify-between text-[12px]">
                    <span>{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isSwitchingMode}
                      onChange={(e) =>
                        void handleAutomationPrefUpdate({
                          writingPreferences: {
                            ...(automationStats?.writingPreferences ?? {}),
                            [opt.key]: e.target.checked,
                            ...(opt.legacyKey ? { [opt.legacyKey]: e.target.checked } : {}),
                          },
                        })
                      }
                    />
                  </label>
                );
              })}
            </div>

            {/* Replay product tour */}
            <div className="flex items-center justify-between rounded-lg border border-[var(--dash-divider)] p-4">
              <div>
                <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">Product tour</p>
                <p className="text-[12px] text-[var(--dash-text-secondary)]">Replay the walkthrough anytime.</p>
              </div>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("sociq:replay-tour"))}
                className="dash-btn dash-btn-secondary h-9"
              >
                Replay product tour
              </button>
            </div>

            {/* ─── 1. Creator persona & voice ──────────────────── */}
            <form onSubmit={handleSavePersona} className="flex flex-col gap-6">
              <SettingsHead
                id="settings-persona-heading"
                eyebrow="Voice"
                title="Creator persona"
                description="The autonomous engine uses these attributes to evaluate and synthesize content."
                action={
                  saveSuccess ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="inline-flex items-center gap-1.5 text-[11px] font-[var(--font-geist-mono),monospace] font-semibold text-[var(--dash-success)]"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Saved</span>
                    </span>
                  ) : undefined
                }
              />

              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {/* Name */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-persona-name" className="dash-label">
                      Persona name
                    </label>
                    <input
                      id="settings-persona-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rahul Kumar or TechAuthority"
                      className="dash-field"
                      required
                    />
                  </div>

                  {/* Target Audience */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-target-audience" className="dash-label">
                      Target audience
                    </label>
                    <input
                      id="settings-target-audience"
                      type="text"
                      value={targetAudience}
                      onChange={(e) => setTargetAudience(e.target.value)}
                      placeholder="e.g. AI engineers, technical founders"
                      className="dash-field"
                    />
                  </div>
                </div>

                {/* Bio */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-bio" className="dash-label">
                    Bio / identity context
                  </label>
                  <textarea
                    id="settings-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="e.g. Autonomous systems architect and AI infrastructure engineer focused on runtime efficiency."
                    className="dash-field resize-y leading-relaxed"
                  />
                </div>

                {/* LinkedIn Profile Reference */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-4">
                    <label htmlFor="settings-linkedin-url" className="dash-label mb-0">
                      LinkedIn profile reference
                    </label>
                    <span className="text-[10.5px] text-[var(--dash-text-tertiary)]">
                      Optional · context only
                    </span>
                  </div>
                  <input
                    id="settings-linkedin-url"
                    type="url"
                    value={linkedinProfileUrl}
                    onChange={(e) => {
                      setLinkedinProfileUrl(e.target.value);
                      if (profileUrlError) setProfileUrlError(null);
                    }}
                    onBlur={() => {
                      const value = linkedinProfileUrl.trim();
                      if (!value) {
                        setProfileUrlError(null);
                        return;
                      }
                      try {
                        const parsed = new URL(value);
                        setProfileUrlError(
                          parsed.protocol === "http:" || parsed.protocol === "https:"
                            ? null
                            : "Use a full http:// or https:// address.",
                        );
                      } catch {
                        setProfileUrlError("That does not look like a full profile address.");
                      }
                    }}
                    placeholder="e.g. https://www.linkedin.com/in/yourprofile"
                    aria-invalid={profileUrlError ? true : undefined}
                    aria-describedby={profileUrlError ? "settings-linkedin-url-error" : "settings-linkedin-url-hint"}
                    className={`dash-field ${profileUrlError ? "border-[var(--dash-danger)]" : ""}`}
                  />
                  {profileUrlError ? (
                    <p
                      id="settings-linkedin-url-error"
                      role="alert"
                      className="text-[11.5px] text-[var(--dash-danger)]"
                    >
                      {profileUrlError}
                    </p>
                  ) : (
                    <p
                      id="settings-linkedin-url-hint"
                      className="text-[11.5px] leading-relaxed text-[var(--dash-text-tertiary)]"
                    >
                      Used to guide persona voice and expertise. To publish automatically to LinkedIn,
                      connect the account under Channels.
                    </p>
                  )}
                </div>

                {/* Tone & Writing Style */}
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-tone" className="dash-label">
                      Editorial tone
                    </label>
                    <SelectField
                      id="settings-tone"
                      value={tone}
                      onChange={setTone}
                      options={TONE_OPTIONS}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-writing-style" className="dash-label">
                      Writing style
                    </label>
                    <SelectField
                      id="settings-writing-style"
                      value={writingStyle}
                      onChange={setWritingStyle}
                      options={STYLE_OPTIONS}
                    />
                  </div>
                </div>

                {/* Expertise Tags */}
                <div className="flex flex-col gap-2">
                  <label htmlFor="settings-expertise" className="dash-label">
                    Domain expertise
                  </label>
                  {expertise.length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {expertise.map((tag) => (
                        <li key={tag}>
                          <RemovablePill
                            label={tag}
                            removeLabel={`Remove expertise ${tag}`}
                            onRemove={() => removeExpertiseTag(tag)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      id="settings-expertise"
                      type="text"
                      value={expertiseInput}
                      onChange={(e) => setExpertiseInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addExpertiseTag();
                        }
                      }}
                      placeholder="Add an expertise area, e.g. distributed systems"
                      className="dash-field flex-1"
                    />
                    <button
                      type="button"
                      onClick={addExpertiseTag}
                      disabled={!expertiseInput.trim()}
                      className="dash-btn dash-btn-secondary h-10 shrink-0 px-3.5 text-[12px]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                {/* Content Rules & Constraints */}
                <div className="flex flex-col gap-2">
                  <label htmlFor="settings-rule" className="dash-label">
                    Content rules &amp; constraints
                  </label>
                  {rules.length > 0 && (
                    <ul className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
                      {rules.map((rule) => (
                        <li
                          key={rule}
                          className="flex items-center justify-between gap-4 py-2.5 text-[13px] text-[var(--dash-text-primary)]"
                        >
                          <span className="min-w-0">{rule}</span>
                          <button
                            type="button"
                            onClick={() => removeRule(rule)}
                            aria-label={`Remove rule: ${rule}`}
                            className="dash-focus shrink-0 rounded-sm p-1 text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-danger)]"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      id="settings-rule"
                      type="text"
                      value={ruleInput}
                      onChange={(e) => setRuleInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRule();
                        }
                      }}
                      placeholder="e.g. Never use exaggerated buzzwords"
                      className="dash-field flex-1"
                    />
                    <button
                      type="button"
                      onClick={addRule}
                      disabled={!ruleInput.trim()}
                      className="dash-btn dash-btn-secondary h-10 shrink-0 px-3.5 text-[12px]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--dash-divider)] pt-4">
                <span className="text-[11.5px] text-[var(--dash-text-tertiary)]">
                  {personaUpdatedAt ? `Last saved ${personaUpdatedAt}` : "Not saved yet"}
                </span>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="dash-btn dash-btn-primary h-10 px-5 text-[13px]"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save persona</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* ─── 2. Radar target interests ───────────────────── */}
            <section aria-labelledby="settings-radar-heading" className="flex flex-col gap-5">
              <SettingsHead
                id="settings-radar-heading"
                eyebrow="Discovery"
                title="Radar target interests"
                description="What topics and keywords should SOCIQ monitor across external discovery feeds?"
              />

              <form onSubmit={handleAddInterest} className="flex flex-col gap-2">
                <label htmlFor="settings-interest" className="dash-label">
                  Add a keyword
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="settings-interest"
                    type="text"
                    value={newInterestInput}
                    onChange={(e) => setNewInterestInput(e.target.value)}
                    placeholder="e.g. LLM routing, WebGPU, agentic workflows"
                    className="dash-field flex-1"
                  />
                  <button
                    type="submit"
                    disabled={isAddingInterest || !newInterestInput.trim()}
                    className="dash-btn dash-btn-secondary h-10 w-full shrink-0 px-4 text-[12px] sm:w-auto"
                  >
                    {isAddingInterest ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isAddingInterest ? "Adding…" : "Add"}</span>
                  </button>
                </div>
              </form>

              {interests.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {interests.map((item) => (
                    <li key={item._id || item.keyword}>
                      <RemovablePill
                        label={item.keyword}
                        removeLabel={`Remove interest ${item.keyword}`}
                        onRemove={() => handleRemoveInterest(item._id)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-[var(--dash-text-tertiary)]">
                  No custom interests yet. The default discovery radar is active.
                </p>
              )}
            </section>

            {/* ─── 3. Story bank ──────────────────────────────── */}
            <StoryBankSection />

            {/* ─── 4. Voice profile ──────────────────────────── */}
            <VoiceProfileSection onNavigateToAiSettings={() => setActiveSection("ai")} />
            </div>
          )}

          {/* ══ 3. Connected Accounts ═══════════════════════════════ */}
          {activeSection === "accounts" && (
            <section aria-labelledby="settings-channels-heading" className="flex flex-col gap-5">
              <SettingsHead
                id="settings-channels-heading"
                eyebrow="Publishing"
                title="Connected channels"
                description="LinkedIn is where SOCIQ publishes today. Instagram and X are on the roadmap."
                action={
                  <>
                    {connectedPlatform && isPlatformActive(connectedPlatform) && (
                      <span
                        role="status"
                        aria-live="polite"
                        className="inline-flex items-center gap-1.5 text-[11px] font-[var(--font-geist-mono),monospace] font-semibold text-[var(--dash-success)]"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {getPlatformConfig(connectedPlatform).displayName} connected
                        </span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsAccountsModalOpen(true)}
                      className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                    >
                      <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Manage channels</span>
                    </button>
                  </>
                }
              />

              <div className="dash-panel overflow-hidden">
                {/* LinkedIn — the only channel with a direct OAuth connect here */}
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <PlatformChip platform="linkedin" className="mt-0.5 h-7 w-7 text-[11px]" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                          {linkedinAccount?.displayName || "LinkedIn"}
                        </span>
                        <span className="dash-chip dash-chip-plain">
                          {linkedinAccount?.hasApiAuth ? "OAuth 2.0" : "Assisted"}
                        </span>
                        {linkedinAccount?.isActive && (
                          <span className="dash-chip dash-chip-plain">Primary</span>
                        )}
                      </div>
                      {linkedinAccount?.accountHandle && (
                        <p className="truncate font-[var(--font-geist-mono),monospace] text-[11px] text-[var(--dash-text-tertiary)]">
                          {linkedinAccount.accountHandle}
                          {linkedinAccount.accountId ? ` · ${linkedinAccount.accountId}` : ""}
                        </p>
                      )}
                    </div>
                    <StatusPill label={linkedinStatus.label} dot={linkedinStatus.dot} />
                  </div>

                  <p className="text-[11.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                    {linkedinAccount?.publishingSupported &&
                    linkedinAccount.status === "connected"
                      ? "Official Community Management API publishing (w_member_social)."
                      : linkedinScopeMissing
                        ? "LinkedIn authorization is missing w_member_social. Reconnect to grant the required publishing scope."
                        : linkedinAuthIncomplete
                          ? "LinkedIn is connected but not ready for automatic publishing. Reconnect to confirm the required permissions."
                          : linkedinNeedsReconnect
                            ? "Authorization expired or was revoked by the member. Reconnect to resume automated publishing."
                            : "No authenticated LinkedIn account. Connect via OAuth 2.0 to unlock automated publishing."}
                  </p>

                  {linkedinProfileUrl && (
                    <p className="truncate font-[var(--font-geist-mono),monospace] text-[10.5px] text-[var(--dash-text-tertiary)]">
                      Profile reference: {linkedinProfileUrl} (context only)
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {linkedinAccount?.hasApiAuth && linkedinAccount.status === "connected" ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full page navigation is required: this endpoint redirects into the provider consent screen. */}
                        <a
                          href="/api/social-accounts/connect?platform=linkedin"
                          className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reconnect</span>
                        </a>
                        <button
                          type="button"
                          disabled={Boolean(disconnectingId)}
                          onClick={() => handleDisconnectAccount(linkedinAccount._id!)}
                          className="dash-btn h-9 px-3.5 text-[12px] border-[var(--dash-danger)]/35 text-[var(--dash-danger)] hover:bg-[var(--dash-danger)]/[0.08]"
                        >
                          {disconnectingId === linkedinAccount._id
                            ? "Disconnecting…"
                            : "Disconnect"}
                        </button>
                      </>
                    ) : linkedinNeedsReconnect && linkedinAccount ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full page navigation is required: this endpoint redirects into the provider consent screen. */}
                        <a
                          href="/api/social-accounts/connect?platform=linkedin"
                          className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reconnect</span>
                        </a>
                        <button
                          type="button"
                          disabled={Boolean(disconnectingId)}
                          onClick={() => handleDisconnectAccount(linkedinAccount._id!)}
                          className="dash-btn h-9 px-3.5 text-[12px] border-[var(--dash-danger)]/35 text-[var(--dash-danger)] hover:bg-[var(--dash-danger)]/[0.08]"
                        >
                          {disconnectingId === linkedinAccount._id
                            ? "Disconnecting…"
                            : "Disconnect"}
                        </button>
                      </>
                    ) : linkedinConfigured ? (
                      /* eslint-disable-next-line @next/next/no-html-link-for-pages -- full page navigation is required: this endpoint redirects into the provider consent screen. */
                      <a
                        href="/api/social-accounts/connect?platform=linkedin"
                        className="dash-btn h-9 px-4 text-[12px] text-white hover:brightness-95"
                        style={{ backgroundColor: linkedinConfig.accentColor }}
                      >
                        <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Connect LinkedIn</span>
                      </a>
                    ) : (
                      <span className="text-[11.5px] text-[var(--dash-text-tertiary)]">
                        LinkedIn integration is not configured on this deployment.
                      </span>
                    )}
                  </div>
                </div>

                {/* Every other connected account */}
                {otherAccounts.map((acc) => {
                  const cfg = getPlatformConfig(acc.platform);
                  const meta =
                    ACCOUNT_STATUS[acc.status] ?? {
                      label: acc.status,
                      dot: "var(--dash-text-tertiary)",
                    };
                  const needsReconnect =
                    acc.status === "attention_required" || acc.status === "expired";
                  return (
                    <div
                      key={acc._id}
                      className="flex flex-col gap-3 border-t border-[var(--dash-divider)] p-4"
                    >
                      <div className="flex items-start gap-3">
                        <PlatformChip platform={acc.platform} className="mt-0.5 h-7 w-7 text-[11px]" />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                              {acc.displayName || cfg.displayName}
                            </span>
                            <span className="dash-chip dash-chip-plain">
                              {acc.hasApiAuth ? "OAuth" : "Assisted"}
                            </span>
                            {acc.isActive && (
                              <span className="dash-chip dash-chip-plain">Primary</span>
                            )}
                          </div>
                          <p className="truncate font-[var(--font-geist-mono),monospace] text-[11px] text-[var(--dash-text-tertiary)]">
                            {acc.accountHandle}
                            {acc.accountId ? ` · ${acc.accountId}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          <StatusPill
                            label={isPlatformComingSoon(acc.platform) ? "Unavailable" : meta.label}
                            dot={isPlatformComingSoon(acc.platform) ? "var(--dash-text-tertiary)" : meta.dot}
                          />
                          {isPlatformComingSoon(acc.platform) && (
                            <span className="dash-chip dash-chip-plain text-[9px] font-semibold text-[var(--dash-text-secondary)]">
                              Coming Soon
                            </span>
                          )}
                        </div>
                      </div>

                      {needsReconnect && !isPlatformComingSoon(acc.platform) && (
                        <p className="text-[11.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                          Authorization expired or was revoked. Reconnect to resume automated publishing.
                        </p>
                      )}

                      {needsReconnect && isPlatformActive(acc.platform) && (
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={`/api/social-accounts/connect?platform=${acc.platform}`}
                            className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reconnect</span>
                          </a>
                        </div>
                      )}

                      {isPlatformComingSoon(acc.platform) && (
                        <PlatformAvailabilityNote
                          platform={acc.platform as ComingSoonPlatform}
                          compact
                        />
                      )}
                    </div>
                  );
                })}

                {otherAccounts.length === 0 && (
                  <div className="flex flex-col gap-3 border-t border-[var(--dash-divider)] px-4 py-3.5">
                    <p className="text-[12px] text-[var(--dash-text-tertiary)]">
                      No other channels connected. LinkedIn is the only channel SOCIQ publishes to today.
                    </p>
                    <div className="flex flex-col gap-2">
                      {COMING_SOON_PLATFORMS.map((p) => (
                        <PlatformAvailabilityNote key={p} platform={p} compact />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ══ 4. AI Provider ══════════════════════════════════════ */}
          {activeSection === "ai" && (
            <section aria-labelledby="settings-writing-credentials-heading" className="flex flex-col gap-5">
              <SettingsHead
                id="settings-writing-credentials-heading"
                eyebrow="AI Provider"
                title="Provider credentials"
                description="Connect at least one AI provider to enable topic discovery and content generation. Keys are stored only in this browser — never on SOCIQ servers. Requests use your provider account's quota and billing limits."
              />

              <div className="dash-panel divide-y divide-[var(--dash-divider)] overflow-hidden">
                {([
                  {
                    provider: "groq",
                    label: "Groq",
                    keyUrl: "https://console.groq.com/keys",
                    keyLinkLabel: "Get Groq key",
                  },
                  {
                    provider: "gemini",
                    label: "Gemini",
                    keyUrl: "https://aistudio.google.com/apikey",
                    keyLinkLabel: "Get Gemini key",
                  },
                ] as const).map(({ provider, label, keyUrl, keyLinkLabel }) => {
                  const statusInfo = llmCredentialStatus[provider];
                  const configured = statusInfo.configured;
                  const isInvalid = configured && !statusInfo.valid;
                  const isRateLimited = statusInfo.errorCode === "RATE_LIMITED";
                  const maskedDisplay =
                    statusInfo.maskedHint || statusInfo.maskedApiKey || "Saved";
                  const isSavingProvider = llmCredentialAction === `${provider}:save`;
                  const isTestingProvider = llmCredentialAction === `${provider}:test`;
                  const isDeletingProvider = llmCredentialAction === `${provider}:delete`;
                  const inputId = `settings-${provider}-api-key`;
                  const inputRef =
                    provider === "groq" ? groqApiKeyInputRef : geminiApiKeyInputRef;

                  const statusDotColor = isLoadingLLMCredentials
                    ? "var(--dash-text-tertiary)"
                    : !configured
                      ? "var(--dash-text-tertiary)"
                      : isInvalid
                        ? "var(--dash-danger)"
                        : isRateLimited
                          ? "var(--dash-warning)"
                          : "var(--dash-success)";

                  const statusText = isLoadingLLMCredentials
                    ? "Checking…"
                    : !configured
                      ? "Not configured"
                      : isInvalid
                        ? statusInfo.errorCode === "UNREADABLE_KEY"
                          ? "Key unreadable · Update required"
                          : "Invalid key · Needs attention"
                        : isRateLimited
                          ? `Rate limited · ${maskedDisplay}`
                          : `Configured · ${maskedDisplay}`;

                  return (
                    <div key={provider} className="flex flex-col gap-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <label
                            htmlFor={inputId}
                            className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]"
                          >
                            {label} API key
                          </label>
                          <a
                            href={keyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--dash-text-secondary)] underline decoration-[var(--dash-divider-strong)] underline-offset-2 transition-colors hover:text-[var(--dash-text-primary)]"
                          >
                            <span>{keyLinkLabel}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {configured && statusInfo.lastVerifiedAt && !isLoadingLLMCredentials && (
                            <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                              {isInvalid
                                ? `Check failed ${timeAgo(statusInfo.lastVerifiedAt)}`
                                : `Verified ${timeAgo(statusInfo.lastVerifiedAt)}`}
                            </span>
                          )}
                          <span className="dash-chip dash-chip-plain" role="status">
                            <span
                              className="dash-status-dot"
                              style={{ backgroundColor: statusDotColor }}
                              aria-hidden="true"
                            />
                            {statusText}
                          </span>
                        </div>
                      </div>

                      <form
                        className="flex flex-col gap-2 sm:flex-row"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void handleSaveLLMCredential(provider);
                        }}
                      >
                        <input
                          ref={inputRef}
                          id={inputId}
                          type="password"
                          autoComplete="new-password"
                          spellCheck={false}
                          disabled={Boolean(llmCredentialAction)}
                          placeholder={configured ? "Enter a new key to replace" : "Paste an API key"}
                          className="dash-field min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                        <button
                          type="submit"
                          disabled={Boolean(llmCredentialAction) || isLoadingLLMCredentials}
                          className="dash-btn dash-btn-secondary h-10 shrink-0 px-4 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isSavingProvider ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : null}
                          <span>{configured ? "Replace key" : "Save key"}</span>
                        </button>
                      </form>

                      {configured && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleTestLLMCredential(provider)}
                            disabled={Boolean(llmCredentialAction)}
                            className="dash-btn dash-btn-quiet h-9 px-2.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isTestingProvider ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : null}
                            <span>Test connection</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLLMCredential(provider)}
                            disabled={Boolean(llmCredentialAction)}
                            className="dash-btn dash-btn-quiet h-9 px-2.5 text-[12px] text-[var(--dash-danger)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isDeletingProvider ? "Removing…" : "Remove"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Stored-locally keys: exactly what this browser holds, and where. */}
              <div
                className="dash-panel flex flex-col gap-3 p-4"
                aria-label="API keys stored in this browser"
              >
                <div className="flex items-start gap-2.5">
                  <Lock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dash-text-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-1">
                    <p className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                      Stored only in this browser
                    </p>
                    <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                      These keys live exclusively in this device&rsquo;s local storage. SOCIQ
                      servers never receive them for storage and don&rsquo;t keep a copy —
                      they&rsquo;re sent over an encrypted connection only when you start a
                      generation or connection test from here, and used for that request
                      alone. Clearing this browser&rsquo;s site data deletes them. Note:
                      fully scheduled background runs happen on the server without your
                      browser open, so they can&rsquo;t use a browser-only key.
                    </p>
                  </div>
                </div>

                <ul className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
                  {(
                    [
                      { provider: "groq" as const, label: "Groq" },
                      { provider: "gemini" as const, label: "Gemini" },
                    ]
                  ).map(({ provider, label }) => {
                    const entry = storedLocalKeys[provider];
                    const revealed = revealedLocalKeys[provider];
                    return (
                      <li
                        key={provider}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5"
                      >
                        <span className="w-14 shrink-0 text-[12px] font-medium text-[var(--dash-text-primary)]">
                          {label}
                        </span>
                        {entry ? (
                          <>
                            <code className="min-w-0 flex-1 truncate font-[var(--font-geist-mono),monospace] text-[11.5px] text-[var(--dash-text-secondary)]">
                              {revealed ? entry.apiKey : maskLocalLlmKey(entry.apiKey)}
                            </code>
                            <span className="dash-chip dash-chip-plain shrink-0">
                              <span
                                className="dash-status-dot"
                                style={{
                                  backgroundColor:
                                    entry.status === "invalid"
                                      ? "var(--dash-danger)"
                                      : entry.status === "rate_limited"
                                        ? "var(--dash-warning)"
                                        : "var(--dash-success)",
                                }}
                                aria-hidden="true"
                              />
                              This browser only
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedLocalKeys((prev) => ({
                                    ...prev,
                                    [provider]: !prev[provider],
                                  }))
                                }
                                aria-pressed={revealed}
                                className="dash-btn dash-btn-quiet h-8 px-2 text-[11.5px]"
                              >
                                {revealed ? (
                                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>{revealed ? "Hide" : "Show"}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyLocalKey(provider)}
                                className="dash-btn dash-btn-quiet h-8 px-2 text-[11.5px]"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Copy</span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <span className="text-[12px] text-[var(--dash-text-tertiary)]">
                            No {label} key stored in this browser.
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {serverLegacyProviders.length > 0 && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-warning)]/35 bg-[var(--dash-warning)]/[0.08] px-3.5 py-3 text-[12px] text-[var(--dash-danger)]"
                >
                  <span className="min-w-0 flex-1 text-[var(--dash-text-primary)]">
                    A server-stored copy of your{" "}
                    {serverLegacyProviders.map((p) => (p === "groq" ? "Groq" : "Gemini")).join(" / ")}{" "}
                    key still exists on SOCIQ servers (from before local-only storage). Keys now
                    live only in this browser — remove the server copy to finish the migration.
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(llmCredentialAction)}
                    onClick={() => {
                      void (async () => {
                        for (const provider of serverLegacyProviders) {
                          await purgeServerCredentialCopy(provider);
                        }
                        setServerLegacyProviders([]);
                        setLLMCredentialFeedback(
                          "Server-stored key copy removed. Your key now exists only in this browser.",
                        );
                      })();
                    }}
                    className="dash-btn dash-btn-secondary h-9 shrink-0 px-3.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Remove server copy
                  </button>
                </div>
              )}

              {llmCredentialFeedback && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-[12px] text-[var(--dash-text-secondary)]"
                >
                  {llmCredentialFeedback}
                </p>
              )}
            </section>
          )}

          {/* ══ 2. Automation ═══════════════════════════════════════ */}
          {activeSection === "automation" && (() => {
            const dailyDiscoveryEnabled = automationStats?.dailyDiscoveryEnabled ?? true;
            const dailyDiscoveryTime = automationStats?.dailyDiscoveryTime ?? "00:00";
            const autoPublishEnabled = automationStats?.autoPublishEnabled ?? false;
            const publishingConsent = automationStats?.publishingConsent ?? false;
            const allowRejectedIdeas = automationStats?.allowRejectedIdeas ?? false;
            const postingTime = automationStats?.postingTime ?? "09:00";
            const timezone = automationStats?.timezone ?? "Asia/Kolkata";
            const postingFrequency = automationStats?.postingFrequency ?? "daily";

            const resolvedOpStatus: AutomationOperationalStatus =
              automationStats?.operationalStatus ??
              (mode === "manual" ? "disabled" : "scheduled");
            const opMeta = OPERATIONAL_STATUS_META[resolvedOpStatus];
            const opMessage = automationStats?.operationalMessage || opMeta.defaultMessage;

            const linkedinReadinessState: "connected" | "needs_attention" | "not_connected" =
              !linkedinAccount
                ? "not_connected"
                : linkedinNeedsReconnect ||
                    linkedinAccount.status !== "connected" ||
                    !linkedinAccount.publishingSupported
                  ? "needs_attention"
                  : "connected";

            const allFailures = automationStats?.recentFailures ?? [];
            const unresolvedFailures = allFailures.filter((f) => !f.resolved);
            const resolvedFailures = allFailures.filter((f) => f.resolved);
            const displayedFailures = showResolvedFailures
              ? allFailures
              : unresolvedFailures;
            const hasRetryableJobs =
              unresolvedFailures.some((f) => f.retryable) ||
              (allFailures.length === 0 && (automationStats?.failedJobs ?? 0) > 0);

            const timezoneHasCurrent = TIMEZONE_OPTIONS.some((tz) => tz.value === timezone);

            return (
              <section aria-labelledby="settings-automation-heading" className="flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <SettingsHead
                    id="settings-automation-heading"
                    eyebrow="Engine"
                    title="Automation engine"
                    description="Configure daily idea discovery, publishing schedule, and inspect scheduler health."
                  />
                  {automationSaveState === "saving" && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--dash-text-secondary)]"
                    >
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      Saving...
                    </span>
                  )}
                  {automationSaveState === "saved" && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dash-success)]/30 bg-[var(--dash-success)]/[0.1] px-2.5 py-1 text-[11px] font-medium text-[var(--dash-success)]"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Saved
                    </span>
                  )}
                </div>

                {automationSaveError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/35 bg-[var(--dash-danger)]/[0.08] px-3.5 py-3 text-[12px] text-[var(--dash-danger)]"
                  >
                    <span className="min-w-0 flex-1">
                      {isAiProviderRequiredError(null, automationSaveError)
                        ? "Connect a Groq or Gemini API key in AI Provider settings to enable AI automation."
                        : automationSaveError}
                    </span>
                    <div className="flex items-center gap-2">
                      {isAiProviderRequiredError(null, automationSaveError) && (
                        <button
                          type="button"
                          onClick={() => {
                            setAutomationSaveError(null);
                            setActiveSection("ai");
                          }}
                          className="dash-btn dash-btn-secondary h-7 px-2.5 text-[11.5px]"
                        >
                          Set up API key
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAutomationSaveError(null)}
                        aria-label="Dismiss error"
                        className="dash-icon-btn h-5 w-5 shrink-0 text-[var(--dash-danger)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Preferences Panel */}
                <div className="dash-panel flex flex-col gap-5 p-4">
                  {/* Operating mode */}
                  <div className="flex flex-col gap-2">
                    <p className="dash-label mb-0">Operating mode</p>
                    <div
                      className="dash-tablist self-start"
                      role="group"
                      aria-label="Automation mode"
                    >
                      <button
                        type="button"
                        onClick={() => handleModeToggle("autonomous")}
                        aria-pressed={mode === "autonomous"}
                        disabled={isSwitchingMode}
                        className="dash-tab min-h-[38px] px-3.5 aria-pressed:bg-[var(--dash-surface-solid)] aria-pressed:text-[var(--dash-text-primary)] aria-pressed:font-semibold aria-pressed:shadow-[var(--dash-shadow-sm)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Autonomous
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeToggle("manual")}
                        aria-pressed={mode === "manual"}
                        disabled={isSwitchingMode}
                        className="dash-tab min-h-[38px] px-3.5 aria-pressed:bg-[var(--dash-surface-solid)] aria-pressed:text-[var(--dash-text-primary)] aria-pressed:font-semibold aria-pressed:shadow-[var(--dash-shadow-sm)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Manual
                      </button>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                      {mode === "autonomous"
                        ? "SOCIQ runs scheduled idea discovery and prepares content in the background."
                        : "SOCIQ waits for manual triggers and user input."}
                    </p>
                  </div>

                  {/* Daily idea discovery */}
                  <div className="flex flex-col gap-3 border-t border-[var(--dash-divider)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[12.5px] font-medium text-[var(--dash-text-primary)]">
                          Daily idea discovery
                        </p>
                        <p className="text-[11.5px] text-[var(--dash-text-secondary)]">
                          Automatically discover fresh ideas tailored to you.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={dailyDiscoveryEnabled}
                        disabled={isSwitchingMode}
                        onClick={() =>
                          void handleAutomationPrefUpdate({
                            dailyDiscoveryEnabled: !dailyDiscoveryEnabled,
                          })
                        }
                        className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                      >
                        {dailyDiscoveryEnabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>

                    <label className="flex flex-col gap-1.5 text-[11.5px] text-[var(--dash-text-secondary)] sm:max-w-[240px]">
                      <span>Fetch ideas every day at</span>
                      <TimePicker
                        value={dailyDiscoveryTime}
                        ariaLabel="Daily idea discovery time"
                        disabled={isSwitchingMode || !dailyDiscoveryEnabled}
                        onCommit={(v) =>
                          void handleAutomationPrefUpdate({ dailyDiscoveryTime: v })
                        }
                      />
                    </label>
                  </div>

                  {/* Automatic LinkedIn publishing */}
                  <div className="flex flex-col gap-3 border-t border-[var(--dash-divider)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[12.5px] font-medium text-[var(--dash-text-primary)]">
                          Automatic LinkedIn publishing
                        </p>
                        <p className="text-[11.5px] text-[var(--dash-text-secondary)]">
                          Drafts are always generated first. Enable only to auto-publish grounded LinkedIn posts at your posting time.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoPublishEnabled}
                        disabled={isSwitchingMode}
                        onClick={() => {
                          const next = !autoPublishEnabled;
                          void handleAutomationPrefUpdate({
                            autoPublishEnabled: next,
                            ...(next ? {} : { publishingConsent: false }),
                          });
                        }}
                        className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                      >
                        {autoPublishEnabled ? "Enabled" : "Drafts only"}
                      </button>
                    </div>

                    {autoPublishEnabled && (
                      <div className="flex flex-col gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-3.5">
                        {/* LinkedIn connection readiness indicator */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[12px]">
                            <span
                              className="dash-status-dot"
                              style={{
                                backgroundColor:
                                  linkedinReadinessState === "connected"
                                    ? "var(--dash-success)"
                                    : linkedinReadinessState === "needs_attention"
                                      ? "var(--dash-warning)"
                                      : "var(--dash-text-tertiary)",
                              }}
                              aria-hidden="true"
                            />
                            <span className="text-[var(--dash-text-secondary)]">
                              LinkedIn readiness:
                            </span>
                            <span className="font-medium text-[var(--dash-text-primary)]">
                              {linkedinReadinessState === "connected"
                                ? "Connected"
                                : linkedinReadinessState === "needs_attention"
                                  ? "Needs attention"
                                  : "Not connected"}
                            </span>
                          </div>
                          {linkedinReadinessState !== "connected" && (
                            <button
                              type="button"
                              onClick={() => setActiveSection("accounts")}
                              className="dash-link text-[11.5px] font-semibold"
                            >
                              Manage LinkedIn account
                            </button>
                          )}
                        </div>

                  {/* Allow rejected ideas */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dash-divider)] pt-4">
                    <div>
                      <p className="text-[12.5px] font-medium text-[var(--dash-text-primary)]">
                        Allow rejected ideas
                      </p>
                      <p className="text-[11.5px] text-[var(--dash-text-secondary)]">
                        Allow SOCIQ to consider lower-ranked ideas that still match your interests, taste and writing voice.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={automationStats?.allowRejectedIdeas ?? false}
                      disabled={isSwitchingMode}
                      onClick={() => {
                        const next = !(automationStats?.allowRejectedIdeas ?? false);
                        void handleAutomationPrefUpdate({ allowRejectedIdeas: next });
                      }}
                      className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                    >
                      {(automationStats?.allowRejectedIdeas ?? false) ? "Enabled" : "Disabled"}
                    </button>
                  </div>

                        <div className="flex flex-col gap-2">
                          <span className="text-[11.5px] text-[var(--dash-text-secondary)]">Posting times (max 5)</span>
                          {(automationStats?.postingTimes ?? [postingTime]).map((t, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <div className="w-[132px] shrink-0">
                                <TimePicker
                                  value={t}
                                  ariaLabel={`Posting time ${idx + 1}`}
                                  disabled={isSwitchingMode}
                                  onCommit={(v) => {
                                    const next = [...(automationStats?.postingTimes ?? [postingTime])];
                                    next[idx] = v;
                                    void handleAutomationPrefUpdate({ postingTimes: next, postingTime: next[0] });
                                  }}
                                />
                              </div>
                              <button
                                type="button"
                                disabled={isSwitchingMode || (automationStats?.postingTimes ?? [postingTime]).length <= 1}
                                onClick={() => {
                                  const next = (automationStats?.postingTimes ?? [postingTime]).filter((_, i) => i !== idx);
                                  void handleAutomationPrefUpdate({ postingTimes: next, postingTime: next[0] });
                                }}
                                className="dash-btn dash-btn-secondary h-9 px-2 text-[11px]"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            disabled={isSwitchingMode || (automationStats?.postingTimes ?? [postingTime]).length >= 5}
                            onClick={() => {
                              const current = automationStats?.postingTimes ?? [postingTime];
                              const candidates = ["09:00", "13:00", "18:00", "20:00", "07:00", "11:00", "15:00"];
                              const nextTime = candidates.find((c) => !current.includes(c)) || "12:00";
                              const next = [...current, nextTime];
                              void handleAutomationPrefUpdate({ postingTimes: next, postingTime: next[0] });
                            }}
                            className="dash-btn dash-btn-secondary h-9 px-3 text-[11px] self-start"
                          >
                            Add posting time
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="flex flex-col gap-1.5 text-[11.5px] text-[var(--dash-text-secondary)]">
                            <span>Posting frequency</span>
                            <select
                              value={postingFrequency}
                              disabled={isSwitchingMode}
                              onChange={(e) =>
                                void handleAutomationPrefUpdate({
                                  postingFrequency: e.target.value as
                                    | "daily"
                                    | "weekdays"
                                    | "three_per_week",
                                })
                              }
                              className="dash-field h-9 px-2.5 text-[12px]"
                            >
                              <option value="daily">Daily</option>
                              <option value="weekdays">Weekdays</option>
                              <option value="three_per_week">3x / week</option>
                            </select>
                          </label>
                        </div>

                        <label className="flex items-start gap-2.5 rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-2.5 text-[11.5px] text-[var(--dash-text-secondary)]">
                          <input
                            type="checkbox"
                            checked={publishingConsent}
                            disabled={isSwitchingMode}
                            onChange={(e) =>
                              void handleAutomationPrefUpdate({
                                publishingConsent: e.target.checked,
                              })
                            }
                            className="mt-0.5 h-4 w-4 accent-[var(--dash-accent)]"
                          />
                          <span>
                            Publishing consent: I explicitly authorize SOCIQ to publish grounded LinkedIn text posts automatically to my connected LinkedIn account at my scheduled posting time.
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Shared Timezone */}
                  <div className="border-t border-[var(--dash-divider)] pt-4">
                    <label className="flex flex-col gap-1.5 text-[11.5px] text-[var(--dash-text-secondary)] sm:max-w-[280px]">
                      <span className="font-medium text-[var(--dash-text-primary)]">Timezone</span>
                      <select
                        value={timezone}
                        disabled={isSwitchingMode}
                        onChange={(e) =>
                          void handleAutomationPrefUpdate({ timezone: e.target.value })
                        }
                        className="dash-field h-9 px-2.5 text-[12px]"
                      >
                        {!timezoneHasCurrent && (
                          <option value={timezone}>{timezone}</option>
                        )}
                        {TIMEZONE_OPTIONS.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Your schedule summary card */}
                <div className="dash-panel flex flex-col gap-2.5 p-4">
                  <p className="dash-eyebrow">Your schedule</p>
                  <dl className="flex flex-col gap-1.5 text-[12.5px]">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--dash-text-secondary)]">Ideas</dt>
                      <dd className="dash-figure font-medium text-[var(--dash-text-primary)]">
                        {dailyDiscoveryEnabled
                          ? `Every day at ${formatTimeHHmm(dailyDiscoveryTime, "00:00")}`
                          : "Disabled"}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--dash-text-secondary)]">Publishing</dt>
                      <dd className="dash-figure font-medium text-[var(--dash-text-primary)] text-right">
                        {autoPublishEnabled
                          ? `${formatFrequencyLabel(postingFrequency)} at ${(automationStats?.postingTimes ?? [postingTime]).map((t) => formatTimeHHmm(t, "09:00")).join(", ")}`
                          : "Drafts only"}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--dash-text-secondary)]">Timezone</dt>
                      <dd className="dash-figure font-medium text-[var(--dash-text-primary)]">
                        {timezone}
                      </dd>
                    </div>
                  </dl>
                  {Array.isArray((automationStats as any)?.nextScheduledOccurrences) &&
                    (automationStats as any).nextScheduledOccurrences.length > 0 && (
                      <div className="mt-2 border-t border-[var(--dash-divider)] pt-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--dash-text-tertiary)]">
                          Next scheduled occurrences
                        </p>
                        <ul className="mt-1.5 flex flex-col gap-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                          {(automationStats as any).nextScheduledOccurrences.slice(0, 5).map(
                            (occ: { localTime: string; scheduledAt: string; preparationAt: string }, i: number) => (
                              <li key={`${occ.localTime}-${i}`} className="flex flex-wrap items-center justify-between gap-2">
                                <span className="dash-figure font-medium text-[var(--dash-text-primary)]">
                                  {new Date(occ.scheduledAt).toLocaleString()}
                                </span>
                                <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                                  Prepares {new Date(occ.preparationAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </li>
                            ),
                          )}
                        </ul>
                      </div>
                    )}
                </div>

                {/* Automation health */}
                <div className="dash-panel flex flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="dash-eyebrow">Automation health</p>
                    <span className="inline-flex items-center gap-2 rounded-full border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--dash-text-primary)]">
                      <span
                        className="dash-status-dot"
                        style={{ backgroundColor: opMeta.dot }}
                        aria-hidden="true"
                      />
                      {opMeta.label}
                    </span>
                  </div>

                  <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                    {opMessage}
                  </p>

                  <dl className="flex flex-col gap-2 border-t border-[var(--dash-divider)] pt-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[11.5px] text-[var(--dash-text-secondary)]">
                        Last successful discovery
                      </dt>
                      <dd className="dash-figure text-[12px] font-medium text-[var(--dash-text-primary)]">
                        {formatTimestampInTz(
                          automationStats?.lastDiscoveryAt,
                          timezone,
                          "Not yet run",
                        )}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[11.5px] text-[var(--dash-text-secondary)]">
                        Next expected discovery
                      </dt>
                      <dd className="dash-figure text-[12px] font-medium text-[var(--dash-text-primary)]">
                        {formatTimestampInTz(
                          automationStats?.nextDiscoveryAt,
                          timezone,
                          "Not scheduled",
                        )}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[11.5px] text-[var(--dash-text-secondary)]">
                        Next scheduled publication
                      </dt>
                      <dd className="dash-figure text-[12px] font-medium text-[var(--dash-text-primary)]">
                        {formatTimestampInTz(
                          automationStats?.nextPublicationAt,
                          timezone,
                          "Not scheduled",
                        )}
                      </dd>
                    </div>
                  </dl>

                  {/* Actionable unresolved issues list */}
                  {(displayedFailures.length > 0 ||
                    resolvedFailures.length > 0 ||
                    hasFailures) && (
                    <div className="flex flex-col gap-3 border-t border-[var(--dash-divider)] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--dash-text-primary)]">
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-[var(--dash-warning)]"
                            aria-hidden="true"
                          />
                          <span>
                            {unresolvedFailures.length > 0
                              ? `${unresolvedFailures.length} unresolved issue${unresolvedFailures.length === 1 ? "" : "s"}`
                              : hasFailures
                                ? `${failedJobCount} job${failedJobCount === 1 ? "" : "s"} failed`
                                : "Resolved issues"}
                          </span>
                        </span>

                        <div className="flex items-center gap-2">
                          {resolvedFailures.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowResolvedFailures((prev) => !prev)}
                              className="dash-btn dash-btn-secondary h-7 px-2.5 text-[11px]"
                            >
                              {showResolvedFailures ? "Hide resolved" : `Show resolved (${resolvedFailures.length})`}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleRetryEligible}
                            disabled={isRetryingJobs || !hasRetryableJobs}
                            className="dash-btn dash-btn-secondary h-7 px-2.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isRetryingJobs ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Retry eligible</span>
                          </button>
                        </div>
                      </div>

                      {displayedFailures.length > 0 ? (
                        <ul className="flex flex-col gap-2">
                          {displayedFailures.map((failure) => {
                            const catMeta = FAILURE_CATEGORY_META[failure.category] ?? {
                              label: "Needs check",
                              color: "var(--dash-warning)",
                            };
                            const isExpanded = Boolean(expandedFailureIds[failure.id]);
                            return (
                              <li
                                key={failure.id}
                                className="flex flex-col gap-2 rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                                        style={{
                                          color: catMeta.color,
                                          border: `1px solid color-mix(in srgb, ${catMeta.color} 30%, transparent)`,
                                        }}
                                      >
                                        {catMeta.label}
                                      </span>
                                      {failure.resolved && (
                                        <span className="text-[10.5px] font-medium text-[var(--dash-text-tertiary)]">
                                          Acknowledged
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[12px] font-medium text-[var(--dash-text-primary)]">
                                      {failure.safeReason}
                                    </p>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedFailureIds((prev) => ({
                                          ...prev,
                                          [failure.id]: !prev[failure.id],
                                        }))
                                      }
                                      aria-expanded={isExpanded}
                                      className="dash-btn dash-btn-secondary h-7 px-2.5 text-[11px]"
                                    >
                                      {isExpanded ? "Hide details" : "View details"}
                                    </button>
                                    {!failure.resolved && (
                                      <button
                                        type="button"
                                        onClick={() => void handleAcknowledgeFailure(failure.id)}
                                        disabled={acknowledgingJobId === failure.id}
                                        className="dash-btn dash-btn-secondary h-7 px-2.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {acknowledgingJobId === failure.id ? "Saving..." : "Acknowledge"}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {isExpanded && (
                                  <div className="flex flex-col gap-1 border-t border-[var(--dash-divider)] pt-2 text-[11px] text-[var(--dash-text-secondary)]">
                                    <p>{failure.recommendedAction}</p>
                                    <p className="font-[var(--font-geist-mono),monospace] text-[10.5px] text-[var(--dash-text-tertiary)]">
                                      Job: {failure.jobType} · Attempts: {failure.attempts}/{failure.maxAttempts}
                                    </p>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="text-[11.5px] text-[var(--dash-text-secondary)]">
                          Queue status: {automationStats?.failedJobs ?? 0} retryable,{" "}
                          {automationStats?.deadLetterJobs ?? 0} historical.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Collapsible Diagnostics */}
                <details className="dash-panel p-4">
                  <summary className="cursor-pointer select-none text-[12px] font-medium text-[var(--dash-text-primary)]">
                    Diagnostics
                  </summary>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--dash-divider)] pt-3 sm:grid-cols-4">
                    <div className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-3 py-2">
                      <span className="dash-eyebrow block">Queued</span>
                      <span className="dash-figure block text-[15px] font-semibold text-[var(--dash-text-primary)]">
                        {automationStats?.queuedJobs ?? 0}
                      </span>
                    </div>
                    <div className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-3 py-2">
                      <span className="dash-eyebrow block">Running</span>
                      <span className="dash-figure block text-[15px] font-semibold text-[var(--dash-text-primary)]">
                        {automationStats?.processingJobs ?? 0}
                      </span>
                    </div>
                    <div className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-3 py-2">
                      <span className="dash-eyebrow block">Completed</span>
                      <span className="dash-figure block text-[15px] font-semibold text-[var(--dash-text-primary)]">
                        {automationStats?.completedJobs ?? 0}
                      </span>
                    </div>
                    <div className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] px-3 py-2">
                      <span className="dash-eyebrow block">Failed</span>
                      <span className="dash-figure block text-[15px] font-semibold text-[var(--dash-text-primary)]">
                        {failedJobCount}
                      </span>
                    </div>
                  </div>
                </details>
              </section>
            );
          })()}

          {/* ══ 5. Account ══════════════════════════════════════════ */}
          {activeSection === "account" && (
            <section aria-labelledby="settings-account-heading" className="flex flex-col gap-5">
              <SettingsHead
                id="settings-account-heading"
                eyebrow="Workspace"
                title="Account details"
                description="The account this workspace belongs to."
              />

              <div className="dash-panel flex flex-col gap-4 p-4">
                <div className="flex items-center gap-3">
                  <CreatorMark name={name || userName} className="h-9 w-9 text-[13px]" />
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                      {name || userName}
                    </p>
                    <p className="truncate font-[var(--font-geist-mono),monospace] text-[11px] text-[var(--dash-text-tertiary)]">
                      {userEmail || "user@sociq.ai"}
                    </p>
                  </div>
                </div>

                <dl className="flex flex-col gap-2 border-t border-[var(--dash-divider)] pt-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="dash-label mb-0">Active workspace</dt>
                    <dd className="truncate text-[12px] text-[var(--dash-text-secondary)]">
                      Personal workspace (default)
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--dash-divider)] pt-3">
                  {onOpenOnboarding && (
                    <button
                      type="button"
                      onClick={onOpenOnboarding}
                      className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Setup guide</span>
                    </button>
                  )}
                  <a href="/auth/signout" className="dash-btn dash-btn-quiet h-9 px-2 text-[12px]">
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </a>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Social Accounts Modal */}
        <SocialAccountsModal
          isOpen={isAccountsModalOpen}
          onClose={() => setIsAccountsModalOpen(false)}
          accounts={socialAccounts}
          onAccountsChange={reloadData}
        />
      </div>
    </FadeIn>
  );
}
