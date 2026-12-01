import assert from "node:assert/strict";
import { attemptGroq } from "@/lib/llm/groqProvider";

async function main(): Promise<void> {
  const seen: Array<Record<string, unknown>> = [];
  const result = await attemptGroq({
    systemPrompt: "You are a concise assistant.",
    userPrompt: "Return a JSON object with one key ok set to true.",
    jsonMode: true,
    maxTokens: 128,
    model: "openai/gpt-oss-120b",
    apiKey: "test-key",
    timeoutMs: 15_000,
    fetchFn: (async (_input, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      seen.push(body);
      assert.equal(body.model, "openai/gpt-oss-120b");
      assert.equal(body.response_format?.type, "json_object");
      assert.equal(body.max_completion_tokens, 128);
      assert.equal(body.max_tokens, undefined);
      return Response.json({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
      });
    }) as typeof fetch,
  });

  assert.equal(result, '{"ok":true}');
  assert.equal(seen.length, 1);
  console.log("✓ Groq gpt-oss keeps structured output and rewrites max_tokens to max_completion_tokens");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
