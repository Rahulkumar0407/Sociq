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
      return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
    case "post_scheduled":
      return <Calendar className="w-4 h-4 text-[#5B5BF7] shrink-0" />;
    case "post_failed":
      return <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />;
    case "post_cancelled":
      return <XCircle className="w-4 h-4 text-amber-500 shrink-0" />;
    case "account_created":
      return <Sparkles className="w-4 h-4 text-[#7B7BFF] shrink-0" />;
    default:
      return <Bell className="w-4 h-4 text-[var(--dash-text-secondary)] shrink-0" />;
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
        aria-label={`Notifications ${unreadCount > 0 ? `(${unreadCount} unread)` : ""}`}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`relative p-2.5 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${
          isOpen
            ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
            : unreadCount > 0
            ? "border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--accent)] hover:border-[var(--accent)]"
            : "border-[var(--dash-divider)] hover:border-[var(--dash-text-primary)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
        }`}
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="absolute right-0 mt-2 w-[360px] sm:w-[400px] max-w-[90vw] bg-[var(--dash-card)] border border-[var(--dash-divider)] rounded-xl shadow-2xl z-50 overflow-hidden flex flex-col max-h-[500px] animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Header */}
          <div className="p-3.5 px-4 border-b border-[var(--dash-divider)] flex items-center justify-between gap-2 bg-[var(--dash-header-bg)]">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-[var(--dash-text-primary)]">Notifications</span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] font-[var(--font-geist-mono),monospace]">
                  {unreadCount} unread
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dash-text-tertiary)] hover:text-[var(--accent)] transition-colors focus-visible:outline-none"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all as read</span>
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-[var(--dash-divider)] bg-[var(--dash-card-hover)]/30 text-[11px]">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                filter === "all"
                  ? "bg-[var(--dash-card)] text-[var(--dash-text-primary)] shadow-xs"
                  : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                filter === "unread"
                  ? "bg-[var(--dash-card)] text-[var(--dash-text-primary)] shadow-xs"
                  : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {/* Content List */}
          <div className="overflow-y-auto divide-y divide-[var(--dash-divider)]/50 flex-1">
            {isLoading && notifications.length === 0 ? (
              <div className="p-8 flex flex-col items-center justify-center text-[var(--dash-text-tertiary)] gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-[12px]">Loading updates...</span>
              </div>
            ) : error ? (
              <div className="p-6 text-center text-rose-500 text-[12px]">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={fetchNotifications}
                  className="block mx-auto mt-2 text-[11px] underline text-[var(--dash-text-secondary)]"
                >
                  Retry
                </button>
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center justify-center text-[var(--dash-text-tertiary)] gap-2">
                <div className="w-10 h-10 rounded-full bg-[var(--dash-card-hover)] flex items-center justify-center">
                  <Check className="w-5 h-5 opacity-60" />
                </div>
                <span className="text-[13px] font-medium text-[var(--dash-text-secondary)]">All caught up!</span>
                <p className="text-[12px] max-w-[200px]">
                  {filter === "unread"
                    ? "You have no unread notifications."
                    : "No notifications recorded yet."}
                </p>
              </div>
            ) : (
              filteredNotifications.map((n) => {
                const notifId = n._id || n.id;
                return (
                  <div
                    key={notifId}
                    onClick={() => {
                      if (!n.isRead && notifId) handleMarkAsRead(notifId);
                    }}
                    className={`p-3.5 px-4 text-left transition-colors flex items-start gap-3 cursor-pointer ${
                      n.isRead
                        ? "hover:bg-[var(--dash-card-hover)]/40 opacity-75"
                        : "bg-[var(--accent)]/5 hover:bg-[var(--accent)]/10"
                    }`}
                  >
                    <div className="mt-0.5">{getEventIcon(n.eventType)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[12px] font-semibold text-[var(--dash-text-primary)] truncate">
                          {n.title}
                        </span>
                        <span className="text-[10px] text-[var(--dash-text-tertiary)] shrink-0 font-[var(--font-geist-mono),monospace]">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--dash-text-secondary)] line-clamp-2 leading-relaxed">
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
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                          >
                            <span>View details</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                    {!n.isRead && (
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 mt-1.5" />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
