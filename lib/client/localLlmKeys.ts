/**
 * Local-only storage for the user's own LLM API keys (Groq / Gemini).
 *
 * Keys live exclusively in this browser's localStorage. They are never
 * uploaded for storage: the only time a key leaves the device is when the
 * user explicitly starts a generation / connection test from this browser,
 * where it is sent over HTTPS for that single request and used transiently
 * by the server (never persisted, never logged). Scheduled server-side runs
 * therefore cannot use a browser-only key and fail closed.
 */

export type LocalLlmProvider = "groq" | "gemini";

export type LocalLlmKeyStatus = "unknown" | "valid" | "invalid" | "rate_limited";

export interface StoredLocalLlmKey {
  apiKey: string;
  savedAt: string;
  lastVerifiedAt: string | null;
  status: LocalLlmKeyStatus;
}

export type LocalLlmKeyRecord = Record<LocalLlmProvider, StoredLocalLlmKey | null>;

const STORAGE_KEY = "sociq:local-llm-keys:v1";
export const LOCAL_LLM_KEYS_EVENT = "sociq:local-llm-keys-changed";
export const TRANSIENT_KEYS_HEADER = "x-sociq-local-llm-keys";

const EMPTY: LocalLlmKeyRecord = { groq: null, gemini: null };

function isStoredKey(value: unknown): value is StoredLocalLlmKey {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.apiKey === "string" && v.apiKey.length > 0;
}

export function loadLocalLlmKeys(): LocalLlmKeyRecord {
  if (typeof window === "undefined") return { ...EMPTY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<Record<LocalLlmProvider, unknown>>;
    return {
      groq: isStoredKey(parsed.groq) ? (parsed.groq as StoredLocalLlmKey) : null,
      gemini: isStoredKey(parsed.gemini) ? (parsed.gemini as StoredLocalLlmKey) : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

function persist(record: LocalLlmKeyRecord) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage full/blocked (private mode): keys simply won't persist.
  }
  window.dispatchEvent(new CustomEvent(LOCAL_LLM_KEYS_EVENT));
}

export function saveLocalLlmKey(provider: LocalLlmProvider, apiKey: string): StoredLocalLlmKey {
  const record = loadLocalLlmKeys();
  const entry: StoredLocalLlmKey = {
    apiKey: apiKey.trim(),
    savedAt: new Date().toISOString(),
    lastVerifiedAt: record[provider]?.lastVerifiedAt ?? null,
    status: record[provider]?.status ?? "unknown",
  };
  record[provider] = entry;
  persist(record);
  return entry;
}

export function updateLocalLlmKeyVerification(
  provider: LocalLlmProvider,
  patch: Partial<Pick<StoredLocalLlmKey, "lastVerifiedAt" | "status">>,
): void {
  const record = loadLocalLlmKeys();
  const existing = record[provider];
  if (!existing) return;
  record[provider] = { ...existing, ...patch };
  persist(record);
}

export function removeLocalLlmKey(provider: LocalLlmProvider): void {
  const record = loadLocalLlmKeys();
  record[provider] = null;
  persist(record);
}

export function hasUsableLocalLlmKey(record: LocalLlmKeyRecord = loadLocalLlmKeys()): boolean {
  return Boolean(
    (record.groq && record.groq.status !== "invalid") ||
      (record.gemini && record.gemini.status !== "invalid"),
  );
}

/** ••••last4 display hint for a stored key. */
export function maskLocalLlmKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length >= 8) return `••••${trimmed.slice(-4)}`;
  return "••••••••";
}

/**
 * Encodes the locally stored keys for transient, per-request transport to
 * the SOCIQ server (generation started from this browser only). The server
 * uses them for that request and never stores them.
 */
export function getTransientLocalLlmKeysHeader(): string | null {
  const record = loadLocalLlmKeys();
  const payload: { groqApiKey?: string; geminiApiKey?: string } = {};
  if (record.groq?.apiKey) payload.groqApiKey = record.groq.apiKey;
  if (record.gemini?.apiKey) payload.geminiApiKey = record.gemini.apiKey;
  if (!payload.groqApiKey && !payload.geminiApiKey) return null;
  const json = JSON.stringify(payload);
  const base64 = btoa(unescape(encodeURIComponent(json)));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** fetch() that attaches the transient local-keys header when keys exist. */
export function fetchWithLocalLlmKeys(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headerValue = getTransientLocalLlmKeysHeader();
  if (!headerValue) return fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set(TRANSIENT_KEYS_HEADER, headerValue);
  return fetch(input, { ...init, headers });
}
