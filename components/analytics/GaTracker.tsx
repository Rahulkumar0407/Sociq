"use client";

import React, { useEffect } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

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

// Module-level dedup to survive remounts
let lastTracked: string | null = null;

export default function GaTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!MEASUREMENT_ID) return;
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator !== "undefined" && navigator.doNotTrack === "1") return;
    if (localStorage.getItem("sociq_analytics_consent") === "denied") return;

    const url = sanitizeUrl(pathname, searchParams);
    if (lastTracked === url) return;
    lastTracked = url;

    const sendPageView = () => {
      const w = window as unknown as { gtag?: (...args: unknown[]) => void };
      if (typeof w.gtag !== "function") return false;
      w.gtag("event", "page_view", {
        page_path: url,
        page_location: window.location.origin + url,
        page_title: sanitizePageTitle(pathname),
      });
      return true;
    };
    // gtag loads lazily (lazyOnload): retry once shortly after mount so the
    // initial page_view is queued into the dataLayer stub once it exists.
    if (!sendPageView()) {
      const t = setTimeout(sendPageView, 1500);
      return () => clearTimeout(t);
    }
  }, [pathname, searchParams]);

  if (!MEASUREMENT_ID || process.env.NODE_ENV !== "production") return null;

  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`} strategy="lazyOnload" />
      <Script id="ga-init" strategy="lazyOnload">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', '${MEASUREMENT_ID}', { send_page_view: false });
        `}
      </Script>
    </>
  );
}