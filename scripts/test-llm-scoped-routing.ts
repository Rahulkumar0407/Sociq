import assert from "node:assert/strict";
import {
  generatePost,
} from "@/lib/agent/writer";
import {
  clearCredentialRateLimitCooldowns,
  generateWithPlatformCredentials,
  generateWithUserCredentials,
} from "@/lib/llm/scopedGeneration";
import { AIProviderRequiredError, LLMInvalidRequestError } from "@/lib/llm/errors";
import { getLLMProviderOrder, getLLMProviderStatus } from "@/lib/llm/providers";
import type { ITopic } from "@/lib/types";

type CapturedRequest = {
  url: string;
  authorization: string | null;
  geminiKey: string | null;
};

function assertNoRequests(requests: readonly CapturedRequest[]): void {
  assert.equal(requests.length, 0);
}

function clearRequests(requests: CapturedRequest[]): void {
  requests.splice(0);
}

function usesUserGroqAuthorization(
  requests: readonly CapturedRequest[],
  index: number,
): boolean {
  const authorization = requests[index]?.authorization;
  return typeof authorization === "string" && authorization.endsWith("user-groq-secret");
}

const ENV_KEYS = [
  "GROQ_API_KEY",
  "GEMINI_API_KEY",
  "MISTRAL_API_KEY",
  "LLM_PROVIDER_ORDER",
  "LLM_DISABLED_PROVIDERS",
  "LLM_PROVIDER_TIMEOUT_MS",
  "GROQ_MODEL",
  "GEMINI_MODEL",
];

