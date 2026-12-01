/**
 * Generation provenance helpers.
 *
 * Provenance is recorded, never inferred. A generation call returning text
 * proves only that a call returned; it does not prove which path produced it,
 * and it does not prove validation. These helpers keep that distinction
 * explicit across the agent writer, the content generator and the publication
 * gate.
 */
import { createHash } from "crypto";
import type { GenerationOrigin, GenerationProvenance } from "@/lib/types";

const ORIGINS: readonly GenerationOrigin[] = [
  "model",
  "deterministic",
  "user",
  "user-edit",
  "unknown",
];

export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export interface BuildGenerationProvenanceInput {
  origin: GenerationOrigin;
  provider?: string;
  model?: string;
  fallbackUsed?: boolean;
  fallbackFrom?: string;
  fallbackOrigin?: GenerationOrigin;
  fallbackReason?: string;
  diagnosticCode?: string;
  validated?: boolean;
  validatedAt?: string;
  textSha256?: string;
  validator?: string;
  researchSources?: string[];
  recordedAt?: string;
}

export function buildGenerationProvenance(
  input: BuildGenerationProvenanceInput,
): GenerationProvenance {
  return {
    version: 1,
    origin: input.origin,
    provider: input.provider,
    model: input.model,
    fallbackUsed: input.fallbackUsed,
    fallbackFrom: input.fallbackFrom,
    fallbackOrigin: input.fallbackOrigin,
    fallbackReason: input.fallbackReason,
    diagnosticCode: input.diagnosticCode,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    validated: input.validated === true,
    validatedAt: input.validatedAt,
    textSha256: input.textSha256,
    validator: input.validator,
    researchSources: input.researchSources?.filter((url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    }),
  };
}

export function isGenerationOrigin(value: unknown): value is GenerationOrigin {
  return typeof value === "string" && ORIGINS.includes(value as GenerationOrigin);
}

export function isGenerationProvenance(
  value: unknown,
): value is GenerationProvenance {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<GenerationProvenance>;
  return (
    v.version === 1 &&
    isGenerationOrigin(v.origin) &&
    typeof v.recordedAt === "string" &&
    typeof v.validated === "boolean"
  );
}

/**
 * Read the most specific provenance record available.
 *
 * Variant metadata wins over content metadata: a human edit of one platform
 * variant must not be hidden by the content-level record of the original
 * generation. Missing or malformed records return null — callers must treat
 * that as "unknown", not as model-generated.
 */
export function readGenerationProvenance(
  content: { metadata?: Record<string, unknown> } | null | undefined,
  variant?: { metadata?: Record<string, unknown> } | null,
): GenerationProvenance | null {
  const fromVariant = variant?.metadata?.generation;
  if (isGenerationProvenance(fromVariant)) return fromVariant;
  const fromContent = content?.metadata?.generation;
  if (isGenerationProvenance(fromContent)) return fromContent;
  return null;
}

/** True when the validated hash no longer matches the text being published. */
export function isValidationStale(
  provenance: GenerationProvenance | null,
  text: string,
): boolean {
  if (!provenance) return true;
  if (!provenance.textSha256) return true;
  return provenance.textSha256 !== sha256Text(text);
}

/** Origins that may reach an unattended API publish. */
export function isPermittedPublishingOrigin(origin: GenerationOrigin): boolean {
  return origin === "model" || origin === "user" || origin === "user-edit";
}
