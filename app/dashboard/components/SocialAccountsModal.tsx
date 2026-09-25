"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  Radio,
  Send,
  ShieldAlert,
  RotateCcw,
} from "lucide-react";
import type { ISocialAccount, SocialPlatform } from "@/lib/types";
import { getPlatformConfig, PLATFORM_CONFIGS } from "@/lib/publication/platforms";
import {
  connectSocialAccount,
  disconnectSocialAccount,
  updateSocialAccount,
} from "@/lib/dashboard/service";
import { useModalA11y } from "@/app/hooks/useModalA11y";

interface SocialAccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: ISocialAccount[];
  onAccountsChange: () => void;
}

export default function SocialAccountsModal({
  isOpen,
  onClose,
  accounts,
  onAccountsChange,
}: SocialAccountsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(isOpen, onClose, modalRef);

  const [isAdding, setIsAdding] = useState(false);
  const [platform, setPlatform] = useState<SocialPlatform>("x");
  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isActive, setIsActive] = useState(true);

  // Deletion confirmation state
  const [accountToDisconnect, setAccountToDisconnect] = useState<ISocialAccount | null>(null);

  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<{ linkedin?: { configured: boolean } }>({});

  useEffect(() => {
    if (isOpen) {
      fetch("/api/social-accounts")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.integrations) {
            setIntegrations(data.integrations);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handle.trim()) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const result = await connectSocialAccount({
        platform,
        accountHandle: handle.trim(),
        displayName: displayName.trim() || undefined,
        avatarUrl: avatarUrl.trim() || undefined,
        isActive,
      });

      if (result.success) {
        setSuccessMessage(`Connected ${getPlatformConfig(platform).displayName} account.`);
        setHandle("");
        setDisplayName("");
        setAvatarUrl("");
        setIsAdding(false);
        onAccountsChange();
        setTimeout(() => setSuccessMessage(null), 3500);
      } else {
        setErrorMessage(result.error || "Failed to connect account.");
      }
    } catch {
      setErrorMessage("Network error while connecting account.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (account: ISocialAccount) => {
    if (!account._id) return;
    setLoadingActionId(account._id);
    setErrorMessage(null);
    try {
      const res = await updateSocialAccount(account._id, { isActive: true });
      if (res.success) {
        setSuccessMessage(`Switched active posting channel to ${account.displayName || account.accountHandle}.`);
        onAccountsChange();
        setTimeout(() => setSuccessMessage(null), 3000);
      } else {
        setErrorMessage(res.error || "Failed to switch active account.");
      }
    } catch {
      setErrorMessage("Failed to switch active account.");
    } finally {
      setLoadingActionId(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!accountToDisconnect || !accountToDisconnect._id) return;
    const accId = accountToDisconnect._id;
    const accName = accountToDisconnect.displayName || accountToDisconnect.accountHandle;
    setLoadingActionId(accId);
    setErrorMessage(null);

    try {
      const res = await disconnectSocialAccount(accId);
      if (res.success) {
        setSuccessMessage(`Disconnected ${accName}.`);
        setAccountToDisconnect(null);
        onAccountsChange();
        setTimeout(() => setSuccessMessage(null), 3500);
      } else {
        setErrorMessage(res.error || "Failed to disconnect account.");
      }
    } catch {
      setErrorMessage("Failed to disconnect account. Please try again.");
    } finally {
      setLoadingActionId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs motion-safe:animate-[fadeIn_0.15s_ease-out]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-accounts-title"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative w-full max-w-xl bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)] border border-[var(--dash-divider)] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--dash-divider)] shrink-0">
          <div>
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)] block">
              CHANNELS & ACCOUNTS
            </span>
            <h2
              id="social-accounts-title"
              className="text-[18px] font-semibold tracking-tight text-[var(--dash-text-primary)]"
            >
              Connected Social Accounts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex flex-col gap-6 dash-scroll">
          {/* Status feedback */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[12px] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Disconnect Confirmation Alert Modal / Banner */}
          {accountToDisconnect && (
            <div className="p-5 rounded-2xl bg-rose-500/[0.08] border border-rose-500/30 flex flex-col gap-3 motion-safe:animate-[fadeInUp_0.15s_ease-out]">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                    Disconnect {accountToDisconnect.displayName || accountToDisconnect.accountHandle}?
                  </span>
                  <p className="text-[12px] text-[var(--dash-text-secondary)]">
                    SOCIQ will no longer be able to publish or schedule posts to this {getPlatformConfig(accountToDisconnect.platform).displayName} account.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-rose-500/20">
                <button
                  type="button"
                  onClick={() => setAccountToDisconnect(null)}
                  disabled={Boolean(loadingActionId)}
                  className="px-3.5 py-1.5 rounded-xl text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDisconnect}
                  disabled={Boolean(loadingActionId)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-500 text-white text-[12px] font-semibold hover:bg-rose-600 transition-colors disabled:opacity-50"
                >
                  {loadingActionId ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Disconnecting…</span>
                    </>
                  ) : (
                    <span>Disconnect account</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Account List */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                Connected Accounts ({accounts.length})
              </span>
              {!isAdding && (
                <button
                  type="button"
                  onClick={() => setIsAdding(true)}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect account</span>
                </button>
              )}
            </div>

            {accounts.length === 0 && !isAdding ? (
              <div className="p-8 rounded-2xl border border-dashed border-[var(--dash-divider)] text-center flex flex-col items-center gap-3">
                <Radio className="w-8 h-8 text-[var(--dash-text-tertiary)] stroke-[1.5]" />
                <div className="flex flex-col gap-1 max-w-sm">
                  <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                    No accounts connected
                  </span>
                  <p className="text-[12px] text-[var(--dash-text-secondary)]">
                    Connect your X, LinkedIn, or Threads account so SOCIQ can target it for posts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAdding(true)}
                  className="mt-2 px-5 py-2.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-opacity"
                >
                  Connect your first account
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {accounts.map((acc) => {
                  const cfg = getPlatformConfig(acc.platform);
                  const isActionLoading = loadingActionId === acc._id;

                  return (
                    <div
                      key={acc._id}
                      className={`p-4 rounded-2xl border transition-all flex items-center justify-between gap-4 ${
                        acc.isActive
                          ? "bg-[var(--accent)]/[0.04] border-[var(--accent)]/40 shadow-xs"
                          : "bg-black/[0.015] dark:bg-white/[0.02] border-[var(--dash-divider)]"
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {/* Avatar / Platform Icon */}
                        <div className="relative shrink-0">
                          {acc.avatarUrl ? (
                            <img
                              src={acc.avatarUrl}
                              alt={acc.displayName}
                              className="w-10 h-10 rounded-full object-cover border border-[var(--dash-divider)]"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center font-bold text-[13px] text-[var(--dash-text-primary)]">
                              {cfg.displayName.charAt(0)}
                            </div>
                          )}
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white dark:bg-[#121620] border border-[var(--dash-divider)] flex items-center justify-center text-[9px] font-bold">
                            {cfg.displayName.charAt(0)}
                          </span>
                        </div>

                        {/* Name & Handle */}
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-semibold text-[var(--dash-text-primary)] truncate">
                              {acc.displayName}
                            </span>
                            {acc.isActive && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-wider">
                                Active Posting Channel
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                            <span>{acc.accountHandle}</span>
                            <span>•</span>
                            {acc.status === "attention_required" || acc.status === "expired" || acc.status === "error" ? (
                              <span className="text-amber-500 font-semibold flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" />
                                Needs attention
                              </span>
                            ) : acc.hasApiAuth || acc.authType === "oauth" ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                Connected
                              </span>
                            ) : (
                              <span className="text-[var(--dash-text-secondary)] font-medium">
                                Assisted profile
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        {acc.status === "attention_required" && (
                          <a
                            href={`/api/social-accounts/connect?platform=${acc.platform}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reconnect</span>
                          </a>
                        )}
                        {!acc.isActive && acc.status !== "attention_required" && (
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleToggleActive(acc)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--dash-divider)] hover:border-[var(--accent)] text-[11px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--accent)] transition-colors disabled:opacity-40"
                          >
                            Set Active
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => setAccountToDisconnect(acc)}
                          className="p-2 rounded-lg text-[var(--dash-text-tertiary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors disabled:opacity-40"
                          title="Disconnect account"
                          aria-label={`Disconnect ${acc.displayName || acc.accountHandle}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Account Drawer / Inline Form */}
          {isAdding && (
            <form
              onSubmit={handleConnect}
              className="p-5 rounded-2xl border border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02] flex flex-col gap-4 motion-safe:animate-[fadeInUp_0.15s_ease-out]"
            >
              <div className="flex items-center justify-between border-b border-[var(--dash-divider)] pb-2">
                <div className="flex flex-col">
                  <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">
                    Connect Social Channel
                  </span>
                  <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                    Target account for scheduled and assisted publishing
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="text-[11px] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                >
                  Cancel
                </button>
              </div>

              {/* Platform Selector */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Select Platform
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(["x", "linkedin", "threads", "instagram", "facebook"] as SocialPlatform[]).map((p) => {
                    const cfg = getPlatformConfig(p);
                    const selected = platform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPlatform(p)}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent)]/[0.08] text-[var(--dash-text-primary)] font-semibold"
                            : "border-[var(--dash-divider)] bg-black/[0.01] dark:bg-white/[0.02] text-[var(--dash-text-secondary)] hover:border-black/20 dark:hover:border-white/20"
                        }`}
                      >
                        <span className="text-[12px] font-medium">{cfg.displayName}</span>
                        <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                          {cfg.charLimit ? `${cfg.charLimit} chars` : "Assisted"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Official LinkedIn OAuth 2.0 Connect Card */}
              {platform === "linkedin" && (
                <div className="p-3.5 rounded-xl bg-[#0A66C2]/10 border border-[#0A66C2]/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#0A66C2] dark:text-[#70B5F9]">
                      Official LinkedIn Integration
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#0A66C2]/20 text-[#0A66C2] dark:text-[#70B5F9] font-[var(--font-geist-mono),monospace]">
                      {integrations.linkedin?.configured ? "OAUTH 2.0" : "NOT CONFIGURED"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--dash-text-secondary)] leading-relaxed">
                    {integrations.linkedin?.configured
                      ? "Connect your real LinkedIn profile to unlock automatic API publishing."
                      : "LinkedIn connection is temporarily unavailable because the integration is not configured."}
                  </p>
                  {integrations.linkedin?.configured ? (
                    <a
                      href="/api/social-accounts/connect?platform=linkedin"
                      className="mt-1 w-full py-2 px-3 rounded-lg bg-[#0A66C2] hover:bg-[#004182] text-white text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Authorize with LinkedIn (OAuth 2.0)</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="mt-1 w-full py-2 px-3 rounded-lg bg-black/5 dark:bg-white/5 text-[var(--dash-text-tertiary)] text-[12px] font-semibold flex items-center justify-center gap-2 cursor-not-allowed border border-[var(--dash-divider)]"
                    >
                      <span>Integration not configured</span>
                    </button>
                  )}
                  <div className="text-center pt-1">
                    <span className="text-[10px] text-[var(--dash-text-tertiary)]">
                      Automatic posting requires OAuth 2.0. Manual LinkedIn handle entry is disabled.
                    </span>
                  </div>
                </div>
              )}

              {/* Official Instagram Graph API OAuth 2.0 Connect Card */}
              {platform === "instagram" && (
                <div className="p-3.5 rounded-xl bg-[#E1306C]/10 border border-[#E1306C]/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#E1306C] dark:text-[#FA7298]">
                      Official Instagram Professional Integration
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#E1306C]/20 text-[#E1306C] dark:text-[#FA7298] font-[var(--font-geist-mono),monospace]">
                      META GRAPH V20.0
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--dash-text-secondary)] leading-relaxed">
                    Requires an <strong>Instagram Professional (Business or Creator)</strong> account linked to a Facebook Page. Personal profiles cannot use automated publishing.
                  </p>
                  <a
                    href="/api/social-accounts/connect?platform=instagram"
                    className="mt-1 w-full py-2 px-3 rounded-lg bg-[#E1306C] hover:bg-[#C13584] text-white text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Authorize Instagram via Meta</span>
                  </a>
                  <div className="text-center pt-1">
                    <span className="text-[10px] text-[var(--dash-text-tertiary)]">
                      Or manually configure a dev handle below:
                    </span>
                  </div>
                </div>
              )}

              {/* Official X (Twitter) OAuth 2.0 PKCE / BYO API Connect Card */}
              {platform === "x" && (
                <div className="p-3.5 rounded-xl bg-black/10 dark:bg-white/10 border border-black/20 dark:border-white/20 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[var(--dash-text-primary)]">
                      X (Twitter) API v2 Integration (BYO API)
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-black/15 dark:bg-white/15 text-[var(--dash-text-primary)] font-[var(--font-geist-mono),monospace]">
                      OAUTH 2.0 PKCE
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--dash-text-secondary)] leading-relaxed">
                    X uses pay-per-usage pricing ($0.015/post). To keep SOCIQ ₹0 free, automatic publishing connects via your own X Developer app (BYO API). Free assisted publishing is always supported.
                  </p>
                  <a
                    href="/api/social-accounts/connect?platform=x"
                    className="mt-1 w-full py-2 px-3 rounded-lg bg-[var(--dash-text-primary)] hover:opacity-90 text-white dark:bg-white dark:text-black text-[12px] font-semibold flex items-center justify-center gap-2 transition-opacity shadow-xs"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Authorize with X (OAuth 2.0 PKCE)</span>
                  </a>
                  <div className="text-center pt-1">
                    <span className="text-[10px] text-[var(--dash-text-tertiary)]">
                      Or configure handle for free Assisted Publishing:
                    </span>
                  </div>
                </div>
              )}

              {/* If platform is LinkedIn, do not show manual handle entry */}
              {platform === "linkedin" ? (
                <div className="p-4 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-center">
                  <p className="text-[12px] text-[var(--dash-text-secondary)]">
                    LinkedIn accounts cannot be added manually. Please use the official OAuth 2.0 button above to authenticate.
                  </p>
                </div>
              ) : (
                <>
                  {/* Handle */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                      Handle / Username
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="@yourhandle"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

              {/* Display Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Display Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Alex Vance"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* Avatar URL */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                  Avatar Image URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* Set as Active Toggle */}
              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-[var(--dash-divider)] text-[var(--accent)] focus:ring-[var(--accent)]"
                />
                <span className="text-[12px] text-[var(--dash-text-secondary)]">
                  Make this the active posting channel for my persona
                </span>
              </label>

                  {/* Submit Button */}
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsAdding(false)}
                      className="px-4 py-2 rounded-xl text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !handle.trim()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-40"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Connecting…</span>
                        </>
                      ) : (
                        <span>Connect Channel</span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--dash-divider)] bg-black/[0.01] dark:bg-white/[0.01] flex items-center justify-between text-[11px] text-[var(--dash-text-tertiary)] shrink-0">
          <span>Supported: X, LinkedIn, Threads, Instagram, Facebook</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[var(--dash-divider)] hover:border-[var(--dash-text-primary)] text-[var(--dash-text-primary)] font-medium transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
