import {
  DEFAULT_GEMINI_MODEL,
  generateLLMResponse,
  getGeminiModel,
  LLMModelUnavailableError,
  LLMUnavailableError,
} from "@/lib/llm/client";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

interface CapturedRequest {
  url: string;
  apiKey: string | null;
  body: {
    contents?: Array<{ role?: string; parts?: Array<{ text?: string }> }>;
    systemInstruction?: { parts?: Array<{ text?: string }> };
    generationConfig?: Record<string, unknown>;
  };
}

async function withMockedFetch<T>(
  handler: (request: CapturedRequest) => Promise<Response> | Response,
  run: (requests: CapturedRequest[]) => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const requests: CapturedRequest[] = [];

  globalThis.fetch = (async (input, init) => {
    const headers = new Headers(init?.headers);
    const request: CapturedRequest = {
      url: String(input),
      apiKey: headers.get("x-goog-api-key"),
      body: JSON.parse(String(init?.body || "{}")) as CapturedRequest["body"],
    };
    requests.push(request);
    return handler(request);
  }) as typeof fetch;

  try {
    return await run(requests);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function main(): Promise<void> {
  console.log("==================================================");
  console.log("SOCIQ — Gemini LLM Client Test Suite");
  console.log("==================================================");

  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;
  const originalConsoleError = console.error;
  // Hermetic provider env: this suite pins Gemini-only behavior. Any ambient
  // GROQ/MISTRAL keys (or order/disabled overrides) would legitimately
  // engage failover and change request counts, so they are shelved for the run.
  const shelvedEnv: Record<string, string | undefined> = {};
  for (const key of [
    "GROQ_API_KEY",
    "MISTRAL_API_KEY",
    "LLM_ALLOW_PAID_PRIMARY",
    "LLM_ALLOW_PAID_FALLBACK",
    "GROQ_MODEL",
    "MISTRAL_MODEL",
    "LLM_PROVIDER_ORDER",
    "LLM_DISABLED_PROVIDERS",
  ]) {
    shelvedEnv[key] = process.env[key];
    delete process.env[key];
  }
  // This suite pins paid-provider (Gemini) mechanics, so the fixture explicitly
  // authorizes paid spend for the walk it asserts on. The production DEFAULT
  // remains denied.
  process.env.LLM_ALLOW_PAID_PRIMARY = "true";
  process.env.LLM_ALLOW_PAID_FALLBACK = "true";

  try {
    process.env.GEMINI_API_KEY = "test-secret-key";
    delete process.env.GEMINI_MODEL;

    assert(
      getGeminiModel() === DEFAULT_GEMINI_MODEL,
      `uses ${DEFAULT_GEMINI_MODEL} as the canonical default`,
    );

    const generated = await withMockedFetch(
      () =>
        Response.json({
          candidates: [
            {
              content: {
                parts: [
                  { text: "internal reasoning that must not leak", thought: true },
                  { text: '{"decision":"accept"}' },
                ],
              },
            },
          ],
        }),
      async (requests) => {
        const output = await generateLLMResponse(
          "Classify this topic",
          "You are an editorial judge",
          true,
        );
        assert(requests.length === 1, "successful generation uses one API call");
        assert(output === '{"decision":"accept"}', "extracts all non-thought text parts");
        assert(
          requests[0].url.endsWith(`/models/${DEFAULT_GEMINI_MODEL}:generateContent`),
          `calls the canonical ${DEFAULT_GEMINI_MODEL} endpoint`,
        );
        assert(!requests[0].url.includes("test-secret-key"), "does not put the API key in the URL");
        assert(requests[0].apiKey === "test-secret-key", "sends the API key in a server header");
        assert(
          Boolean(
            requests[0].body.generationConfig?.thinkingConfig &&
              (requests[0].body.generationConfig.thinkingConfig as { thinkingLevel?: string })
                .thinkingLevel === "minimal",
          ),
          "uses minimal thinking for latency-sensitive editorial work",
        );
        assert(
          requests[0].body.generationConfig?.responseMimeType === "application/json",
          "enables JSON mode for structured workloads",
        );
        assert(
          !("temperature" in (requests[0].body.generationConfig || {})),
          "does not send deprecated Gemini 3 sampling overrides",
        );
        assert(
          requests[0].body.systemInstruction?.parts?.[0]?.text ===
            "You are an editorial judge",
          "preserves the system instruction",
        );
        return output;
      },
    );
    assert(generated === '{"decision":"accept"}', "returns the usable response text");

    process.env.GEMINI_MODEL = "gemini-3.6-flash";
    assert(
      getGeminiModel() === "gemini-3.6-flash",
      "supports a controlled server-side model override",
    );

    process.env.GEMINI_MODEL = "gemini-3.7-flash";
    await withMockedFetch(
      // Valid JSON: since the failover pass, jsonMode=true requires
      // parseable output (malformed JSON now fails over instead of leaking
      // downstream). The thinking-level assertion is unchanged.
      () => Response.json({ candidates: [{ content: { parts: [{ text: '{"status":"ok"}' }] } }] }),
      async (requests) => {
        await generateLLMResponse("Classify this topic", undefined, true);
        assert(
          (requests[0].body.generationConfig?.thinkingConfig as { thinkingLevel?: string })
            .thinkingLevel === "low",
          "uses a supported low thinking level for models without minimal thinking",
        );
      },
    );

    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    let modelLogCount = 0;
    console.error = () => {
      modelLogCount++;
    };
    let unavailable: unknown;
    await withMockedFetch(
      () =>
        Response.json(
          {
            error: {
              code: 404,
              message:
                "models/gemini-2.5-flash is no longer available to new users; secret test-secret-key",
            },
          },
          { status: 404 },
        ),
      async (requests) => {
        try {
          await generateLLMResponse("Write a post", undefined, true);
        } catch (error) {
          unavailable = error;
        }
        assert(requests.length === 1, "does not retry an unavailable model 404");
      },
    );
    console.error = originalConsoleError;

    assert(
      unavailable instanceof LLMModelUnavailableError,
      "classifies an unavailable model as a model configuration failure",
    );
    assert(
      unavailable instanceof LLMUnavailableError,
      "keeps model failures compatible with existing LLM fallback handling",
    );
    assert(
      unavailable instanceof Error &&
        !unavailable.message.includes("gemini-2.5-flash") &&
        !unavailable.message.includes("test-secret-key"),
      "does not expose the model value or API key in the safe error message",
    );
    assert(modelLogCount === 1, "writes one server-side diagnostic for the failed request");

    delete process.env.GEMINI_API_KEY;
    let missingKeyError: unknown;
    try {
      await generateLLMResponse("Write a post");
    } catch (error) {
      missingKeyError = error;
    }
    assert(
      missingKeyError instanceof LLMUnavailableError &&
        missingKeyError.message.includes("GEMINI_API_KEY"),
      "reports a missing server-side API key without making a request",
    );
  } finally {
    console.error = originalConsoleError;
    for (const [key, value] of Object.entries(shelvedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
    if (originalModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModel;
  }

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

void main();
