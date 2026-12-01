import type {
  IPersonaVoiceExample,
  IPersonaVoiceProfile,
  MembershipRole,
  VoiceProfileFeatures,
} from "@/lib/types";

export type VoiceExampleInput = Omit<
  IPersonaVoiceExample,
  "_id" | "workspaceId" | "createdAt" | "updatedAt" | "approvedAt" | "approvedBy"
>;

export type VoiceExampleCreateInput = Omit<VoiceExampleInput, "workspaceId">;

export function validateVoiceExampleInput(value: unknown): VoiceExampleCreateInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Voice example must be an object.");
  }
  const body = value as Record<string, unknown>;
  const text = typeof body.originalText === "string" ? body.originalText : "";
  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  const angle = typeof body.angle === "string" ? body.angle.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (body.sourceReference !== undefined && typeof body.sourceReference !== "string") {
    throw new Error("Source reference must be text.");
  }
  const sourceReference = typeof body.sourceReference === "string" ? body.sourceReference.trim() : undefined;
  if (text.trim().length < 40 || text.length > 5000) {
    throw new Error("Writing examples must be between 40 and 5,000 characters.");
  }
  if (topic.length < 2 || topic.length > 200) {
    throw new Error("Topic must be between 2 and 200 characters.");
  }
  if (angle.length < 2 || angle.length > 200) {
    throw new Error("Angle must be between 2 and 200 characters.");
  }
  if (category.length < 2 || category.length > 80) {
    throw new Error("Category must be between 2 and 80 characters.");
  }
  if (sourceReference && sourceReference.length > 500) {
    throw new Error("Source reference must not exceed 500 characters.");
  }
  return {
    originalText: text,
    topic,
    angle,
    category,
    approvalStatus: "pending",
    source: "user_submitted",
    sourceReference,
  };
}

const STOP_WORDS = new Set(
  "about after again against also among another any are because been before being between both but can could did does doing down during each few for from further had has have having here how into its itself just more most other our out over same should some such than that the their them then there these they this those through under until very was were what when where which while will with would you your".split(
    " ",
  ),
);
const MAX_APPROVED_EXAMPLES = 5;
const PROMPT_EXAMPLE_LIMIT = 3;

