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

export default function ProductTour({ userId, enabled = true }: ProductTourProps) {
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);

  useEffect(() => {
    if (!enabled || !userId) return;
    if (typeof window === "undefined") return;
    if (localStorage.getItem(STORAGE_KEY(userId))) return;

    let cancelled = false;
    (async () => {
      try {
        const supabase = getBrowserSupabaseClient();
        const { data } = await supabase.auth.getUser();
        if (data.user?.user_metadata?.sociq_tour_completed) {
          localStorage.setItem(STORAGE_KEY(userId), "1");
          return;
        }
      } catch {
        // fall through
      }
      if (cancelled) return;

      const complete = async () => {
        localStorage.setItem(STORAGE_KEY(userId), "1");
        try {
          const supabase = getBrowserSupabaseClient();
          await supabase.auth.updateUser({ data: { sociq_tour_completed: true } });
        } catch {
          // best effort
        }
      };

      const steps: DriveStep[] = [
        { popover: { title: "Welcome to SOCIQ", description: "SOCIQ helps you discover ideas, write in your voice, adapt for channels, and publish with control." } },
        { element: '[data-tour="tour-discover"]', popover: { title: "Ideas", description: "Approved and rejected topics. Discover what to post." } },
        { element: '[data-tour="tour-create"]', popover: { title: "Create", description: "Generate LinkedIn drafts in your own voice." } },
        { element: '[data-tour="tour-content"]', popover: { title: "Content", description: "Saved drafts and content management." } },
        { element: '[data-tour="tour-calendar"]', popover: { title: "Calendar", description: "Scheduling and publication history." } },
        { element: '[data-tour="tour-settings"]', popover: { title: "Settings", description: "Persona, Story Bank, writing voice, API credentials and automation preferences." } },
        { popover: { title: "Ready to create", description: "You're all set. Start creating your first post." } },
      ];

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const d = driver({
        showProgress: true,
        allowClose: true,
        animate: !reduced,
        steps,
        onDestroyStarted: () => {
          complete();
          d.destroy();
        },
      });
      driverRef.current = d;
      setTimeout(() => {
        if (!cancelled) d.drive();
      }, 800);
    })();

    return () => {
      cancelled = true;
      driverRef.current?.destroy();
    };
  }, [userId, enabled]);

  return null;
}