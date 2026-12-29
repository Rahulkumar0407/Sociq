"use client";

import { useEffect, useState } from "react";

/**
 * Lightweight auth-presence check for the landing page.
 *
 * The landing nav/footer only need to know whether a Supabase session cookie
 * is present so they can show "Go to Dashboard"/"Dashboard" instead of the
 * logged-out links. Reading document.cookie avoids pulling the Supabase client
 * (~246 KB) into the landing bundle. Auth routes still enforce real session
 * validation on the server.
 */
export function hasAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return document.cookie
      .split(";")
      .some((part) => /^\s*sb-.*-auth-token(?:\.\d+)?=/.test(part));
  } catch {
    return false;
  }
}

export function useHasAuthCookie(): boolean {
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    const check = () => setAuthed(hasAuthCookie());
    check();
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return authed;
}
