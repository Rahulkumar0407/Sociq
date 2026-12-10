/**
 * LinkedIn-only platform policy — offline regression suite (W3).
 *
 * Mock-only, no network/LLM/DB/email/migration calls. Written against the
 * frozen `lib/platformAvailability.ts` contract; production wiring is
 * changing in parallel, so a RED first run is expected and useful.
 *
 * Coverage:
 *   1. Policy unit tests (constants, copy, errors, normalization).
 *   2. Generation validation (offline, no LLM) + LinkedIn depth bounds.
 *   3. Source-level wiring checks at all eight boundaries.
 *   4. Dispatcher queue safety with a fake StorageBackend + mock publishers.
 *   5. Data preservation (SocialPlatform enum, no new migrations).
 *   6. LinkedIn quality-gate / eligibility regressions.
 *
 * Run: npx tsx scripts/test-platform-availability.ts
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  ACTIVE_PLATFORMS,
  ACTIVE_PLATFORM,
  COMING_SOON_COPY,
  COMING_SOON_PLATFORMS,
  PLATFORM_COMING_SOON_CODE,
  PLATFORM_UNAVAILABLE_CODE,
  PlatformAvailabilityError,
  PlatformComingSoonError,
  PlatformUnavailableError,
  enforcePlatformAvailable,
  getComingSoonCopy,
  getPlatformAvailability,
  isPlatformActive,
  isPlatformComingSoon,
  normalizeRequestedPlatforms,
  platformErrorBody,
} from "@/lib/platformAvailability";
import { DEPTH_CONFIGS } from "@/lib/types";
import type {
  ContentDepth,
  IAutomationJob,
  IGenerateContentRequest,
  IPublication,
  ISocialAccount,
  SocialPlatform,
} from "@/lib/types";
import {
  validateGeneratedOutput,
  validateGenerationRequest,
} from "@/lib/content/validator";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { processAutomationBatch, recoverDuePublications } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import type { PublishInput, PublishResult, SocialPublisher } from "@/lib/publishing/types";

const root = new URL("../", import.meta.url);
const sourceCache = new Map<string, string>();
function source(relativePath: string): string {
  const cached = sourceCache.get(relativePath);
  if (cached !== undefined) return cached;
  const text = readFileSync(fileURLToPath(new URL(relativePath, root)), "utf8");
  sourceCache.set(relativePath, text);
  return text;
}

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${name}`);
    const detail = error instanceof Error ? (error.stack || error.message) : String(error);
    console.error(detail.split("\n").map((line) => `    ${line}`).join("\n"));
  }
}

/* ------------------------------------------------------------------ */
/* 1. Frozen policy contract                                           */
/* ------------------------------------------------------------------ */

