/**
 * Sanitizes a user-supplied post-auth / post-OAuth redirect path.
 * Prevents open-redirect bypasses including protocol-relative URLs (`//evil.com`),
 * backslash variants (`/\evil.com`), encoded slashes (`/%2fevil.com`, `/%5cevil.com`),
 * and control characters.
 */
export function sanitizeSafeRelativeRedirect(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.includes("\\") || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return fallback;
  }

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }

  if (
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    decoded.includes("\\") ||
    trimmed.startsWith("//") ||
    /[\u0000-\u001f\u007f]/.test(decoded)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://sociq.local");
    if (parsed.origin !== "https://sociq.local") return fallback;
    const decodedPathname = decodeURIComponent(parsed.pathname);
    if (decodedPathname.startsWith("//") || decodedPathname.includes("\\")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