async function main(): Promise<void> {
  const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const requests: CapturedRequest[] = [];
  let groqStatus = 200;
  let groqErrorMessage = "provider failure";

  for (const key of ENV_KEYS) Reflect.deleteProperty(process.env, key);
  process.env.GROQ_API_KEY = "platform-groq-secret";
  process.env.GEMINI_API_KEY = "platform-gemini-secret";
  process.env.LLM_PROVIDER_TIMEOUT_MS = "1000";

  globalThis.fetch = (async (input, init) => {
    const headers = new Headers(init?.headers);
    const url = String(input);
    requests.push({
      url,
      authorization: headers.get("authorization"),
      geminiKey: headers.get("x-goog-api-key"),
    });

    if (url.includes("api.groq.com")) {
      if (groqStatus !== 200) {
        return Response.json({
          error: {
            message: groqErrorMessage,
            type: "invalid_request_error",
            code: "invalid_request_error",
          },
        }, { status: groqStatus });
      }
      return Response.json({
        choices: [{
          message: {
            content: '{"content":"A concise evidence-led test post.","ranked":["candidate-a"]}',
          },
          finish_reason: "stop",
        }],
      });
    }

    if (url.includes("generativelanguage.googleapis.com")) {
      return Response.json({
        candidates: [{
          content: {
            parts: [{
              text: '{"content":"A concise evidence-led test post.","ranked":["candidate-a"]}',
            }],
          },
        }],
      });
    }

    throw new Error("Unexpected inference endpoint.");
  }) as typeof fetch;

  try {
    // 1. Platform credentials are completely disabled even when env vars are set
    await assert.rejects(
      () =>
        generateWithPlatformCredentials({
          systemPrompt: "Rank only supplied evidence.",
          userPrompt: "Rank these candidates.",
          jsonMode: true,
        }),
      (err: unknown) =>
        err instanceof AIProviderRequiredError &&
        err.errorCode === "AI_PROVIDER_REQUIRED",
    );
    assertNoRequests(requests);

    // 2. User credentials use Groq first, then fail over to user Gemini on 429
    const userGroq = await generateWithUserCredentials(
      {
        systemPrompt: "Rank only supplied evidence.",
        userPrompt: "Rank these candidates.",
        jsonMode: true,
      },
      { groqApiKey: "user-groq-secret", geminiApiKey: "user-gemini-secret" },
    );
    assert.equal(userGroq.provider, "groq");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].authorization, "Bearer user-groq-secret");

    clearRequests(requests);
    groqStatus = 429;
    const fallback = await generateWithUserCredentials(
      {
        systemPrompt: "Rank only supplied evidence.",
        userPrompt: "Rank these candidates.",
        jsonMode: true,
      },
      { groqApiKey: "user-groq-secret", geminiApiKey: "user-gemini-secret" },
    );
    assert.equal(fallback.provider, "gemini");
    assert.deepEqual(
      requests.map((request) =>
        request.url.includes("api.groq.com") ? "groq" : "gemini",
      ),
      ["groq", "gemini"],
    );
    assert.equal(requests[1].geminiKey, "user-gemini-secret");

    clearRequests(requests);
    clearCredentialRateLimitCooldowns();
    groqStatus = 404;
    groqErrorMessage = "The requested model was not found.";
    const unavailableModelFallback = await generateWithUserCredentials(
      {
        systemPrompt: "Rank only supplied evidence.",
        userPrompt: "Rank these candidates.",
        jsonMode: true,
      },
      { groqApiKey: "user-groq-secret", geminiApiKey: "user-gemini-secret" },
    );
    assert.equal(unavailableModelFallback.provider, "gemini");
    assert.equal(unavailableModelFallback.fallbackUsed, true);
    assert.equal(unavailableModelFallback.fallbackFrom, "groq");
    assert.equal(unavailableModelFallback.fallbackReason, "MODEL_UNAVAILABLE");
    assert.deepEqual(
      requests.map((request) =>
        request.url.includes("api.groq.com") ? "groq" : "gemini",
      ),
      ["groq", "gemini"],
    );

    clearRequests(requests);
    groqStatus = 400;
    groqErrorMessage =
      "Failed to validate JSON. Please adjust your prompt. See 'failed_generation' for more details.";
    const invalidJsonFallback = await generateWithUserCredentials(
      {
        systemPrompt: "Return JSON only.",
        userPrompt: "Return one JSON object.",
        jsonMode: true,
      },
      { groqApiKey: "user-groq-secret", geminiApiKey: "user-gemini-secret" },
    );
    assert.equal(invalidJsonFallback.provider, "gemini");
    assert.equal(invalidJsonFallback.fallbackUsed, true);
    assert.equal(invalidJsonFallback.fallbackFrom, "groq");
    assert.equal(invalidJsonFallback.fallbackReason, "INVALID_OUTPUT");
    assert.deepEqual(requests.map((request) =>
      request.url.includes("api.groq.com") ? "groq" : "gemini",
    ), ["groq", "gemini"]);

    clearRequests(requests);
    groqErrorMessage = "Invalid argument: unsupported request field.";
    await assert.rejects(
      generateWithUserCredentials(
        {
          systemPrompt: "Return JSON only.",
          userPrompt: "Return one JSON object.",
          jsonMode: true,
        },
        { groqApiKey: "user-groq-secret", geminiApiKey: "user-gemini-secret" },
      ),
      LLMInvalidRequestError,
    );
    assert.equal(requests.length, 1, "generic malformed requests must not fail over");

    clearRequests(requests);
    groqStatus = 200;
    groqErrorMessage = "provider failure";
    const writing = await generateWithUserCredentials(
      {
        systemPrompt: "Use the authenticated user's voice.",
        userPrompt: "Write a post.",
        jsonMode: true,
      },
      {
        groqApiKey: "user-groq-secret",
        geminiApiKey: "user-gemini-secret",
      },
    );
    assert.equal(writing.provider, "groq");
    assert.equal(requests[0].authorization, "Bearer user-groq-secret");
    assert.equal(requests.some((request) =>
      request.authorization === "Bearer platform-groq-secret" ||
      request.geminiKey === "platform-gemini-secret"), false);

    clearRequests(requests);
    groqStatus = 503;
    const userFallback = await generateWithUserCredentials(
      {
        systemPrompt: "Use the authenticated user's voice.",
        userPrompt: "Write a post.",
      },
      {
        groqApiKey: "user-groq-secret",
        geminiApiKey: "user-gemini-secret",
      },
    );
    assert.equal(userFallback.provider, "gemini");
    assert.equal(requests[requests.length - 1].geminiKey, "user-gemini-secret");
    assert.equal(requests.some((request) =>
      request.authorization === "Bearer platform-groq-secret" ||
      request.geminiKey === "platform-gemini-secret"), false);

    clearRequests(requests);
    await assert.rejects(
      generateWithUserCredentials(
        { systemPrompt: "", userPrompt: "No credentials." },
        {},
      ),
      (err: unknown) =>
        err instanceof AIProviderRequiredError &&
        err.errorCode === "AI_PROVIDER_REQUIRED",
    );
    assertNoRequests(requests);

    const topic: ITopic = {
      workspaceId: "test-workspace",
      title: "Test topic",
      url: "https://example.com/test-topic",
      urlHash: "topic-hash",
      titleHash: "title-hash",
      source: "HackerNews",
      discoveredAt: new Date(),
      status: "DISCOVERED",
    };
    await assert.rejects(
      generatePost(
        topic,
        { fullText: "Verified evidence.", keyTakeaways: [], codeSnippets: [], origin: "model" },
        null,
        {},
      ),
      (err: unknown) =>
        err instanceof AIProviderRequiredError &&
        err.errorCode === "AI_PROVIDER_REQUIRED",
    );
    assertNoRequests(requests);

    groqStatus = 200;
    const post = await generatePost(
      topic,
      { fullText: "Verified evidence.", keyTakeaways: [], codeSnippets: [], origin: "model" },
      null,
      { groqApiKey: "user-groq-secret" },
    );
    assert.equal(post.generation?.origin, "model");
    assert.equal(post.generation?.provider, "groq");
    assert.equal(requests.length, 1);
    assert.ok(usesUserGroqAuthorization(requests, 0));
    assert.equal(requests.some((request) =>
      request.geminiKey === "platform-gemini-secret"), false);

    process.env.LLM_PROVIDER_ORDER = "opencode";
    assert.equal(getLLMProviderOrder().map(String).includes("opencode"), false);
    assert.equal(getLLMProviderStatus().some((provider) =>
      String(provider.name).toLowerCase().includes("opencode")), false);
    console.log("✓ Discovery uses platform Groq then platform Gemini only");
    console.log("✓ Writing uses only explicit user Groq/Gemini keys with Groq-first fallback");
    console.log("✓ Missing user keys fail without consulting platform keys");
    console.log("✓ OpenCode is not selectable in the runtime provider registry");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of saved) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else Reflect.set(process.env, key, value);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