async function policyTests(): Promise<void> {
  await check("ACTIVE_PLATFORMS / ACTIVE_PLATFORM are LinkedIn-only", () => {
    assert.deepEqual([...ACTIVE_PLATFORMS], ["linkedin"]);
    assert.equal(ACTIVE_PLATFORM, "linkedin");
  });

  await check("COMING_SOON_PLATFORMS and codes match the frozen contract", () => {
    assert.deepEqual([...COMING_SOON_PLATFORMS], ["x", "instagram"]);
    assert.equal(PLATFORM_COMING_SOON_CODE, "PLATFORM_COMING_SOON");
    assert.equal(PLATFORM_UNAVAILABLE_CODE, "PLATFORM_UNAVAILABLE");
  });

  await check("COMING_SOON_COPY is exact (no launch date promised)", () => {
    assert.deepEqual(COMING_SOON_COPY, {
      instagram: {
        label: "Coming Soon",
        title: "Instagram",
        description: "Instagram publishing is on our roadmap.",
      },
      x: {
        label: "Coming Soon",
        title: "X (Twitter)",
        description: "X publishing is on our roadmap.",
      },
    });
    assert.deepEqual(getComingSoonCopy("x"), COMING_SOON_COPY.x);
    assert.deepEqual(getComingSoonCopy(" Instagram "), COMING_SOON_COPY.instagram);
    assert.equal(getComingSoonCopy("linkedin"), null);
    assert.equal(getComingSoonCopy("facebook"), null);
    assert.equal(getComingSoonCopy(null), null);
  });

  await check("availability classifier is case/whitespace tolerant", () => {
    assert.equal(getPlatformAvailability("linkedin"), "active");
    assert.equal(getPlatformAvailability(" LINKEDIN "), "active");
    assert.equal(getPlatformAvailability("x"), "coming_soon");
    assert.equal(getPlatformAvailability(" X "), "coming_soon");
    assert.equal(getPlatformAvailability("instagram"), "coming_soon");
    assert.equal(getPlatformAvailability("facebook"), "unsupported");
    assert.equal(getPlatformAvailability(undefined), "unsupported");
    assert.equal(getPlatformAvailability(null), "unsupported");
    assert.equal(isPlatformActive("linkedin"), true);
    assert.equal(isPlatformActive("x"), false);
    assert.equal(isPlatformComingSoon("instagram"), true);
    assert.equal(isPlatformComingSoon("linkedin"), false);
  });

  await check("normalizeRequestedPlatforms defaults to [linkedin]", () => {
    assert.deepEqual(normalizeRequestedPlatforms(), ["linkedin"]);
    assert.deepEqual(normalizeRequestedPlatforms(null), ["linkedin"]);
    assert.deepEqual(normalizeRequestedPlatforms([]), ["linkedin"]);
    assert.deepEqual(normalizeRequestedPlatforms(["", "  "]), ["linkedin"]);
    assert.deepEqual(normalizeRequestedPlatforms([" LINKEDIN "]), ["linkedin"]);
  });

  await check("normalizeRequestedPlatforms rejects explicit x/instagram with 422", () => {
    for (const platform of ["x", "instagram"] as const) {
      let thrown: unknown;
      try {
        normalizeRequestedPlatforms([platform], "generate content");
      } catch (error) {
        thrown = error;
      }
      assert.ok(thrown instanceof PlatformComingSoonError, `${platform} must throw PlatformComingSoonError`);
      assert.ok(thrown instanceof PlatformAvailabilityError);
      assert.equal(thrown.code, PLATFORM_COMING_SOON_CODE);
      assert.equal(thrown.httpStatus, 422);
      assert.equal(thrown.platform, platform);
      assert.equal(thrown.action, "generate content");
      assert.match(thrown.message, /coming soon/i);
    }
  });

  await check("normalizeRequestedPlatforms rejects other platforms with PLATFORM_UNAVAILABLE", () => {
    let thrown: unknown;
    try {
      normalizeRequestedPlatforms(["facebook"], "generate content");
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof PlatformUnavailableError);
    assert.equal(thrown.code, PLATFORM_UNAVAILABLE_CODE);
    assert.equal(thrown.httpStatus, 422);
    assert.equal(thrown.platform, "facebook");
  });

  await check("enforcePlatformAvailable throws PLATFORM_COMING_SOON / 422", () => {
    assert.doesNotThrow(() => enforcePlatformAvailable("linkedin", "publish"));
    for (const platform of ["x", "instagram"] as const) {
      let thrown: unknown;
      try {
        enforcePlatformAvailable(platform, "publish");
      } catch (error) {
        thrown = error;
      }
      assert.ok(thrown instanceof PlatformAvailabilityError);
      assert.equal(thrown.code, PLATFORM_COMING_SOON_CODE);
      assert.equal(thrown.httpStatus, 422);
      assert.equal(thrown.platform, platform);
      assert.equal(thrown.action, "publish");
    }
  });

  await check("platformErrorBody shape is stable and leak-free", () => {
    const error = new PlatformComingSoonError("x", "publish");
    const body = platformErrorBody(error);
    assert.deepEqual(Object.keys(body).sort(), ["code", "error", "platform", "success"]);
    assert.equal(body.success, false);
    assert.equal(body.code, PLATFORM_COMING_SOON_CODE);
    assert.equal(body.platform, "x");
    assert.equal(body.error, error.message);
    const json = JSON.stringify(body);
    assert.ok(!json.includes("stack"));
    assert.ok(!json.includes("token"));
    assert.ok(!json.includes("secret"));

    const unavailable = platformErrorBody(new PlatformUnavailableError("facebook", "schedule"));
    assert.equal(unavailable.code, PLATFORM_UNAVAILABLE_CODE);
    assert.equal(unavailable.platform, "facebook");
  });
}

