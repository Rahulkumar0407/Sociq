"use client";

import React, { useEffect, useRef } from "react";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";

export interface ProductTourProps {
  userId: string | null;
  enabled?: boolean;
}

const STORAGE_KEY = (userId: string) => `sociq_tour_completed_${userId}`;

async function setTourStatus(status: "completed" | "dismissed") {
  try {
    const supabase = getBrowserSupabaseClient();
    await supabase.auth.updateUser({ data: { sociq_tour_status: status } });
  } catch {
    // best effort
  }
}

function isOnboardingCompleted(): boolean {
  if (typeof window === "undefined") return false;
  if (localStorage.getItem("sociq_onboarding_completed") === "true") return true;
  return false;
}

export default function ProductTour({ userId, enabled = true }: ProductTourProps) {
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);
  const startedRef = useRef(false);
  const dismissedRef = useRef(false);

  const runTour = (force = false) => {
    if (startedRef.current && !force) return;
    startedRef.current = true;

    const steps: DriveStep[] = [
      { popover: { title: "Welcome to SOCIQ", description: "SOCIQ helps you discover ideas, write in your voice, adapt for channels, and publish with control." } },
      { element: '[data-tour="tour-discover"]', popover: { title: "Ideas", description: "Approved and rejected topics. Discover what to post." } },
      { element: '[data-tour="tour-create"]', popover: { title: "Create", description: "Generate LinkedIn drafts in your own voice." } },
      { element: '[data-tour="tour-content"]', popover: { title: "Content", description: "Saved drafts and content management." } },
      { element: '[data-tour="tour-calendar"]', popover: { title: "Calendar", description: "Scheduling and publication history." } },
      { element: '[data-tour="tour-settings"]', popover: { title: "Settings", description: "Persona, Story Bank, writing voice, API credentials and automation preferences." } },
      { popover: { title: "Ready to create", description: "You're all set. Start creating your first post." } },
    ];

    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const d = driver({
      showProgress: true,
      allowClose: true,
      animate: !reduced,
      overlayColor: "rgba(0,0,0,0.55)",
      steps,
      onPopoverRender: (popover: any) => {
        // Add Skip tour button
        const footer = popover?.wrapper?.querySelector?.(".driver-popover-footer") ||
          popover?.wrapper?.querySelector?.(".driver-popover-navigation-btns")?.parentElement;
        if (footer && !footer.querySelector("[data-skip-tour]")) {
          const btn = document.createElement("button");
          btn.setAttribute("data-skip-tour", "true");
          btn.textContent = "Skip tour";
          btn.className = "driver-skip-btn";
          btn.onclick = () => {
            dismissedRef.current = true;
            localStorage.setItem(STORAGE_KEY(userId!), "1");
            setTourStatus("dismissed");
            d.destroy();
          };
          footer.appendChild(btn);
        }
      },
      onDestroyStarted: () => {
        if (userId) {
          localStorage.setItem(STORAGE_KEY(userId), "1");
          if (dismissedRef.current) {
            setTourStatus("dismissed");
          } else {
            setTourStatus("completed");
          }
          dismissedRef.current = false;
        }
        d.destroy();
      },
    });

    driverRef.current = d;
    setTimeout(() => d.drive(), 800);
  };

  useEffect(() => {
    if (!enabled || !userId) return;
    if (typeof window === "undefined") return;
    if (localStorage.getItem(STORAGE_KEY(userId))) return;

    let cancelled = false;
    (async () => {
      try {
        const supabase = getBrowserSupabaseClient();
        const { data } = await supabase.auth.getUser();
        const meta = data.user?.user_metadata ?? {};
        const status = meta.sociq_tour_status;
        if (status === "completed" || status === "dismissed") {
          localStorage.setItem(STORAGE_KEY(userId), "1");
          return;
        }
        // Only show for genuinely new accounts marked pending during provisioning
        if (status !== "pending") return;
        // Require onboarding completed (localStorage or durable metadata)
        const onboardingDone =
          isOnboardingCompleted() || meta.sociq_onboarding_completed === true;
        if (!onboardingDone) return;
        if (cancelled) return;
        if (!startedRef.current) {
          runTour(false);
        }
      } catch {
        // fall through
      }
    })();

    const onReplay = () => runTour(true);
    window.addEventListener("sociq:replay-tour", onReplay);

    return () => {
      cancelled = true;
      window.removeEventListener("sociq:replay-tour", onReplay);
      driverRef.current?.destroy();
    };
  }, [userId, enabled]);

  // Handle completion marking: when tour finishes normally, mark completed.
  // We patch onDestroyStarted above? It runs for both close and complete.
  // To distinguish, set a flag when skip clicked.
  // Simpler: mark completed on destroy if not already dismissed.
  // Already handled via skip setting dismissed. For close icon, treat as dismissed too.
  // We need ensure completed on last step Done. Driver.js onDestroyStarted fires on done as well.
  // We'll mark based on whether skip was clicked: use a ref.
  // (Re-implement marking in a separate effect not possible; handle in onPopoverRender? no.)
  // Instead, mark completed when reaching final step's next button.
  // Driver.js doesn't expose easily; use onDestroyStarted to mark completed if not dismissed.
  // We'll adjust: in onDestroyStarted, check a ref `dismissedRef`.
  const styles = `
    .driver-popover { border-radius: 12px; font-family: inherit; max-width: 360px; }
    .driver-popover-title { font-weight: 600; font-size: 16px; }
    .driver-popover-description { font-size: 14px; line-height: 1.5; }
    .driver-popover-footer { display: flex; gap: 8px; align-items: center; justify-content: flex-end; flex-wrap: wrap; }
    .driver-popover-next-btn, .driver-popover-prev-btn { border-radius: 8px; padding: 6px 12px; font-size: 13px; }
    .driver-popover-next-btn { background: #ea580c; color: #fff; border: none; }
    .driver-popover-prev-btn { background: transparent; color: inherit; border: 1px solid rgba(127,127,127,0.3); }
    .driver-skip-btn { background: transparent; color: inherit; border: none; font-size: 12px; opacity: 0.7; margin-right: auto; cursor: pointer; }
    .driver-popover-progress-text { font-size: 11px; opacity: 0.6; }
  `;
  return <style dangerouslySetInnerHTML={{ __html: styles }} />;
}