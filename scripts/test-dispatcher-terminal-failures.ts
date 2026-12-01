/**
 * Focused regression: terminal publication eligibility failures must never retry
 * and must never reach a publisher.
 *
 * Runs processAutomationBatch against a mock store with a LinkedIn publication
 * whose content is deterministic (ineligible by design) and asserts:
 *   - publisher is never called
 *   - publication ends in "failed" with a controlled eligibility code
 *   - the automation job ends in "completed" (no retry scheduling)
 *
 * Run: npx tsx scripts/test-dispatcher-terminal-failures.ts
 */
import assert from "node:assert/strict";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import type { IAutomationJob, IPublication, IContent, IContentVariant, IContentIdea } from "@/lib/types";

let checks = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve().then(fn).then(() => {
    checks += 1;
    console.log(`ok ${checks} - ${name}`);
  });
}

const WORKSPACE = "ws-terminal-test";
const PUB_ID = "pub-terminal";
const VARIANT_ID = "var-terminal";
const CONTENT_ID = "content-terminal";

const publication: IPublication = {
  _id: PUB_ID,
  workspaceId: WORKSPACE,
  contentId: CONTENT_ID,
  contentVariantId: VARIANT_ID,
  platform: "linkedin",
  deliveryMode: "api",
  status: "publishing",
  scheduledAt: new Date(),
  attemptCount: 0,
  metadata: { operationId: "op-terminal" },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const content: IContent = {
  _id: CONTENT_ID,
  workspaceId: WORKSPACE,
  ideaId: "idea-terminal",
  title: "Terminal test",
  canonicalText: "deterministic template text",
  status: "ready",
  metadata: { generation: { origin: "deterministic" } },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const variant: IContentVariant = {
  _id: VARIANT_ID,
  workspaceId: WORKSPACE,
  contentId: CONTENT_ID,
  platform: "linkedin",
  format: "linkedin_post",
  text: "deterministic template text",
  characterCount: 28,
  metadata: {},
  createdAt: new Date(),
  updatedAt: new Date(),
};

const idea: IContentIdea = {
  _id: "idea-terminal",
  workspaceId: WORKSPACE,
  title: "Terminal test idea",
  sourceType: "user",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const job: IAutomationJob = {
  _id: "job-terminal",
  workspaceId: WORKSPACE,
  jobType: "publish",
  status: "queued",
  publicationId: PUB_ID,
  runAt: new Date(),
  attempts: 0,
  maxAttempts: 5,
  payload: { publishNowClaimToken: undefined },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const publisherCalls: string[] = [];
registerPublisher("assisted:all", {
  platform: "linkedin",
  deliveryMode: "assisted",
  async publish(input) {
    publisherCalls.push(input.publicationId);
    return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: "mock" };
  },
});

const state = {
  publications: new Map([[PUB_ID, { ...publication }]]),
  jobs: [job],
  activities: [] as any[],
  deleted: [] as string[],
  accounts: [{ _id: "acc-terminal", workspaceId: WORKSPACE, platform: "linkedin", accountHandle: "qa", accountId: "acc-terminal", isActive: true, status: "connected", publishingSupported: true, authType: "oauth", hasApiAuth: true }] as any[],
};

const store: any = {
  async init() {},
  async claimAutomationJobs(_w: string, _b: number, _ws?: string, _jt?: any) {
    const out = state.jobs.filter((j) => j.status === "queued");
    for (const j of out) {
      j.status = "processing";
      j.lockedAt = new Date();
      j.lockedBy = "test-worker";
      j.attempts = (j.attempts ?? 0) + 1;
      j.startedAt = new Date();
    }
    return out;
  },
  async completeAutomationJob(id: string) {
    const j = state.jobs.find((x) => x._id === id);
    if (j) {
      j.status = "completed";
      j.completedAt = new Date();
    }
  },
  async failAutomationJob(id: string, err: string, nextRunAt?: Date, deadLetter?: boolean) {
    const j = state.jobs.find((x) => x._id === id);
    if (j) {
      j.status = deadLetter ? "dead_letter" : "failed";
      j.lastError = err;
      j.failedAt = new Date();
      if (nextRunAt) j.runAt = nextRunAt;
    }
  },
  async getPublicationById(_ws: string, id: string) {
    return state.publications.get(id) ?? null;
  },
  async getContentById(_ws: string, id: string) {
    if (id === CONTENT_ID) return content;
    return null;
  },
  async getContentVariantById(_ws: string, id: string) {
    if (id === VARIANT_ID) return variant;
    return null;
  },
  async getContentIdeaById(_ws: string, id: string) {
    if (id === "idea-terminal") return idea;
    return null;
  },
  async getTopics() {
    return [];
  },
  async updatePublication(_ws: string, id: string, patch: any, opts?: { expectedStatus?: string[] }) {
    const cur = state.publications.get(id);
    if (!cur) return null;
    if (opts?.expectedStatus && !opts.expectedStatus.includes(cur.status)) {
      throw new Error(`CAS mismatch: ${cur.status}`);
    }
    Object.assign(cur, patch);
    cur.updatedAt = new Date();
    return cur;
  },
  async saveActivity(_ws: string, activity: any) {
    state.activities.push({ ...activity });
    return activity;
  },
  async listSocialAccounts() {
    return state.accounts;
  },
  async createAutomationJob() {
    return null;
  },
  async hasActiveJobForPublication() {
    return false;
  },
  async listPublicationsDueForPublish() {
    return [];
  },
  async getPublicationsReadyForReminder() {
    return [];
  },
};

async function main() {
  await check("terminal eligibility failure never invokes a publisher", async () => {
    publisherCalls.length = 0;
    await processAutomationBatch({
      workerId: "terminal-test-worker",
      batchSize: 10,
      workspaceId: WORKSPACE,
      customStore: store,
    });

    assert.deepEqual(publisherCalls, [], "publisher must never be called for an ineligible publication");
    const pub = state.publications.get(PUB_ID)!;
    assert.equal(pub.status, "failed", `publication must be failed, got ${pub.status}`);
    assert.match(pub.errorMessage ?? "", /DETERMINISTIC_CONTENT|GENERATION_ORIGIN/, "failure must carry an eligibility code");
    const j = state.jobs[0];
    assert.equal(j.status, "completed", `job must complete without retry, got ${j.status} (lastError=${j.lastError})`);
  });

  console.log(`\nRESULT: ${checks} passed, 0 failed`);
}

main().catch((err) => {
  console.error("FAILED:", err?.message ?? err);
  console.error(`RESULT: ${checks} passed, 1 failed`);
  process.exit(1);
});
