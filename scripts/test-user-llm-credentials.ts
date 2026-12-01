import assert from "node:assert/strict";
import {
  testLLMProviderConnection,
  validateUserLLMApiKey,
} from "@/lib/security/llmCredentialProviders";
import {
  decryptUserLLMApiKey,
  encryptUserLLMApiKey,
} from "@/lib/security/userLlmCredentials";

async function main(): Promise<void> {
  assert.equal(validateUserLLMApiKey("  valid-key-123  "), "valid-key-123");
  assert.equal(validateUserLLMApiKey(""), null);
  assert.equal(validateUserLLMApiKey("short"), null);
  assert.equal(validateUserLLMApiKey("x".repeat(4097)), null);
  console.log("✓ API key validation trims input and rejects empty/oversized values");

  const providerKey = "credential-test-not-for-output";
  const providerRequests: Array<{
    url: string;
    method: string | undefined;
    headers: Headers;
    body: BodyInit | null | undefined;
  }> = [];
  const successFetch = (async (input, init) => {
    providerRequests.push({
      url: String(input),
      method: init?.method,
      headers: new Headers(init?.headers),
      body: init?.body,
    });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  const groqResult = await testLLMProviderConnection(
    "groq",
    providerKey,
    successFetch,
  );
  assert.deepEqual(groqResult, { success: true });
  assert.equal(providerRequests[0].method, "GET");
  assert.equal(
    providerRequests[0].headers.get("authorization"),
    `Bearer ${providerKey}`,
  );
  assert.equal(providerRequests[0].body, undefined);
  assert.equal(providerRequests[0].url.includes(providerKey), false);

  const geminiResult = await testLLMProviderConnection(
    "gemini",
    providerKey,
    successFetch,
  );
  assert.deepEqual(geminiResult, { success: true });
  assert.equal(
    providerRequests[1].headers.get("x-goog-api-key"),
    providerKey,
  );
  assert.equal(providerRequests[1].body, undefined);
  assert.equal(providerRequests[1].url.includes(providerKey), false);
  assert.match(providerRequests[1].url, /\/models\?pageSize=1$/);
  console.log("✓ Groq and Gemini connection checks use GET models requests with header keys");

  const rejectedResult = await testLLMProviderConnection(
    "gemini",
    providerKey,
    (async () =>
      new Response(
        JSON.stringify({ error: `rejected ${providerKey}` }),
        { status: 403 },
      )) as typeof fetch,
  );
  assert.equal(rejectedResult.success, false);
  assert.equal(rejectedResult.error?.includes(providerKey), false);
  assert.equal(rejectedResult.error?.includes("rejected"), true);

  const failedResult = await testLLMProviderConnection(
    "groq",
    providerKey,
    (async () => {
      throw new Error(`transport failure ${providerKey}`);
    }) as typeof fetch,
  );
  assert.equal(failedResult.success, false);
  assert.equal(failedResult.error?.includes(providerKey), false);
  console.log("✓ Provider errors are sanitized and never include key or response body");

  const env = {
    nodeEnv: process.env.NODE_ENV,
    sociqKey: process.env.SOCIQ_ENCRYPTION_KEY,
    secretKey: process.env.SECRET_KEY,
  };
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    Reflect.deleteProperty(process.env, "SOCIQ_ENCRYPTION_KEY");
    Reflect.deleteProperty(process.env, "SECRET_KEY");
    assert.throws(
      () => encryptUserLLMApiKey(providerKey),
      /encryption is not configured/,
    );

    process.env.SOCIQ_ENCRYPTION_KEY = "a".repeat(64);
    const ciphertext = encryptUserLLMApiKey(providerKey);
    assert.notEqual(ciphertext, providerKey);
    assert.equal(decryptUserLLMApiKey(ciphertext), providerKey);
    console.log("✓ Production encryption fails closed without configuration and round-trips AES-GCM");
  } finally {
    if (env.nodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", env.nodeEnv);
    if (env.sociqKey === undefined) Reflect.deleteProperty(process.env, "SOCIQ_ENCRYPTION_KEY");
    else Reflect.set(process.env, "SOCIQ_ENCRYPTION_KEY", env.sociqKey);
    if (env.secretKey === undefined) Reflect.deleteProperty(process.env, "SECRET_KEY");
    else Reflect.set(process.env, "SECRET_KEY", env.secretKey);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
