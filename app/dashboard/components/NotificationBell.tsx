"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  XCircle,
  Sparkles,
  ExternalLink,
  Loader2,
} from "lucide-react";
import type { IInAppNotification } from "@/lib/types";

function formatRelativeTime(dateInput?: Date | string): string {
  if (!dateInput) return "just now";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function getEventIcon(eventType: string) {
  switch (eventType) {
    case "post_published":
      return <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--dash-success)]" />;
    case "post_scheduled":
      return <Calendar className="w-4 h-4 shrink-0 text-[var(--dash-accent)]" />;
    case "post_failed":
      return <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--dash-danger)]" />;
    case "post_cancelled":
      return <XCircle className="w-4 h-4 shrink-0 text-[var(--dash-warning)]" />;
    case "account_created":
      return <Sparkles className="w-4 h-4 shrink-0 text-[var(--dash-accent)]" />;
    default:
      return <Bell className="w-4 h-4 shrink-0 text-[var(--dash-text-tertiary)]" />;
  }
}

export default function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<IInAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) throw new Error("Failed to fetch notifications");
      const data = await res.json();
      if (data.success) {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
        setError(null);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30_000);
    return () => clearInterval(interval);
  }, []);

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Escape key to close
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handleMarkAsRead = async (id?: string) => {
    if (!id) return;
    try {
      // Optimistic update
      setNotifications((prev) =>
        prev.map((n) => ((n._id === id || n.id === id) ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_read", notificationId: id }),
      });
    } catch {
      fetchNotifications();
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      // Optimistic update
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);

      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
    } catch {
      fetchNotifications();
    }
  };

  const filteredNotifications = filter === "unread" ? notifications.filter((n) => !n.isRead) : notifications;

  return (
    <div className="relative" ref={containerRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchNotifications();
        }}
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`dash-icon-btn relative ${isOpen ? "bg-[var(--dash-surface-muted)] text-[var(--dash-text-primary)]" : ""}`}
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
      >
        <Bell className="w-[17px] h-[17px]" />
        {unreadCount > 0 && (
          <span className="absolute top-0 right-0 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[var(--dash-accent-strong)] px-1 text-[9px] font-bold text-[var(--dash-berry-deep)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="absolute right-0 z-50 mt-2 flex max-h-[min(520px,72vh)] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] shadow-[var(--dash-shadow-pop)] motion-safe:animate-[fadeInUp_0.16s_ease-out] sm:w-[400px]"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--dash-divider)] px-4 py-3">
            <div className="flex items-baseline gap-2">
              <span className="dash-display text-[17px] text-[var(--dash-text-primary)]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="dash-figure text-[11px] font-semibold text-[var(--dash-accent)]">
                  {unreadCount} unread
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="dash-btn dash-btn-quiet inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Filter tabs */}
          <div
            className="flex shrink-0 items-center gap-5 border-b border-[var(--dash-divider)] px-4 text-[11px]"
            role="tablist"
            aria-label="Notification filter"
          >
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="dash-filter"
              aria-selected={filter === "all"}
              role="tab"
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className="dash-filter"
              aria-selected={filter === "unread"}
              role="tab"
            >
              Unread ({unreadCount})
            </button>
          </div>

          {/* Content List */}
          <div className="dash-scroll min-h-0 flex-1 overflow-y-auto">
            <p role="status" aria-live="polite" className="sr-only">
              {unreadCount > 0
                ? `${unreadCount} unread notifications`
                : "No unread notifications"}
            </p>

            {isLoading && notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 p-10 text-[var(--dash-text-tertiary)]">
                <Loader2 className="w-5 h-5 motion-safe:animate-spin" />
                <span className="text-[12px]">Loading updates...</span>
              </div>
            ) : error ? (
              <div className="p-6 text-center text-[12px] text-[var(--dash-danger)]">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={fetchNotifications}
                  className="dash-link mx-auto mt-2 block text-[11px]"
                >
                  Retry
                </button>
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 p-10 text-center text-[var(--dash-text-tertiary)]">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)]">
                  <Check className="w-4 h-4 opacity-70" />
                </div>
                <span className="text-[13px] font-medium text-[var(--dash-text-secondary)]">
                  All caught up
                </span>
                <p className="max-w-[24ch] text-[12px] leading-relaxed">
                  {filter === "unread"
                    ? "You have no unread notifications."
                    : "No notifications recorded yet."}
                </p>
              </div>
            ) : (
              <ul className="flex flex-col">
                {filteredNotifications.map((n) => {
                  const notifId = n._id || n.id;
                  return (
                    <li
                      key={notifId}
                      onClick={() => {
                        if (!n.isRead && notifId) handleMarkAsRead(notifId);
                      }}
                      className={`flex cursor-pointer items-start gap-3 border-b border-[var(--dash-divider)] px-4 py-3 transition-colors last:border-b-0 ${
                        n.isRead
                          ? "hover:bg-[var(--dash-surface-muted)]"
                          : "bg-[var(--accent-soft)] hover:bg-[var(--dash-surface-muted)]"
                      }`}
                    >
                      <div className="mt-0.5">{getEventIcon(n.eventType)}</div>

                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-[12.5px] text-[var(--dash-text-primary)] ${
                              n.isRead ? "font-medium" : "font-semibold"
                            }`}
                          >
                            {n.title}
                          </span>
                          <span className="dash-figure shrink-0 text-[10px] text-[var(--dash-text-tertiary)]">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>

                        <p className="text-[12px] leading-[1.55] text-[var(--dash-text-secondary)]">
                          {n.message}
                        </p>

                        {n.actionUrl && (
                          <div className="mt-2 flex items-center gap-1.5">
                            <a
                              href={n.actionUrl}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!n.isRead && notifId) handleMarkAsRead(notifId);
                                setIsOpen(false);
                              }}
                              className="dash-link inline-flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <span>View details</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </div>

                      {!n.isRead && (
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--dash-accent-strong)]"
                          aria-hidden="true"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
