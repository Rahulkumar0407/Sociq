/**
 * Error Sanitization Utility
 *
 * Prevents leaking raw runtime errors, stack traces, fetch failures,
 * or database internal messages to users.
 */

export function getSafeErrorMessage(error: unknown, fallback = "Could not complete operation right now."): string {
  if (!error) return fallback;

  const raw = typeof error === "string" ? error : (error as Error).message || "";

  // Strip technical network/fetch transport errors
  if (
    raw.includes("AuthRetryableFetchError") ||
    raw.includes("Failed to fetch") ||
    raw.includes("fetch failed") ||
    raw.includes("ECONNREFUSED") ||
    raw.includes("ENOTFOUND") ||
    raw.includes("NetworkError")
  ) {
    return "Network connection issue. Please check your connection and try again.";
  }

  // Strip database/ORM internal messages
  if (
    raw.includes("PGRST") ||
    raw.includes("relation") ||
    raw.includes("duplicate key") ||
    raw.includes("foreign key") ||
    raw.includes("violates") ||
    raw.includes("syntax error") ||
    raw.includes("PostgresError")
  ) {
    return "The service is temporarily unavailable. Please try again in a moment.";
  }

  // Strip timeout errors
  if (raw.toLowerCase().includes("timed out") || raw.toLowerCase().includes("timeout")) {
    return "The operation took too long. Please try again.";
  }

  // Strip internal LLM/AI model diagnostics
  if (
    raw.includes("LLM unavailable") ||
    raw.includes("low-confidence fallback") ||
    raw.includes("heuristic reject") ||
    raw.includes("ResourceExhausted") ||
    raw.includes("GoogleGenerativeAI")
  ) {
    return "Couldn't fully evaluate this topic right now.";
  }

  // Strip stack traces
  if (raw.includes("at ") || raw.includes("\n")) {
    const firstLine = raw.split("\n")[0].trim();
    if (firstLine.length > 0 && firstLine.length < 120 && !firstLine.includes("at ")) {
      return firstLine;
    }
    return fallback;
  }

  // Clean user-friendly message
  if (raw.length > 0 && raw.length <= 150) {
    return raw;
  }

  return fallback;
}
