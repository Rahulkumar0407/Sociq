export type UserLLMProvider = "groq" | "gemini";

const PROVIDER_TESTS: Record<
  UserLLMProvider,
  { url: string; headers: (apiKey: string) => HeadersInit }
> = {
  groq: {
    url: "https://api.groq.com/openai/v1/models",
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  },
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
    headers: (apiKey) => ({ "x-goog-api-key": apiKey }),
  },
};

export function isUserLLMProvider(value: unknown): value is UserLLMProvider {
  return value === "groq" || value === "gemini";
}

export function validateUserLLMApiKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const apiKey = value.trim();
  return apiKey.length >= 8 && apiKey.length <= 4096 ? apiKey : null;
}

export interface LLMConnectionTestResult {
  success: boolean;
  error?: string;
}

/**
 * Validate a saved provider key with a read-only models request. Provider
 * response bodies and transport errors are intentionally never exposed.
 */
export async function testLLMProviderConnection(
  provider: UserLLMProvider,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<LLMConnectionTestResult> {
  const test = PROVIDER_TESTS[provider];

  try {
    const response = await fetcher(test.url, {
      method: "GET",
      headers: test.headers(apiKey),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });

    if (response.ok) return { success: true };
    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        error: "The provider rejected this key. Check it with your provider.",
      };
    }

    return {
      success: false,
      error: "The provider could not complete the connection check.",
    };
  } catch {
    return {
      success: false,
      error: "The provider could not be reached. Try again shortly.",
    };
  }
}
