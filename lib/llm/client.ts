export class LLMUnavailableError extends Error {
  constructor(message = "Gemini LLM is not available") {
    super(message);
    this.name = "LLMUnavailableError";
  }
}

const DEFAULT_MODEL = "gemini-2.5-flash";

export function isLLMAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export async function generateLLMResponse(
  prompt: string,
  systemInstruction?: string,
  jsonMode = false,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new LLMUnavailableError("GEMINI_API_KEY is not set");
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 2048,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini HTTP ${res.status}: ${errText}`);
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        error?: { message?: string };
      };
      if (data.error) throw new Error(data.error.message ?? "Gemini error");
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (!text) throw new Error("Empty response from Gemini");
      return text;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        const backoff = 2 ** (attempt - 1) * 800;
        await new Promise((r) => setTimeout(r, backoff));
      }
    }
  }
  throw new LLMUnavailableError(
    `Gemini call failed after 3 attempts: ${(lastErr as Error)?.message}`,
  );
}