/* ------------------------------------------------------------------ */
/* 2. Generation validation (offline — no model call)                  */
/* ------------------------------------------------------------------ */

const baseIdea = "Prefix caching changes the economics of repeated prompts in production.";

function generationRequest(platforms?: string[]): IGenerateContentRequest {
  const request: IGenerateContentRequest = { idea: baseIdea };
  if (platforms) {
    // Contract tests deliberately pass unavailable literals to the boundary.
    request.platforms = platforms as IGenerateContentRequest["platforms"];
  }
  return request;
}

/**
 * The boundary may either throw the controlled policy error (which the API
 * layer converts to 422) or return an invalid ValidationResult. Both are valid
 * contract shapes; a raw accept, an unclassified throw, or a generic error are not.
 */
async function assertGenerationRejected(platforms: string[], label: string): Promise<void> {
  let thrown: unknown;
  let result: ReturnType<typeof validateGenerationRequest> | undefined;
  try {
    result = validateGenerationRequest(generationRequest(platforms));
  } catch (error) {
    thrown = error;
  }

  if (thrown) {
    assert.ok(
      thrown instanceof PlatformAvailabilityError &&
        thrown.code === PLATFORM_COMING_SOON_CODE &&
        thrown.httpStatus === 422,
      `${label}: expected controlled PLATFORM_COMING_SOON/422 throw, got: ${String(thrown)}`,
    );
    assert.match((thrown as Error).message, /coming soon/i);
    return;
  }

  assert.equal(result?.isValid, false, `${label}: unavailable platforms must be rejected`);
  assert.match(result?.error ?? "", /coming soon/i);
}

function rawOutput(textLength: number): unknown {
  return {
    canonical: {
      title: "Grounded idea about caching",
      text: "A canonical thought that is comfortably longer than the fifteen character minimum.",
    },
    variants: [{ platform: "linkedin", format: "linkedin_post", text: "a".repeat(textLength) }],
  };
}

