import { z } from "zod";

/**
 * Structural schemas for SOCIQ boundaries. These validate SHAPE only;
 * semantic/factual checks remain in lib/content/validator.ts,
 * lib/content/qualityGate.ts and lib/content/finalValidator.ts.
 *
 * These schemas intentionally mirror the real generator contract in
 * lib/content/prompts.ts (OUTPUT FORMAT) and the LinkedIn REST payload built
 * by lib/publishing/linkedin.ts. Keep them in sync with those producers — a
 * mismatch here rejects every real model/provider response at the boundary.
 */

/** Canonical long-form piece shared by every platform variant. */
export const CanonicalContentSchema = z
  .object({
    title: z.string().optional(),
    text: z.string().min(1),
    summary: z.string().optional(),
  })
  .passthrough();

/** One platform-adapted variant of the canonical piece. */
export const ContentVariantSchema = z
  .object({
    platform: z.string().min(1),
    format: z.string().optional(),
    title: z.string().nullable().optional(),
    text: z.string().min(1),
    metadata: z.record(z.string(), z.unknown()).optional(),
    characterCount: z.number().int().nonnegative().optional(),
  })
  .passthrough();

/**
 * Raw AI generation output.
 *
 * `canonical` is an object (not a string) and variants carry their post body
 * in `text` (not `content`). Anything else is malformed model output.
 */
export const GeneratedOutputSchema = z
  .object({
    canonical: CanonicalContentSchema,
    variants: z.array(ContentVariantSchema).min(1),
  })
  .passthrough();

/**
 * Provider-native strict JSON Schema for Groq (`json_schema` strict: true)
 * and compatible OpenAI/Gemini structured output endpoints.
 */
export const CONTENT_GENERATION_JSON_SCHEMA = {
  name: "sociq_content_generation",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["canonical", "variants"],
    properties: {
      canonical: {
        type: "object",
        additionalProperties: false,
        required: ["title", "text", "summary"],
        properties: {
          title: { type: "string" },
          text: { type: "string" },
          summary: { type: "string" },
        },
      },
      variants: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["platform", "format", "title", "text"],
          properties: {
            platform: { type: "string" },
            format: { type: "string" },
            title: { type: ["string", "null"] },
            text: { type: "string" },
          },
        },
      },
    },
  },
} as const;

/** Request body accepted by app/api/publications/route.ts. */
export const PublicationPayloadSchema = z
  .object({
    contentVariantId: z.string().optional(),
    contentId: z.string().optional(),
    platform: z.string().optional(),
    scheduledAt: z.string().optional(),
    timezone: z.string().optional(),
    publishNow: z.boolean().optional(),
    socialAccountId: z.string().optional(),
    reminderOffsetMinutes: z.number().int().nonnegative().optional(),
    deliveryMode: z.enum(["assisted", "api"]).optional(),
    text: z.string().optional(),
    customText: z.string().optional(),
    title: z.string().optional(),
    idea: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

/**
 * LinkedIn POST /rest/posts payload (member/organization text post).
 *
 * `author` is the canonical URN resolved server-side by
 * lib/social/linkedin/identity.ts; commentary is bounded by LinkedIn's 3,000
 * character limit. Validated immediately before the network call.
 */
export const LinkedInPostPayloadSchema = z
  .object({
    author: z
      .string()
      .regex(/^urn:li:(person|organization):[A-Za-z0-9_-]+$/),
    commentary: z.string().min(1).max(3000),
    visibility: z.literal("PUBLIC"),
    distribution: z
      .object({
        feedDistribution: z.string(),
        targetEntities: z.array(z.unknown()),
        thirdPartyDistributionChannels: z.array(z.unknown()),
      })
      .passthrough(),
    lifecycleState: z.literal("PUBLISHED"),
    isReshareDisabledByAuthor: z.boolean(),
  })
  .passthrough();

export type GeneratedOutput = z.infer<typeof GeneratedOutputSchema>;
export type ContentVariant = z.infer<typeof ContentVariantSchema>;
export type CanonicalContent = z.infer<typeof CanonicalContentSchema>;
export type PublicationPayload = z.infer<typeof PublicationPayloadSchema>;
export type LinkedInPostPayload = z.infer<typeof LinkedInPostPayloadSchema>;

/** Safe parse helper returning a plain result without leaking zod details. */
export function safeParseGeneratedOutput(input: unknown) {
  return GeneratedOutputSchema.safeParse(input);
}

export function safeParsePublicationPayload(input: unknown) {
  return PublicationPayloadSchema.safeParse(input);
}

export function safeParseLinkedInPostPayload(input: unknown) {
  return LinkedInPostPayloadSchema.safeParse(input);
}