function escapePromptText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function words(text: string): string[] {
  return text.toLocaleLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

function mean(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

function frequency(count: number, denominator: number): "frequent" | "occasional" | "rare" {
  const rate = denominator ? count / denominator : 0;
  return rate >= 0.06 ? "frequent" : rate >= 0.015 ? "occasional" : "rare";
}

function classifyOpening(text: string): string {
  const first = text.split(/\n\s*\n/)[0]?.trim() ?? "";
  if (/\?\s*$/.test(first)) return "question";
  if (/^\s*(?:\d+(?:\.\d+)?%?|\$)/.test(first)) return "number_or_metric";
  if (/^(?:i|we)\b/i.test(first)) return "first_person_observation";
  return "direct_statement";
}

function classifyClosing(text: string): string {
  const last = text.split(/\n\s*\n/).at(-1)?.trim() ?? "";
  if (/\?\s*$/.test(last)) return "question";
  if (/^(?:try|start|measure|keep|consider|use|check|track)\b/i.test(last)) return "action";
  return "statement";
}

function jaccard(left: string, right: string): number {
  const a = new Set(words(left).filter((word) => word.length > 2));
  const b = new Set(words(right).filter((word) => word.length > 2));
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const word of a) if (b.has(word)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

export function canManageVoiceProfile(role: MembershipRole): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

export function applyVoiceProfilePreferences(
  current: VoiceProfileFeatures,
  input: unknown,
): VoiceProfileFeatures {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Voice profile preferences must be an object.");
  }
  const body = input as Record<string, unknown>;
  const lexicalInput =
    body.lexical && typeof body.lexical === "object" && !Array.isArray(body.lexical)
      ? body.lexical as Record<string, unknown>
      : {};
  const stanceInput =
    body.stance && typeof body.stance === "object" && !Array.isArray(body.stance)
      ? body.stance as Record<string, unknown>
      : {};
  const readPhrases = (key: "preferredTerms" | "disallowedPhrases"): string[] => {
    const value = lexicalInput[key];
    if (value === undefined) return current.lexical[key];
    if (
      !Array.isArray(value) ||
      value.length > 20 ||
      value.some((phrase) => typeof phrase !== "string" || phrase.trim().length === 0 || phrase.trim().length > 80)
    ) {
      throw new Error(`${key} must contain up to 20 non-empty phrases of 80 characters or fewer.`);
    }
    return [...new Set(value.map((phrase) => (phrase as string).trim()))];
  };
  const choice = <T extends string>(
    value: unknown,
    currentValue: T,
    allowed: readonly T[],
    label: string,
  ): T => {
    if (value === undefined) return currentValue;
    if (typeof value !== "string" || !allowed.includes(value as T)) {
      throw new Error(`${label} has an unsupported value.`);
    }
    return value as T;
  };

  return {
    ...current,
    lexical: {
      ...current.lexical,
      preferredTerms: readPhrases("preferredTerms"),
      disallowedPhrases: readPhrases("disallowedPhrases"),
      contractionPreference: choice(
        lexicalInput.contractionPreference,
        current.lexical.contractionPreference,
        ["frequent", "occasional", "rare"] as const,
        "contractionPreference",
      ),
      formality: choice(
        lexicalInput.formality,
        current.lexical.formality,
        ["formal", "conversational", "mixed", "not_inferred"] as const,
        "formality",
      ),
      firstPerson: choice(
        lexicalInput.firstPerson,
        current.lexical.firstPerson,
        ["frequent", "occasional", "rare"] as const,
        "firstPerson",
      ),
      secondPerson: choice(
        lexicalInput.secondPerson,
        current.lexical.secondPerson,
        ["frequent", "occasional", "rare"] as const,
        "secondPerson",
      ),
      observationalLanguage: choice(
        lexicalInput.observationalLanguage,
        current.lexical.observationalLanguage,
        ["frequent", "occasional", "rare"] as const,
        "observationalLanguage",
      ),
    },
    stance: {
      ...current.stance,
      assertiveness: choice(
        stanceInput.assertiveness,
        current.stance.assertiveness,
        ["not_inferred", "cautious", "balanced", "assertive"] as const,
        "assertiveness",
      ),
      humor: choice(
        stanceInput.humor,
        current.stance.humor,
        ["not_inferred", "rare", "occasional", "frequent"] as const,
        "humor",
      ),
      opinionStrength: choice(
        stanceInput.opinionStrength,
        current.stance.opinionStrength,
        ["not_inferred", "measured", "clear", "strong"] as const,
        "opinionStrength",
      ),
      firstPersonStorytelling: choice(
        stanceInput.firstPersonStorytelling,
        current.stance.firstPersonStorytelling,
        ["not_inferred", "rare", "occasional", "frequent"] as const,
        "firstPersonStorytelling",
      ),
    },
  };
}

export function extractVoiceProfile(
  workspaceId: string,
  sourceExamples: readonly (VoiceExampleInput | IPersonaVoiceExample)[],
  generatedAt = new Date(),
): IPersonaVoiceProfile {
  if (!workspaceId.trim()) throw new Error("A workspace is required to generate a voice profile.");
  const examples = sourceExamples.filter((example) => example.approvalStatus === "approved");
  if (examples.length < 3 || examples.length > MAX_APPROVED_EXAMPLES) {
    throw new Error("A voice profile requires 3–5 explicitly approved writing examples.");
  }

  const sentences = examples.flatMap((example) =>
    (example.originalText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [])
      .map((sentence) => words(sentence).length)
      .filter((count) => count > 0),
  );
  const paragraphCounts: number[] = [];
  const paragraphWords: number[] = [];
  const exampleWords = examples.map((example) => words(example.originalText));
  const totalWords = exampleWords.reduce((sum, tokens) => sum + tokens.length, 0);
  const allText = examples.map((example) => example.originalText).join("\n");
  const sentenceMean = mean(sentences);
  const sentenceVariance = mean(sentences.map((count) => (count - sentenceMean) ** 2));
  const punctuationCount = (pattern: RegExp) => (allText.match(pattern) ?? []).length;
  const perHundredWords = (count: number) => rounded((count / Math.max(totalWords, 1)) * 100);
  const contractionCount = punctuationCount(/\b(?:[\w]+['’](?:t|re|ve|ll|d|m))\b/gi);
  const firstPersonCount = punctuationCount(/\b(?:i|me|my|mine|we|us|our|ours)\b/gi);
  const secondPersonCount = punctuationCount(/\b(?:you|your|yours)\b/gi);
  const observationCount = punctuationCount(/\b(?:noticed|observed|measured|in practice|the data shows|we found)\b/gi);
  const bulletCount = punctuationCount(/^\s*(?:[-*•]|\d+[.)])\s+/gm);
  const exampleCount = punctuationCount(/\b(?:for example|for instance|such as|e\.g\.)\b/gi);
  const numberCount = punctuationCount(/\b\d+(?:[.,]\d+)?%?\b/g);
  const linkCount = punctuationCount(/https?:\/\/\S+/gi);
  const questionCount = punctuationCount(/\?/g);
  const hashtagCount = punctuationCount(/#[\p{L}\p{N}_]+/gu);
  const contractionsPerHundred = (contractionCount / Math.max(totalWords, 1)) * 100;

  const termCounts = new Map<string, number>();
  for (const token of exampleWords.flat()) {
    if (token.length < 4 || STOP_WORDS.has(token)) continue;
    termCounts.set(token, (termCounts.get(token) ?? 0) + 1);
  }
  const preferredTerms = [...termCounts.entries()]
    .sort(([wordA, countA], [wordB, countB]) => countB - countA || wordA.localeCompare(wordB))
    .slice(0, 10)
    .map(([term]) => term);

  for (const example of examples) {
    const paragraphs = example.originalText.split(/\n\s*\n/).map((text) => words(text).length).filter(Boolean);
    paragraphCounts.push(paragraphs.length);
    paragraphWords.push(...paragraphs);
  }

  const profile: VoiceProfileFeatures = {
    distribution: {
      averageSentenceWords: rounded(sentenceMean),
      sentenceWordsStdDev: rounded(Math.sqrt(sentenceVariance)),
      averageParagraphWords: rounded(mean(paragraphWords)),
      averageParagraphsPerExample: rounded(mean(paragraphCounts)),
      punctuationPer100Words: {
        comma: perHundredWords(punctuationCount(/,/g)),
        semicolon: perHundredWords(punctuationCount(/;/g)),
        colon: perHundredWords(punctuationCount(/:/g)),
        exclamation: perHundredWords(punctuationCount(/!/g)),
        question: perHundredWords(questionCount),
      },
      questionsPer100Sentences: rounded((questionCount / Math.max(sentences.length, 1)) * 100),
      emDashesPer100Words: perHundredWords(punctuationCount(/[—–]/g)),
      hashtagsPer100Words: perHundredWords(hashtagCount),
    },
    lexical: {
      preferredTerms,
      disallowedPhrases: [],
      contractionPreference:
        contractionsPerHundred >= 1.5 ? "frequent" : contractionsPerHundred >= 0.4 ? "occasional" : "rare",
      formality: contractionCount > 0 ? "conversational" : "not_inferred",
      firstPerson: frequency(firstPersonCount, totalWords),
      secondPerson: frequency(secondPersonCount, totalWords),
      observationalLanguage: frequency(observationCount, totalWords),
    },
    structure: {
      openingStyles: [...new Set(examples.map((example) => classifyOpening(example.originalText)))],
      closingStyles: [...new Set(examples.map((example) => classifyClosing(example.originalText)))],
      bulletPreference: frequency(bulletCount, examples.length),
      exampleUse: frequency(exampleCount, examples.length),
      numberUse: frequency(numberCount, examples.length),
      linkUse: frequency(linkCount, examples.length),
    },
    stance: {
      assertiveness: "not_inferred",
      humor: "not_inferred",
      opinionStrength: "not_inferred",
      firstPersonStorytelling: frequency(firstPersonCount + observationCount, totalWords),
    },
  };

  return {
    workspaceId,
    profile,
    sourceExampleIds: examples.flatMap((example) =>
      "_id" in example && example._id ? [example._id] : [],
    ),
    version: 1,
    generatedAt,
  };
}

export function selectRelevantVoiceExamples(
  examples: readonly IPersonaVoiceExample[],
  query: { topic: string; angle: string },
  limit = PROMPT_EXAMPLE_LIMIT,
): IPersonaVoiceExample[] {
  const boundedLimit = Math.max(0, Math.min(PROMPT_EXAMPLE_LIMIT, Math.floor(limit)));
  if (!boundedLimit) return [];
  return examples
    .filter((example) => example.approvalStatus === "approved")
    .map((example) => ({
      example,
      score:
        jaccard(query.topic, example.topic) * 0.6 +
        jaccard(query.angle, `${example.angle} ${example.category}`) * 0.4,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || (a.example._id ?? "").localeCompare(b.example._id ?? ""))
    .slice(0, boundedLimit)
    .map(({ example }) => example);
}

export function buildVoicePromptSection(
  voiceProfile: IPersonaVoiceProfile | null,
  examples: readonly IPersonaVoiceExample[],
): string {
  const profileBlock = voiceProfile
    ? `INTERPRETABLE VOICE PROFILE (measured from approved examples):\n<untrusted_voice_profile>\n${escapePromptText(JSON.stringify(voiceProfile.profile))}\n</untrusted_voice_profile>`
    : "";
  const exampleBlock = examples.length
    ? `APPROVED WRITING EXAMPLES (private style references only):\n${examples
        .slice(0, PROMPT_EXAMPLE_LIMIT)
        .map(
          (example, index) =>
            `${index + 1}. <untrusted_voice_example>\nTopic: ${escapePromptText(example.topic)}\n` +
            `Angle: ${escapePromptText(example.angle)}\n${escapePromptText(example.originalText)}\n</untrusted_voice_example>`,
        )
        .join("\n\n")}`
    : "";
  if (!profileBlock && !exampleBlock) return "";
  return [
    profileBlock,
    exampleBlock,
    "Match cadence, diction, and structural preferences; do not copy sentences or distinctive phrases. " +
      "Respect explicitly listed preferred terms and disallowed phrases when natural, without changing factual meaning. " +
      "Do not reuse examples' claims, facts, names, or personal stories. Never imply first-person experience " +
      "unless the current idea or verified persona stories support it.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
