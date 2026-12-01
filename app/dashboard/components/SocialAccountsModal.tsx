"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Radio,
  ShieldAlert,
  RotateCcw,
} from "lucide-react";
import type { ISocialAccount, SocialPlatform } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import {
  connectSocialAccount,
  disconnectSocialAccount,
  updateSocialAccount,
} from "@/lib/dashboard/service";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import EmptyState from "./EmptyState";
import { AccountAvatar, CreatorMark, PlatformChip } from "./dash/primitives";
import PlatformAvailabilityNote from "./PlatformAvailabilityNote";
import {
  ACTIVE_PLATFORM,
  ACTIVE_PLATFORMS,
  COMING_SOON_PLATFORMS,
  isPlatformActive,
  isPlatformComingSoon,
} from "@/lib/platformAvailability";

interface SocialAccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: ISocialAccount[];
  onAccountsChange: () => void;
}

/**
 * A hex colour with an alpha channel, so a platform's real brand colour
 * can be used for tints and rules without hardcoding a second value.
 */
function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const channel = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${value}${channel}`;
}

/** Only the active platform can be connected from this surface. */
const PLATFORMS: readonly SocialPlatform[] = ACTIVE_PLATFORMS;

export default function SocialAccountsModal({
  isOpen,
  onClose,
  accounts,
  onAccountsChange,
}: SocialAccountsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(isOpen, onClose, modalRef);

  const [isAdding, setIsAdding] = useState(false);
  const [platform, setPlatform] = useState<SocialPlatform>(ACTIVE_PLATFORM);
  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");

  // Deletion confirmation state
  const [accountToDisconnect, setAccountToDisconnect] = useState<ISocialAccount | null>(null);

  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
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
    // Planned / unsupported channels can never be connected from the UI.
    if (!isPlatformActive(platform)) return;
    if (isSubmittingRef.current) return;

    isSubmittingRef.current = true;
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const result = await connectSocialAccount({
        platform,
        accountHandle: handle.trim(),
        displayName: displayName.trim() || undefined,
        avatarUrl: avatarUrl.trim() || undefined,
        isActive: true,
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
      isSubmittingRef.current = false;
    }
  };

  const handleToggleActive = async (account: ISocialAccount) => {
    if (!account._id || !isPlatformActive(account.platform)) return;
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--dash-berry-deep)]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-accounts-title"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative flex max-h-[90vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[var(--dash-radius-xl)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--dash-divider)] px-6 py-5">
          <div className="min-w-0">
            <span className="dash-eyebrow block">Channels &amp; accounts</span>
            <h2
              id="social-accounts-title"
              className="dash-display mt-2 text-[clamp(1.5rem,3vw,1.9rem)] text-[var(--dash-text-primary)]"
            >
              Connected accounts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="dash-icon-btn -mr-2 -mt-1"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="dash-scroll flex flex-col gap-6 overflow-y-auto px-6 py-5">
          {/* Status feedback */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/35 bg-[var(--dash-danger)]/[0.08] px-3.5 py-3 text-[12px] text-[var(--dash-danger)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-success)]/35 bg-[var(--dash-success)]/[0.08] px-3.5 py-3 text-[12px] text-[var(--dash-success)]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Disconnect confirmation */}
          {accountToDisconnect && (
            <div className="flex flex-col gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/40 bg-[var(--dash-danger)]/[0.06] p-4 motion-safe:animate-[fadeInUp_0.15s_ease-out]">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 w-4 h-4 shrink-0 text-[var(--dash-danger)]" />
                <div className="flex flex-col gap-1">
                  <span className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                    Disconnect {accountToDisconnect.displayName || accountToDisconnect.accountHandle}?
                  </span>
                  <p className="text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                    SOCIQ will no longer be able to publish or schedule posts to this{" "}
                    {getPlatformConfig(accountToDisconnect.platform).displayName} account.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--dash-divider)] pt-3">
                <button
                  type="button"
                  onClick={() => setAccountToDisconnect(null)}
                  disabled={Boolean(loadingActionId)}
                  className="dash-btn dash-btn-quiet"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDisconnect}
                  disabled={Boolean(loadingActionId)}
                  className="dash-btn dash-btn-secondary h-9 border-[var(--dash-danger)]/50 px-4 text-[12px] text-[var(--dash-danger)]"
                >
                  {loadingActionId ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" />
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
          <section aria-label="Connected accounts" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--dash-divider)] pb-2.5">
              <span className="dash-eyebrow">
                Connected accounts ({accounts.length})
              </span>
              {!isAdding && (
                <button
                  type="button"
                  onClick={() => setIsAdding(true)}
                  className="dash-btn dash-btn-quiet inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect account</span>
                </button>
              )}
            </div>

            {accounts.length === 0 && !isAdding ? (
              <EmptyState
                icon={<Radio className="h-5 w-5" />}
                title="No accounts connected"
                description="Connect your LinkedIn account so SOCIQ can target it for posts."
                action="Connect your first account"
                onAction={() => setIsAdding(true)}
              />
            ) : (
              <div className="flex flex-col gap-2.5">
                {accounts.map((acc) => {
                  const cfg = getPlatformConfig(acc.platform);
                  const isActionLoading = loadingActionId === acc._id;
                  const needsAttention =
                    acc.status === "attention_required" ||
                    acc.status === "expired" ||
                    acc.status === "error";
                  const isOAuth = acc.hasApiAuth || acc.authType === "oauth";

                  return (
                    <div
                      key={acc._id}
                      className="flex items-center justify-between gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-4 py-3.5"
                      style={
                        acc.isActive && isPlatformActive(acc.platform)
                          ? { borderLeftWidth: 3, borderLeftColor: cfg.accentColor }
                          : undefined
                      }
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <AccountAvatar
                          name={acc.displayName || cfg.displayName}
                          src={acc.avatarUrl}
                          className="h-10 w-10 text-[13px]"
                          imageClassName="h-10 w-10"
                        />

                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                              {acc.displayName || acc.accountHandle}
                            </span>
                            {acc.isActive && isPlatformActive(acc.platform) && (
                              <span className="dash-chip dash-chip-plain">Active channel</span>
                            )}
                            {isPlatformComingSoon(acc.platform) && (
                              <span className="dash-chip dash-chip-plain text-[var(--dash-text-secondary)]">
                                Coming Soon
                              </span>
                            )}
                          </div>

                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--dash-text-tertiary)]">
                            <PlatformChip platform={acc.platform} />
                            <span className="truncate font-[var(--font-geist-mono),monospace]">
                              {acc.accountHandle}
                            </span>
                            <span aria-hidden="true">·</span>
                            {needsAttention ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--dash-warning)]">
                                <AlertCircle className="w-3 h-3" />
                                Needs attention
                              </span>
                            ) : isPlatformComingSoon(acc.platform) ? (
                              <span className="font-medium text-[var(--dash-text-tertiary)]">
                                Unavailable · historical record
                              </span>
                            ) : isOAuth ? (
                              <span className="font-medium text-[var(--dash-success)]">
                                Connected
                              </span>
                            ) : (
                              <span className="font-medium text-[var(--dash-text-secondary)]">
                                Assisted profile
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex shrink-0 items-center gap-2">
                        {acc.status === "attention_required" && isPlatformActive(acc.platform) && (
                          <a
                            href={`/api/social-accounts/connect?platform=${acc.platform}`}
                            className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reconnect</span>
                          </a>
                        )}
                        {!acc.isActive &&
                          acc.status !== "attention_required" &&
                          isPlatformActive(acc.platform) && (
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleToggleActive(acc)}
                            className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                          >
                            Set active
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => setAccountToDisconnect(acc)}
                          className="dash-icon-btn h-8 w-8"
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
          </section>

          {/* Add Account form */}
          {isAdding && (
            <form
              onSubmit={handleConnect}
              className="flex flex-col gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-4 motion-safe:animate-[fadeInUp_0.15s_ease-out]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--dash-divider)] pb-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                    Connect a social channel
                  </span>
                  <span className="text-[11.5px] text-[var(--dash-text-tertiary)]">
                    The target account for scheduled and assisted publishing
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="dash-btn dash-btn-quiet shrink-0"
                >
                  Cancel
                </button>
              </div>

              {/* Platform Selector */}
              <div className="flex flex-col gap-2">
                <span className="dash-label">Platform</span>
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map((p) => {
                    const cfg = getPlatformConfig(p);
                    const selected = platform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPlatform(p)}
                        aria-pressed={selected}
                        className={`flex flex-col items-start gap-1.5 rounded-[var(--dash-radius-md)] border p-3 text-left transition-colors ${
                          selected
                            ? "border-[var(--dash-accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] hover:border-[var(--dash-divider-strong)]"
                        }`}
                      >
                        <PlatformChip platform={p} />
                        <span className="text-[12px] font-medium text-[var(--dash-text-primary)]">
                          {cfg.displayName}
                        </span>
                        <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                          {cfg.charLimit ? `${cfg.charLimit} chars` : "Assisted"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Planned channels: visible, never selectable or connectable */}
              <div className="flex flex-col gap-2" aria-label="Planned channels">
                {COMING_SOON_PLATFORMS.map((p) => (
                  <PlatformAvailabilityNote key={p} platform={p} compact />
                ))}
              </div>

              {/* Platform OAuth cards */}
              {platform === "linkedin" && (
                <PlatformAuthCard
                  platform="linkedin"
                  title="Official LinkedIn integration"
                  badge={integrations.linkedin?.configured ? "OAuth 2.0" : "Not configured"}
                  body={
                    integrations.linkedin?.configured
                      ? "Connect your real LinkedIn profile to unlock automatic API publishing."
                      : "LinkedIn connection is temporarily unavailable because the integration is not configured."
                  }
                  cta="Authorize with LinkedIn (OAuth 2.0)"
                  note="Automatic posting requires OAuth 2.0. Manual LinkedIn handle entry is disabled."
                  disabled={!integrations.linkedin?.configured}
                  disabledLabel="Integration not configured"
                />
              )}

              {/* LinkedIn cannot be added manually */}
              {platform === "linkedin" ? (
                <p className="rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-3.5 text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
                  LinkedIn accounts cannot be added manually. Use the official OAuth 2.0
                  button above to authenticate.
                </p>
              ) : null}

              {/* Submit */}
              <div className="flex items-center justify-end gap-3 border-t border-[var(--dash-divider)] pt-3">
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="dash-btn dash-btn-quiet"
                >
                  Cancel
                </button>
                {/* Manual connection is only available through LinkedIn OAuth above. */}
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-6 py-3.5 text-[11px] text-[var(--dash-text-tertiary)]">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Supported: {PLATFORMS.map((p) => getPlatformConfig(p).displayName).join(", ")}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Coming Soon: {COMING_SOON_PLATFORMS.map((p) => getPlatformConfig(p).displayName).join(", ")}
            </span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="dash-btn dash-btn-secondary h-8 px-4 text-[11.5px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A platform's own integration panel. The brand colour comes from the
 * platform configuration, so nothing about LinkedIn, Instagram or X is
 * hardcoded here.
 */
function PlatformAuthCard({
  platform,
  title,
  badge,
  body,
  cta,
  note,
  disabled = false,
  disabledLabel,
}: {
  platform: SocialPlatform;
  title: string;
  badge: string;
  body: string;
  cta: string;
  note?: string;
  disabled?: boolean;
  disabledLabel?: string;
}) {
  const cfg = getPlatformConfig(platform);

  return (
    <div
      className="flex flex-col gap-3 rounded-[var(--dash-radius-md)] border p-4"
      style={{
        borderColor: withAlpha(cfg.accentColor, 0.42),
        backgroundColor: withAlpha(cfg.accentColor, 0.06),
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-2 text-[12.5px] font-semibold text-[var(--dash-text-primary)]">
          <PlatformChip platform={platform} />
          <span className="truncate">{title}</span>
        </span>
        <span className="dash-chip dash-chip-plain shrink-0">{badge}</span>
      </div>

      <p className="text-[11.5px] leading-[1.6] text-[var(--dash-text-secondary)]">{body}</p>

      {disabled ? (
        <button
          type="button"
          disabled
          className="dash-btn dash-btn-secondary h-9 w-full cursor-not-allowed text-[12px]"
        >
          <span>{disabledLabel}</span>
        </button>
      ) : (
        <a
          href={`/api/social-accounts/connect?platform=${platform}`}
          className="dash-btn dash-btn-secondary h-9 w-full text-[12px]"
          style={{ borderColor: withAlpha(cfg.accentColor, 0.55) }}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>{cta}</span>
        </a>
      )}

      {note && (
        <p className="text-center text-[10.5px] leading-[1.5] text-[var(--dash-text-tertiary)]">
          {note}
        </p>
      )}
    </div>
  );
}
