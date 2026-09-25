"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AtSign, Camera, ChevronDown, PanelsTopLeft, Send } from "lucide-react";

export interface SocialPlatformOption {
  platform: "LinkedIn" | "X" | "Instagram";
  detail: string;
}

interface SocialButtonProps {
  platforms: readonly SocialPlatformOption[];
}

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function PlatformIcon({ platform }: { platform: SocialPlatformOption["platform"] }) {
  if (platform === "LinkedIn") return <PanelsTopLeft className="h-4 w-4" aria-hidden="true" />;
  if (platform === "Instagram") return <Camera className="h-4 w-4" aria-hidden="true" />;
  return <AtSign className="h-4 w-4" aria-hidden="true" />;
}

export default function SocialButton({ platforms }: SocialButtonProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SocialPlatformOption["platform"] | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative mt-6 flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? "sociq-social-preview-menu" : undefined}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#8A2E5E]/20 bg-[#FFFDF7]/65 px-4 py-2 font-mono-tech text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--land-ink)] transition-colors hover:bg-[#FFC24B]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/15 dark:bg-white/[0.05] dark:text-[#FFF6DE]"
      >
        <Send className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{selected ? `Preview ${selected}` : "Send to"}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <span className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[var(--land-soft)]">Demo only · previews adaptations</span>
      <AnimatePresence>
        {open && (
          <motion.div
            id="sociq-social-preview-menu"
            role="menu"
            initial={{ opacity: 0, y: reduce ? 0 : 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 top-[calc(100%+0.5rem)] z-20 w-56 overflow-hidden rounded-2xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/95 p-1.5 shadow-[0_18px_50px_-18px_rgba(138,46,94,0.35)] backdrop-blur-xl dark:border-white/12 dark:bg-[#121620]/95"
          >
            {platforms.map((option) => (
              <button
                key={option.platform}
                type="button"
                role="menuitem"
                onClick={() => {
                  setSelected(option.platform);
                  setOpen(false);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:hover:bg-white/[0.06]"
              >
                <PlatformIcon platform={option.platform} />
                <span>
                  <span className="block font-body text-sm font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Preview {option.platform}</span>
                  <span className="mt-0.5 block font-body text-xs text-[var(--land-soft)] dark:text-[#F4DDBB]">{option.detail}</span>
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <span className="sr-only" aria-live="polite">{selected ? `${selected} adaptation selected for preview.` : ""}</span>
    </div>
  );
}