async function generationTests(): Promise<void> {
  await check("validateGenerationRequest rejects explicit [x]", () =>
    assertGenerationRejected(["x"], "explicit [x]"));

  await check("validateGenerationRequest rejects explicit [instagram]", () =>
    assertGenerationRejected(["instagram"], "explicit [instagram]"));

  await check("validateGenerationRequest rejects a mixed [linkedin, x] request", () =>
    assertGenerationRejected(["linkedin", "x"], "mixed [linkedin, x]"));

  await check("validateGenerationRequest accepts/defaults to [linkedin]", () => {
    const omitted = validateGenerationRequest(generationRequest());
    assert.equal(omitted.isValid, true, `unexpected error: ${omitted.error}`);
    assert.deepEqual(omitted.data?.platforms, ["linkedin"]);

    const empty = validateGenerationRequest(generationRequest([]));
    assert.equal(empty.isValid, true, `unexpected error: ${empty.error}`);
    assert.deepEqual(empty.data?.platforms, ["linkedin"]);

    const explicit = validateGenerationRequest(generationRequest(["linkedin"]));
    assert.equal(explicit.isValid, true, `unexpected error: ${explicit.error}`);
    assert.deepEqual(explicit.data?.platforms, ["linkedin"]);
  });

  const expectedBounds: Record<ContentDepth, [number, number]> = {
    quick: [600, 900],
    standard: [1000, 1500],
    detailed: [1500, 2200],
    deep_dive: [2200, 2800],
    custom: [600, 3000],
  };

  await check("DEPTH_CONFIGS LinkedIn bounds are unchanged", () => {
    for (const [depth, [min, max]] of Object.entries(expectedBounds)) {
      assert.equal(DEPTH_CONFIGS[depth as ContentDepth].minChars, min, `${depth} minChars`);
      assert.equal(DEPTH_CONFIGS[depth as ContentDepth].maxChars, max, `${depth} maxChars`);
    }
  });

  for (const [depth, [min, max]] of Object.entries(expectedBounds)) {
    await check(`validateGeneratedOutput keeps ${depth} bounds ${min}-${max}`, () => {
      const constraints = {
        platforms: ["linkedin"] as SocialPlatform[],
        generationConfig: { contentDepth: depth as ContentDepth },
      };
      const resultAtMin = validateGeneratedOutput(rawOutput(min), constraints);
      assert.equal(resultAtMin.isValid, true, `${depth}: text at min ${min} should pass: ${resultAtMin.error}`);

      const resultAtMax = validateGeneratedOutput(rawOutput(max), constraints);
      assert.equal(resultAtMax.isValid, true, `${depth}: text at max ${max} should pass: ${resultAtMax.error}`);

      const below = validateGeneratedOutput(rawOutput(min - 1), constraints);
      assert.equal(below.isValid, false, `${depth}: text below min ${min} must fail`);

      const above = validateGeneratedOutput(rawOutput(max + 1), constraints);
      assert.equal(above.isValid, false, `${depth}: text above max ${max} must fail`);
    });
  }
}

/* ------------------------------------------------------------------ */
/* 3. Source-level wiring checks                                       */
/* ------------------------------------------------------------------ */

const policyBoundaries = [
  "app/api/content/generate/route.ts",
  "app/api/publications/route.ts",
  "app/api/publications/[id]/publish-now/route.ts",
  "app/api/publications/[id]/reschedule/route.ts",
  "lib/publication/eligibility.ts",
  "lib/automation/dispatcher.ts",
  "lib/automation/runAutonomousCycle.ts",
  "lib/dashboard/service.ts",
];

