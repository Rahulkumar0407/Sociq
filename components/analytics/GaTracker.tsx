"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

/**
 * How long to wait after the page load event before loading gtag when the
 * visitor has not interacted. Any interaction loads it immediately. This
 * keeps analytics off the critical path (main-thread + network) while still
 * capturing sessions for passive visitors.
 */
const ANALYTICS_IDLE_DELAY_MS = 3500;

const SENSITIVE_PARAMS = ["token", "code", "access_token", "refresh_token", "secret", "key", "password", "id", "workspace", "user", "post"];

function sanitizePrivatePath(pathname: string): string {
  // Collapse dynamic/private segments to a generic route name
  if (pathname.startsWith("/dashboard")) return "/dashboard";
  if (pathname.startsWith("/create")) return "/create";
  if (pathname.startsWith("/auth")) return "/auth";
  return pathname;
}

function sanitizeUrl(pathname: string, searchParams: URLSearchParams | null): string {
  const base = sanitizePrivatePath(pathname);
  // Private routes: never include query params
  if (base !== pathname) return base;
  if (!searchParams) return base;
  const params = new URLSearchParams();
  searchParams.forEach((value, key) => {
    if (!SENSITIVE_PARAMS.includes(key.toLowerCase())) {
      params.set(key, value);
    }
  });
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function sanitizePageTitle(pathname: string): string {
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/create") ||
    pathname.startsWith("/auth")
  ) {
    return "SOCIQ Workspace";
  }
  return document.title;
}

// Module-level guards/dedup to survive remounts
let gtagInitialized = false;
let lastTracked: string | null = null;

function isAnalyticsAllowed(): boolean {
  if (!MEASUREMENT_ID) return false;
  if (process.env.NODE_ENV !== "production") return false;
  if (typeof navigator !== "undefined" && navigator.doNotTrack === "1") return false;
  try {
    if (localStorage.getItem("sociq_analytics_consent") === "denied") return false;
  } catch {
    return false;
  }
  return true;
}

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

export default function GaTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [enabled, setEnabled] = useState(false);

  // 1. Gate loading on first interaction or after load + idle delay.
  useEffect(() => {
    if (enabled) return;
    if (!isAnalyticsAllowed()) return;

    let cancelled = false;
    let delayTimer: number | undefined;
    let idleHandle: number | undefined;
    let loadListenerAttached = false;

    const interactionEvents = ["pointerdown", "keydown", "touchstart", "wheel"] as const;

    const clearTimers = () => {
      if (delayTimer !== undefined) {
        window.clearTimeout(delayTimer);
        delayTimer = undefined;
      }
      const w = window as Window & {
        cancelIdleCallback?: (handle: number) => void;
      };
      if (idleHandle !== undefined && typeof w.cancelIdleCallback === "function") {
        w.cancelIdleCallback(idleHandle);
        idleHandle = undefined;
      }
    };

    const removeListeners = () => {
      for (const ev of interactionEvents) {
        window.removeEventListener(ev, onInteraction);
      }
      if (loadListenerAttached) {
        window.removeEventListener("load", onLoad);
        loadListenerAttached = false;
      }
    };

    const cleanup = () => {
      clearTimers();
      removeListeners();
    };

    function enable() {
      if (cancelled) return;
      cancelled = true;
      cleanup();
      setEnabled(true);
    }

    function onInteraction() {
      enable();
    }

    const scheduleLoad = () => {
      if (cancelled) return;
      delayTimer = window.setTimeout(() => {
        const w = window as Window & {
          requestIdleCallback?: (
            cb: () => void,
            opts?: { timeout?: number },
          ) => number;
        };
        if (typeof w.requestIdleCallback === "function") {
          idleHandle = w.requestIdleCallback(enable, { timeout: 1500 });
        } else {
          enable();
        }
      }, ANALYTICS_IDLE_DELAY_MS);
    };

    function onLoad() {
      loadListenerAttached = false;
      scheduleLoad();
    }

    for (const ev of interactionEvents) {
      window.addEventListener(ev, onInteraction, { passive: true, once: true });
    }

    if (document.readyState === "complete") {
      scheduleLoad();
    } else {
      window.addEventListener("load", onLoad, { once: true });
      loadListenerAttached = true;
    }

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [enabled]);

  // 2. Inject the gtag bootstrap + script once enabled, preserving the exact
  //    dataLayer/config contract with send_page_view disabled.
  useEffect(() => {
    if (!enabled) return;
    if (!isAnalyticsAllowed()) return;
    if (gtagInitialized) return;
    gtagInitialized = true;

    const w = window as GtagWindow;
    w.dataLayer = w.dataLayer || [];
    const dataLayer = w.dataLayer;

    const gtag = function (..._args: unknown[]) {
      // Mirror Google's snippet exactly: push the Arguments object so
      // gtag.js processes queued commands the same way as inline bootstrap.
      dataLayer.push(arguments);
    };
    w.gtag = gtag;

    gtag("js", new Date());
    gtag("config", MEASUREMENT_ID, { send_page_view: false });

    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    script.dataset.sociqGa = "true";
    document.head.appendChild(script);
  }, [enabled]);

  // 3. Track page views once analytics is enabled (and on client navigations).
  useEffect(() => {
    if (!enabled) return;
    if (!isAnalyticsAllowed()) return;
    const w = window as GtagWindow;
    if (typeof w.gtag !== "function") return;

    const url = sanitizeUrl(pathname, searchParams);
    if (lastTracked === url) return;
    lastTracked = url;

    w.gtag("event", "page_view", {
      page_path: url,
      page_location: window.location.origin + url,
      page_title: sanitizePageTitle(pathname),
    });
  }, [enabled, pathname, searchParams]);

  return null;
}
