"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Controlled 12-hour time picker with atomic commit.
 *
 * Why not <input type="time">: the native control fires change per segment
 * (hour, then minute, then AM/PM). Wiring that straight to a settings save
 * re-renders/remounts the input mid-edit (picker closes, focus is lost) and
 * persists intermediate values. This component keeps all edits in local
 * temp state and calls onCommit exactly once, on Done, with the complete
 * HH:mm value. Cancel (or Escape / click-outside) preserves the old value.
 */

interface TimeParts {
  hour12: number; // 1-12
  minute: number; // 0-59
  ampm: "AM" | "PM";
}

function parseHHmm(value: string): TimeParts {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? "").trim());
  if (!m) return { hour12: 9, minute: 0, ampm: "AM" };
  const h24 = Number(m[1]);
  const minute = Math.min(59, Math.max(0, Number(m[2]) || 0));
  if (!Number.isFinite(h24) || h24 < 0 || h24 > 23) return { hour12: 9, minute: 0, ampm: "AM" };
  const ampm: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, ampm };
}

function toHHmm(parts: TimeParts): string {
  const h24 = parts.ampm === "PM" ? (parts.hour12 % 12) + 12 : parts.hour12 % 12;
  return `${String(h24).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

function formatDisplay(parts: TimeParts): string {
  return `${String(parts.hour12).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")} ${parts.ampm}`;
}

export interface TimePickerProps {
  /** Stored value in 24-hour "HH:mm" format. */
  value: string;
  /** Called exactly once per confirmed edit, with the complete HH:mm value. */
  onCommit: (valueHHmm: string) => void;
  disabled?: boolean;
  ariaLabel: string;
}

export default function TimePicker({ value, onCommit, disabled, ariaLabel }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState<TimeParts>(() => parseHHmm(value));
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hourRef = useRef<HTMLSelectElement>(null);

  const display = formatDisplay(parseHHmm(value));

  const close = (commit: boolean) => {
    if (commit) onCommit(toHHmm(temp));
    setOpen(false);
    // Return focus to the trigger so keyboard users land back on the field.
    buttonRef.current?.focus();
  };

  const openPicker = () => {
    if (disabled) return;
    setTemp(parseHHmm(value));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    hourRef.current?.focus();
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const hourOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  const minuteOptions = Array.from({ length: 60 }, (_, i) => i);

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape") {
          e.preventDefault();
          close(false);
        } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "SELECT") {
          e.preventDefault();
          close(true);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openPicker())}
        className="dash-field flex h-9 w-full items-center justify-between px-2.5 text-left text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span>{display}</span>
        <span aria-hidden="true" className="text-[var(--dash-text-tertiary)]">▾</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Choose time — ${ariaLabel}`}
          className="absolute left-0 top-full z-50 mt-2 flex w-[264px] max-w-[90vw] flex-col gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.28)]"
        >
          <div className="flex items-center gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-[var(--dash-text-secondary)]">
              Hour
              <select
                ref={hourRef}
                aria-label="Hour"
                value={temp.hour12}
                onChange={(e) => setTemp((t) => ({ ...t, hour12: Number(e.target.value) }))}
                className="dash-field h-9 px-2 text-[12px]"
              >
                {hourOptions.map((h) => (
                  <option key={h} value={h}>{String(h).padStart(2, "0")}</option>
                ))}
              </select>
            </label>
            <span aria-hidden="true" className="pt-5 text-[var(--dash-text-secondary)]">:</span>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--dash-text-secondary)]">
              Minute
              <select
                aria-label="Minute"
                value={temp.minute}
                onChange={(e) => setTemp((t) => ({ ...t, minute: Number(e.target.value) }))}
                className="dash-field h-9 px-2 text-[12px]"
              >
                {minuteOptions.map((m) => (
                  <option key={m} value={m}>{String(m).padStart(2, "0")}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--dash-text-secondary)]">
              AM/PM
              <select
                aria-label="AM or PM"
                value={temp.ampm}
                onChange={(e) => setTemp((t) => ({ ...t, ampm: e.target.value as "AM" | "PM" }))}
                className="dash-field h-9 px-2 text-[12px]"
              >
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--dash-divider)] pt-2.5">
            <button
              type="button"
              onClick={() => close(false)}
              className="dash-btn dash-btn-quiet h-8 px-3 text-[11.5px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => close(true)}
              className="dash-btn dash-btn-primary h-8 px-3 text-[11.5px]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