async function wiringTests(): Promise<void> {
  for (const file of policyBoundaries) {
    await check(`${file} references the platform policy and rejects unavailable platforms`, () => {
      const text = source(file);
      assert.match(text, /platformAvailability/, `${file} must import the shared policy module`);
      assert.ok(
        text.includes("enforcePlatformAvailable(") || text.includes("normalizeRequestedPlatforms("),
        `${file} must call enforcePlatformAvailable() or normalizeRequestedPlatforms()`,
      );
      assert.ok(
        text.includes("PLATFORM_COMING_SOON") ||
          text.includes("PlatformAvailabilityError") ||
          text.includes("platformErrorBody("),
        `${file} must handle the controlled platform rejection`,
      );
      if (file.startsWith("app/api/")) {
        assert.ok(
          /\b422\b|httpStatus|platformErrorBody\(/.test(text),
          `${file} must surface the 422 rejection contract`,
        );
      }
    });
  }
}

/* ------------------------------------------------------------------ */
/* 4. Dispatcher queue safety with an in-memory fake store             */
/* ------------------------------------------------------------------ */

interface PublisherCall {
  platform: string;
  publicationId?: string;
}

interface MockState {
  publications: Map<string, IPublication>;
  jobs: IAutomationJob[];
  accounts: ISocialAccount[];
  activities: Array<Record<string, unknown>>;
  publisherCalls: PublisherCall[];
  createdJobPublicationIds: string[];
  deletedPublicationIds: string[];
}

function publication(id: string, platform: "linkedin" | "x" | "instagram"): IPublication {
  return {
    _id: id,
    workspaceId: "ws-platform-test",
    contentVariantId: `variant-${id}`,
    platform,
    status: "scheduled",
    deliveryMode: "assisted",
    scheduledAt: new Date(Date.now() - 60_000),
    reminderAt: new Date(Date.now() - 60_000),
    metadata: { customEditedText: "A grounded post body for the dispatcher mock." },
  };
}

function job(
  id: string,
  type: "publish" | "reminder",
  publicationId: string,
  attempts = 0,
): IAutomationJob {
  return {
    _id: id,
    workspaceId: "ws-platform-test",
    jobType: type,
    status: "queued",
    publicationId,
    runAt: new Date(Date.now() - 60_000),
    attempts,
    maxAttempts: 5,
    payload: {},
  };
}

function makeMockStore(options: {
  publications: IPublication[];
  jobs?: IAutomationJob[];
  duePublicationIds?: string[];
}): { store: any; state: MockState } {
  const state: MockState = {
    publications: new Map(options.publications.map((pub) => [pub._id!, pub])),
    jobs: [...(options.jobs ?? [])],
    accounts: (["linkedin", "x", "instagram"] as const).map((platform) => ({
      _id: `account-${platform}`,
      workspaceId: "ws-platform-test",
      platform,
      accountHandle: `mock-${platform}`,
      displayName: `Mock ${platform}`,
      accountId: `remote-${platform}`,
      isActive: true,
      status: "connected" as const,
      publishingSupported: true,
      authType: "oauth" as const,
    })),
    activities: [],
    publisherCalls: [],
    createdJobPublicationIds: [],
    deletedPublicationIds: [],
  };

  const store: any = {
    async init() {},

    async claimAutomationJobs(
      workerId: string,
      batchSize: number,
      workspaceId?: string,
      jobTypes?: string[],
    ) {
      const queued = state.jobs.filter((candidate) => {
        if (candidate.status !== "queued") return false;
        if (workspaceId && candidate.workspaceId !== workspaceId) return false;
        if (jobTypes && !jobTypes.includes(candidate.jobType)) return false;
        return true;
      });
      const claimed = queued.slice(0, batchSize);
      for (const candidate of claimed) {
        candidate.status = "processing";
        candidate.lockedBy = workerId;
        candidate.lockedAt = new Date();
        candidate.attempts = (candidate.attempts ?? 0) + 1;
      }
      return claimed;
    },

    async completeAutomationJob(id: string, workerId: string) {
      const found = state.jobs.find((candidate) => candidate._id === id);
      if (found) {
        found.status = "completed";
        found.completedAt = new Date();
        found.lockedBy = workerId;
      }
      return found ?? null;
    },

    async failAutomationJob(
      id: string,
      error: string,
      nextRunAt?: Date,
      deadLetter?: boolean,
      workerId?: string,
    ) {
      const found = state.jobs.find((candidate) => candidate._id === id);
      if (found) {
        found.status = deadLetter ? "dead_letter" : "failed";
        found.lastError = error;
        found.failedAt = new Date();
        if (nextRunAt) found.runAt = nextRunAt;
        found.lockedBy = workerId;
      }
      return found ?? null;
    },

    async getPublicationById(_workspaceId: string, id: string) {
      return state.publications.get(id) ?? null;
    },

    async getContentById() {
      return null;
    },

    async getContentVariantById() {
      return null;
    },

    async getContentIdeaById() {
      return null;
    },

    async getTopics() {
      return [];
    },

    async updatePublication(
      _workspaceId: string,
      id: string,
      patch: Record<string, unknown>,
      opts?: { expectedStatus?: string[] },
    ) {
      const current = state.publications.get(id);
      if (!current) return null;
      if (opts?.expectedStatus && !opts.expectedStatus.includes(current.status)) {
        throw new Error(`CAS mismatch: ${current.status} not in ${opts.expectedStatus.join(", ")}`);
      }
      Object.assign(current, patch);
      current.updatedAt = new Date();
      return current;
    },

    async saveActivity(workspaceId: string, activity: Record<string, unknown>) {
      const saved = { ...activity, workspaceId };
      state.activities.push(saved);
      return saved;
    },

    async listSocialAccounts(workspaceId: string) {
      return state.accounts.filter((account) => account.workspaceId === workspaceId);
    },

    async createAutomationJob(input: any) {
      const created: IAutomationJob = {
        _id: `job-${state.jobs.length + 1}`,
        workspaceId: input.workspaceId,
        jobType: input.jobType,
        status: input.status ?? "queued",
        publicationId: input.publicationId,
        runAt: input.runAt instanceof Date ? input.runAt : new Date(input.runAt),
        attempts: 0,
        maxAttempts: input.maxAttempts ?? 5,
        payload: input.payload ?? {},
      };
      state.jobs.push(created);
      if (created.publicationId) state.createdJobPublicationIds.push(created.publicationId);
      return created;
    },

    async hasActiveJobForPublication(
      _workspaceId: string,
      publicationId: string,
      jobType: string,
    ) {
      return state.jobs.some(
        (candidate) =>
          candidate.publicationId === publicationId &&
          candidate.jobType === jobType &&
          (candidate.status === "queued" || candidate.status === "processing"),
      );
    },

    async listPublicationsDueForPublish(_now: Date, workspaceId?: string) {
      return (options.duePublicationIds ?? [])
        .map((id) => state.publications.get(id))
        .filter((pub): pub is IPublication => !!pub && (!workspaceId || pub.workspaceId === workspaceId));
    },

    async getPublicationsReadyForReminder() {
      // Intentionally empty: this test targets claimed jobs, not the sweep.
      return [];
    },

    async deletePublication(_workspaceId: string, id: string) {
      state.deletedPublicationIds.push(id);
      state.publications.delete(id);
      return true;
    },
  };

  return { store, state };
}

/** Records every publisher invocation; deliveryMode keeps the assisted path offline. */
const mockPublisher: SocialPublisher = {
  platform: "linkedin",
  deliveryMode: "assisted",
  async publish(input: PublishInput): Promise<PublishResult> {
    // Shared array is reset before each behavioral check.
    activePublisherCalls.push({ platform: input.platform, publicationId: input.publicationId });
    return {
      success: true,
      platform: input.platform,
      publishedAt: new Date(),
      externalPostId: `mock-${input.publicationId}`,
    };
  },
};

let activePublisherCalls: PublisherCall[] = [];

async function dispatcherTests(): Promise<void> {
  registerPublisher("assisted:all", mockPublisher);

  await check("dispatcher: unavailable platforms never reach a publisher", async () => {
    activePublisherCalls = [];
    const x = publication("pub-x", "x");
    const instagram = publication("pub-instagram", "instagram");
    const linkedin = publication("pub-linkedin", "linkedin");
    const { store, state } = makeMockStore({
      publications: [x, instagram, linkedin],
      jobs: [
        job("job-x-publish", "publish", "pub-x"),
        job("job-instagram-reminder", "reminder", "pub-instagram"),
        job("job-linkedin-publish", "publish", "pub-linkedin"),
      ],
    });

    await processAutomationBatch({
      workerId: "w3-test-worker",
      batchSize: 10,
      workspaceId: "ws-platform-test",
      customStore: store,
    });

    const called = activePublisherCalls.map((entry) => entry.platform);
    assert.ok(!called.includes("x"), "x publisher must never be called");
    assert.ok(!called.includes("instagram"), "instagram publisher must never be called");
    assert.ok(called.includes("linkedin"), "linkedin must still be publishable");

    for (const [id, label] of [["pub-x", "x"], ["pub-instagram", "instagram"]] as const) {
      const record = state.publications.get(id);
      assert.ok(record, `${label} publication record must be preserved (not deleted)`);
      assert.ok(
        record.status !== "publishing" && record.status !== "ready_to_publish",
        `${label} must not advance to publishing/ready_to_publish (got ${record.status})`,
      );
    }

    assert.deepEqual(state.deletedPublicationIds, [], "dispatcher must not delete publications");
  });

  await check("dispatcher recovery: unavailable platforms are not re-enqueued", async () => {
    const x = publication("rec-x", "x");
    const instagram = publication("rec-instagram", "instagram");
    const linkedin = publication("rec-linkedin", "linkedin");
    const { store, state } = makeMockStore({
      publications: [x, instagram, linkedin],
      duePublicationIds: ["rec-x", "rec-instagram", "rec-linkedin"],
    });

    const result = await recoverDuePublications(store, "w3-test-worker", "ws-platform-test");

    assert.ok(
      !state.createdJobPublicationIds.includes("rec-x"),
      "recovery must not enqueue an x publication",
    );
    assert.ok(
      !state.createdJobPublicationIds.includes("rec-instagram"),
      "recovery must not enqueue an instagram publication",
    );
    assert.ok(
      state.createdJobPublicationIds.includes("rec-linkedin"),
      "recovery must still enqueue linkedin publications",
    );
    assert.equal(result.ids.includes("rec-x"), false);
    assert.equal(result.ids.includes("rec-instagram"), false);
    assert.equal(result.considered, 3, "all due records were considered, not silently dropped");
    for (const id of ["rec-x", "rec-instagram"]) {
      assert.ok(state.publications.get(id), `${id} record must survive the recovery sweep`);
    }
  });
}

/* ------------------------------------------------------------------ */
/* 5. Data preservation                                                */
/* ------------------------------------------------------------------ */

async function dataPreservationTests(): Promise<void> {
  await check("SocialPlatform still contains x and instagram (no schema removal)", () => {
    const match = source("lib/types/index.ts").match(/export type SocialPlatform\s*=\s*([\s\S]*?);/);
    assert.ok(match, "SocialPlatform union must exist");
    const union = match[1];
    for (const platform of ["linkedin", "x", "instagram"] as const) {
      assert.ok(union.includes(`"${platform}"`), `SocialPlatform must still include "${platform}"`);
    }
  });

  const requiredMigrations = [
    "supabase/migrations/0015_shared_trending_cache.sql",
    "supabase/migrations/0016_email_deliveries.sql",
    "supabase/migrations/0017_trend_evidence_and_generation_provenance.sql",
    "supabase/migrations/0018_user_llm_credentials.sql",
    "supabase/migrations/0019_exact_trending_batch_claim.sql",
    "supabase/migrations/0020_persona_voice_profiles.sql",
    "supabase/migrations/0021_welcome_email_claims.sql",
  ];

  await check("required release migrations remain present and non-destructive", () => {
    for (const relPath of requiredMigrations) {
      const sql = source(relPath);
      assert.ok(sql.trim().length > 0, `${relPath} must exist and be non-empty`);
      assert.ok(
        !/\b(drop\s+table|truncate\s+table|drop\s+column)\b/i.test(sql),
        `${relPath} must not introduce destructive schema removals`,
      );
      assert.ok(
        !/\bremove\b.*\b(x|instagram)\b|\bdrop\b.*\b(x|instagram)\b/i.test(sql),
        `${relPath} must preserve x/instagram historical schema compatibility`,
      );
    }
  });
}

/* ------------------------------------------------------------------ */
/* 6. LinkedIn quality-gate regression                                 */
/* ------------------------------------------------------------------ */

async function linkedInRegressionTests(): Promise<void> {
  await check("assessPublishEligibility source: provenance/validation/duplicate enforced, trend evidence diagnostic-only with unsupported-trend-claim safeguard", () => {
    const text = source("lib/publication/eligibility.ts");
    for (const marker of [
      "readGenerationProvenance(",
      "isPermittedPublishingOrigin(",
      "isValidationStale(",
      "FINAL_VALIDATION_MISSING",
      "DUPLICATE_PUBLICATION",
      "QUALITY_GATE_FAILED",
      "API_PUBLISHER_MISMATCH",
    ]) {
      assert.ok(text.includes(marker), `eligibility gate must still contain ${marker}`);
    }
    // NEW POLICY (trend evidence OPTIONAL for publishing): missing / unqualified /
    // stale trend evidence remains a diagnostic (trend.status) and must NEVER be a
    // failure return. The only trend_evidence failure is a recency/trending claim
    // in the text without qualified evidence.
    for (const code of ["TREND_EVIDENCE_MISSING", "TREND_NOT_QUALIFIED", "TREND_EVIDENCE_STALE"]) {
      assert.ok(
        !new RegExp(`failure\\(\\s*"trend_evidence"[^)]*"${code}"`).test(text),
        `eligibility must NOT fail with ${code} (trend evidence is diagnostic-only)`,
      );
      assert.ok(
        !text.includes(`"${code}"`),
        `eligibility source must not contain the ${code} failure code at all`,
      );
    }
    assert.ok(
      !/failure\(\s*"research_sources"[^)]*"UNVERIFIED_RESEARCH"/.test(text) && !text.includes('"UNVERIFIED_RESEARCH"'),
      "model-origin empty researchSources must no longer hard-fail (UNVERIFIED_RESEARCH removed)",
    );
    // Trend diagnostic computation is retained (statuses), and the safeguard exists.
    for (const marker of [
      "trendRequirement(",
      'status: "missing"',
      'status: "unqualified"',
      'status: "stale"',
      'status: "qualified"',
      "UNSUPPORTED_TREND_CLAIM",
      '"trend_evidence"',
    ]) {
      assert.ok(text.includes(marker), `eligibility gate must still contain trend diagnostic/safeguard marker ${marker}`);
    }
  });

  await check("duplicate publications are still rejected before any generation gate", () => {
    const result = assessPublishEligibility({
      publication: {
        platform: "linkedin",
        deliveryMode: "api",
        contentId: "content-1",
        contentVariantId: "variant-1",
      },
      content: null,
      variant: null,
      text: "A publishable LinkedIn body.",
      isDuplicate: true,
    });
    assert.equal(result.eligible, false);
    assert.equal(result.stage, "duplicate");
    assert.equal(result.code, "DUPLICATE_PUBLICATION");
  });

  await check("missing variant text is still rejected", () => {
    const result = assessPublishEligibility({
      publication: {
        platform: "linkedin",
        deliveryMode: "api",
        contentId: "content-1",
        contentVariantId: "variant-1",
      },
      content: null,
      variant: null,
      text: "",
    });
    assert.equal(result.eligible, false);
    assert.equal(result.stage, "content");
    assert.equal(result.code, "CONTENT_MISSING");
  });
}

async function main(): Promise<void> {
  console.log("==================================================");
  console.log("SOCIQ — LinkedIn-only platform availability regression suite");
  console.log("==================================================\n");

  console.log("1. Policy unit tests");
  await policyTests();
  console.log("\n2. Generation validation (offline)");
  await generationTests();
  console.log("\n3. Boundary wiring (source-level)");
  await wiringTests();
  console.log("\n4. Dispatcher queue safety (mock store, no network)");
  await dispatcherTests();
  console.log("\n5. Data preservation");
  await dataPreservationTests();
  console.log("\n6. LinkedIn quality-gate regression");
  await linkedInRegressionTests();

  console.log("\n==================================================");
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  console.log("==================================================");
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("Test suite crashed:", error);
  process.exit(1);
});
