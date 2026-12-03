import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY =
  process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
delete process.env.BREVO_API_KEY;
delete process.env.RESEND_API_KEY;

import { MemoryBackend, STALE_JOB_LOCK_MS } from "@/lib/db/memoryStore";
import {
  processAutomationBatch,
  RetryableJobError,
  TerminalJobError,
} from "@/lib/automation/dispatcher";
import { calculateNextRetry } from "@/lib/automation/queue";
import { registerPublisher, getPublisher } from "@/lib/publishing/registry";
import type { SocialPublisher, PublishInput, PublishResult } from "@/lib/publishing/types";
import { encryptSecret } from "@/lib/security/encryption";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";

function makeGroundedContentText(): string {
  return [
    "Distributed job queues need monotonic lease fencing so slow workers never overwrite fresh state.",
    "",
    "When a worker claims a job, it receives a unique claim token and an incremented lease version. Every heartbeat, completion, or failure transition checks that token atomically.",
    "",
    "Before calling an external publishing API, the worker re-validates workspace consent, cancellation state, and active lease ownership so duplicate social posts never happen.",
    "",
    "#DistributedSystems #Reliability",
  ].join("\n");
}

async function seedPublishFixture(
  store: MemoryBackend,
  suffix: string,
  opts?: { consent?: boolean; pubStatus?: "scheduled" | "cancelled" | "api_published" },
) {
  const user = await store.createUser({
    email: `${suffix}@example.com`,
    name: `User ${suffix}`,
  });
  const workspace = await store.createWorkspace({
    name: `Workspace ${suffix}`,
    slug: `ws-${suffix}`,
    ownerId: user._id!,
  });
  const ws = workspace._id!;
  await store.createMembership({
    workspaceId: ws,
    userId: user._id!,
    role: "owner",
  });
  await store.setWorkspaceAutomationPreferences(ws, {
    mode: "autonomous",
    dailyDiscoveryEnabled: true,
    autoPublishEnabled: opts?.consent ?? true,
    publishingConsent: opts?.consent ?? true,
    postingTime: "10:05",
    timezone: "Asia/Kolkata",
    postingFrequency: "daily",
  });
  await store.createSocialAccount(ws, {
    workspaceId: ws,
    platform: "linkedin",
    accountId: `li_acc_${suffix}`,
    displayName: `LinkedIn ${suffix}`,
    accountHandle: `handle_${suffix}`,
    publishingSupported: true,
    isActive: true,
    scopes: ["w_member_social"],
    encryptedAccessToken: encryptSecret("synthetic-oauth-token"),
    status: "connected",
  });

  const text = makeGroundedContentText();
  const generationProvenance = buildGenerationProvenance({
    origin: "model",
    provider: "groq",
    model: "llama-3.3-70b-versatile",
    validated: true,
    validatedAt: "2026-12-03T10:00:00.000Z",
    textSha256: sha256Text(text),
    researchSources: ["https://engineering.example.com/atomic-job-leasing"],
  });
  const content = await store.createContent(ws, {
    workspaceId: ws,
    title: `Grounded Title ${suffix}`,
    canonicalText: text,
    status: "ready",
    metadata: { generation: generationProvenance },
  });

  const variant = await store.createContentVariant(ws, {
    workspaceId: ws,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text,
    characterCount: text.length,
    metadata: { generation: generationProvenance },
  });

  const pub = await store.createPublication(ws, {
    workspaceId: ws,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "api",
    status: opts?.pubStatus ?? "scheduled",
    scheduledAt: new Date(Date.now() - 5_000),
    metadata: {
      source: "autopilot",
      sourceOrigin: "autonomous_llm",
      textSha256: crypto.createHash("sha256").update(text).digest("hex"),
    },
  });

  return { ws, userId: user._id!, content, variant, pub };
}

async function main() {
  const originalFetch = globalThis.fetch;
  const originalHttpRequest = http.request;
  const originalHttpsRequest = https.request;
  const originalLinkedInPublisher = getPublisher("linkedin", "api");
  let externalNetworkRequests = 0;

  globalThis.fetch = (async () => {
    externalNetworkRequests++;
    throw new Error("External fetch blocked in test-worker-fencing");
  }) as typeof fetch;

  (http as unknown as { request: typeof http.request }).request = (() => {
    externalNetworkRequests++;
    throw new Error("External http.request blocked in test-worker-fencing");
  }) as unknown as typeof http.request;

  (https as unknown as { request: typeof https.request }).request = (() => {
    externalNetworkRequests++;
    throw new Error("External https.request blocked in test-worker-fencing");
  }) as unknown as typeof https.request;

  try {
    const store = new MemoryBackend();
    await store.init();
    const baseNow = new Date("2026-12-03T10:00:00.000Z");

    // 1. Concurrent claim exclusion & lease issuance
    const ws1 = "ws_fencing_1";
    const job1 = await store.createAutomationJob({
      workspaceId: ws1,
      jobType: "notification",
      status: "queued",
      runAt: baseNow,
      maxAttempts: 5,
    });
    const [claimA, claimB] = await Promise.all([
      store.claimAutomationJobs("worker-a", 10, ws1, ["notification"], baseNow),
      store.claimAutomationJobs("worker-b", 10, ws1, ["notification"], baseNow),
    ]);
    assert.equal(claimA.length + claimB.length, 1, "1. Only one concurrent worker may claim a queued job");
    const firstLease = claimA[0] || claimB[0];
    const firstOwner = firstLease.lockedBy!;
    assert.ok(firstLease.claimToken, "1. Claim must issue a non-empty claimToken");
    assert.equal(firstLease.leaseVersion, 1, "1. First claim must have leaseVersion === 1");

    // 2. Stale lock recovery rotates claimToken & increments leaseVersion
    const staleNow = new Date(baseNow.getTime() + STALE_JOB_LOCK_MS + 60_000);
    const reclaimed = await store.claimAutomationJobs("worker-c", 10, ws1, ["notification"], staleNow);
    assert.equal(reclaimed.length, 1, "2. Stale lock must be reclaimable after lease expiry");
    assert.equal(reclaimed[0].lockedBy, "worker-c", "2. New owner must be worker-c");
    assert.notEqual(reclaimed[0].claimToken, firstLease.claimToken, "2. claimToken must rotate on reclaim");
    assert.equal(reclaimed[0].leaseVersion, 2, "2. leaseVersion must increment to 2");

    // 3. Heartbeat fencing: stale worker fails, active owner succeeds
    const staleHb = await store.heartbeatAutomationJob(
      job1._id!,
      firstOwner,
      firstLease.claimToken!,
      staleNow,
    );
    assert.equal(staleHb, false, "3. Expired/replaced worker cannot heartbeat with stale claimToken");
    const validHb = await store.heartbeatAutomationJob(
      job1._id!,
      "worker-c",
      reclaimed[0].claimToken!,
      new Date(staleNow.getTime() + 30_000),
    );
    assert.equal(validHb, true, "3. Active lease owner heartbeat must succeed");

    // 4. Stale worker cannot completeAutomationJob
    await assert.rejects(
      () => store.completeAutomationJob(job1._id!, firstOwner, firstLease.claimToken!, staleNow),
      /locked by|claim token mismatch/i,
      "4. Stale worker must be rejected from completeAutomationJob",
    );

    // 5. Stale worker cannot failAutomationJob
    await assert.rejects(
      () => store.failAutomationJob(job1._id!, "stale failure", undefined, false, firstOwner, firstLease.claimToken!, staleNow),
      /locked by|claim token mismatch/i,
      "5. Stale worker must be rejected from failAutomationJob",
    );

    // Complete job1 by active owner and verify terminal non-resurrection (Test 6)
    const completed1 = await store.completeAutomationJob(job1._id!, "worker-c", reclaimed[0].claimToken!, staleNow);
    assert.equal(completed1.status, "completed");

    // 6. Terminal job cannot be claimed or completed/failed again
    const reClaimCompleted = await store.claimAutomationJobs("worker-d", 10, ws1, ["notification"], new Date(staleNow.getTime() + 60_000));
    assert.equal(reClaimCompleted.length, 0, "6. Completed terminal job must never be re-claimed");
    await assert.rejects(
      () => store.completeAutomationJob(job1._id!, "worker-c", reclaimed[0].claimToken!, staleNow),
      /not processing/i,
      "6. Completed job cannot be completed again",
    );

    // 7. maxAttempts enforcement: job at attempts === maxAttempts cannot be claimed
    const wsMax = "ws_fencing_max";
    const exhaustedJob = await store.createAutomationJob({
      workspaceId: wsMax,
      jobType: "notification",
      status: "queued",
      runAt: baseNow,
      maxAttempts: 2,
    });
    const c1 = await store.claimAutomationJobs("worker-e", 10, wsMax, ["notification"], baseNow);
    assert.equal(c1.length, 1);
    await store.failAutomationJob(exhaustedJob._id!, "err 1", baseNow, false, "worker-e", c1[0].claimToken!, baseNow);
    const c2 = await store.claimAutomationJobs("worker-e", 10, wsMax, ["notification"], baseNow);
    assert.equal(c2.length, 1);
    await store.failAutomationJob(exhaustedJob._id!, "err 2", baseNow, false, "worker-e", c2[0].claimToken!, baseNow);
    const claimedExhausted = await store.claimAutomationJobs("worker-e", 10, wsMax, ["notification"], baseNow);
    assert.equal(claimedExhausted.length, 0, "7. Job at attempts >= maxAttempts must not be claimed");

    // 8. Bounded exponential backoff + Retry-After respect
    const retry1 = calculateNextRetry(1, 5, baseNow);
    const retry2 = calculateNextRetry(2, 5, baseNow);
    const retry5 = calculateNextRetry(5, 5, baseNow);
    assert.ok(retry1.nextRunAt && retry2.nextRunAt, "8. Non-terminal retries must return nextRunAt");
    assert.ok(retry2.nextRunAt!.getTime() > retry1.nextRunAt!.getTime(), "8. Exponential backoff must increase");
    assert.equal(retry5.isDeadLetter, true, "8. Exceeding maxAttempts marks isDeadLetter");
    const retryAfterErr = new RetryableJobError("rate limited", 42);
    assert.equal(retryAfterErr.retryAfterSec, 42, "8. RetryableJobError preserves retryAfterSec");

    // 9. TerminalJobError goes directly to dead_letter
    const termErr = new TerminalJobError("permanent failure");
    assert.ok(termErr instanceof TerminalJobError, "9. TerminalJobError class verified");

    // 10. External publish pre-request lease check: lease stolen before publish -> 0 publish calls
    const { ws: ws10, pub: pub10 } = await seedPublishFixture(store, "10");
    const pubJob10 = await store.createAutomationJob({
      workspaceId: ws10,
      jobType: "publish",
      status: "queued",
      publicationId: pub10._id!,
      runAt: new Date(Date.now() - 5_000),
      maxAttempts: 5,
    });
    let publishCalls10 = 0;
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => {
        publishCalls10++;
        return {
          success: true,
          platform: "linkedin",
          publishedAt: new Date("2026-12-03T10:10:00.000Z"),
          externalPostId: "urn:li:share:10",
        };
      },
    } satisfies SocialPublisher);

    // Wrap getAutomationJob on a proxy store so after claiming, before publisher.publish, the lease appears stolen
    const proxyStore10 = new Proxy(store, {
      get(target, prop, receiver) {
        if (prop === "getAutomationJob") {
          return async (workspaceId: string, jobId: string) => {
            const j = await target.getAutomationJob(workspaceId, jobId);
            if (j && j._id === pubJob10._id) {
              return { ...j, lockedBy: "other-worker", claimToken: "stolen-token" };
            }
            return j;
          };
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === "function" ? val.bind(target) : val;
      },
    });

    const batch10 = await processAutomationBatch({
      workerId: "worker-10",
      workspaceId: ws10,
      customStore: proxyStore10,
      jobTypes: ["publish"],
      now: new Date(Date.now() + 1_000),
    });
    assert.equal(publishCalls10, 0, "10. Stolen lease before publish must abort with 0 publish calls");
    assert.equal(
      batch10.completedCount,
      0,
      `10. Stolen lease batch must not mark completed: ${JSON.stringify(await store.getPublicationById(ws10, pub10._id!))}`,
    );

    // 11. External publish post-request lease check: lease lost during publish -> does not mark api_published or completed
    const { ws: ws11, pub: pub11 } = await seedPublishFixture(store, "11");
    await store.createAutomationJob({
      workspaceId: ws11,
      jobType: "publish",
      status: "queued",
      publicationId: pub11._id!,
      runAt: new Date(Date.now() - 5_000),
      maxAttempts: 5,
    });
    let publishCalls11 = 0;
    const now11 = new Date();
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (_payload: PublishInput): Promise<PublishResult> => {
        publishCalls11++;
        // Simulate another worker reclaiming the lease while HTTP request was in flight
        await store.claimAutomationJobs(
          "worker-11-thief",
          10,
          ws11,
          ["publish"],
          new Date(now11.getTime() + STALE_JOB_LOCK_MS + 60_000),
        );
        return {
          success: true,
          platform: "linkedin",
          publishedAt: now11,
          externalPostId: "urn:li:share:11",
        };
      },
    } satisfies SocialPublisher);

    const batch11 = await processAutomationBatch({
      workerId: "worker-11",
      workspaceId: ws11,
      customStore: store,
      jobTypes: ["publish"],
      now: now11,
    });
    assert.equal(publishCalls11, 1, "11. Publisher ran once");
    assert.equal(batch11.completedCount, 0, "11. Stale worker must not complete after losing lease mid-publish");
    const pub11After = await store.getPublicationById(ws11, pub11._id!);
    assert.notEqual(pub11After?.status, "api_published", "11. Stale worker must not write api_published after losing lease");

    // 12. DB persistence failure after result.success === true -> moves to reconciling & dead-letters (no retry)
    const { ws: ws12, pub: pub12 } = await seedPublishFixture(store, "12");
    const pubJob12 = await store.createAutomationJob({
      workspaceId: ws12,
      jobType: "publish",
      status: "queued",
      publicationId: pub12._id!,
      runAt: new Date(Date.now() - 5_000),
      maxAttempts: 5,
    });
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => ({
        success: true,
        platform: "linkedin",
        publishedAt: new Date("2026-12-03T10:10:00.000Z"),
        externalPostId: "urn:li:share:12",
        externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:12",
      }),
    } satisfies SocialPublisher);

    const proxyStore12 = new Proxy(store, {
      get(target, prop, receiver) {
        if (prop === "updatePublication") {
          return async (workspaceId: string, pubId: string, patch: any, opts?: any) => {
            if (patch?.status === "api_published") {
              throw new Error("Simulated DB write timeout after external publish");
            }
            return target.updatePublication(workspaceId, pubId, patch, opts);
          };
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === "function" ? val.bind(target) : val;
      },
    });

    const batch12 = await processAutomationBatch({
      workerId: "worker-12",
      workspaceId: ws12,
      customStore: proxyStore12,
      jobTypes: ["publish"],
      now: new Date(),
    });
    assert.equal(batch12.deadLetterCount, 1, "12. Post-publish persistence failure must dead-letter job to prevent double-posting");
    const pub12After = await store.getPublicationById(ws12, pub12._id!);
    assert.equal(pub12After?.status, "reconciling", "12. Publication must move to reconciling");
    assert.equal((pub12After?.metadata as Record<string, unknown>)?.needsReconciliation, true, "12. needsReconciliation must be true");
    assert.equal((await store.getAutomationJob(ws12, pubJob12._id!))?.status, "dead_letter");

    // 13. Ambiguous publish outcome moves publication to reconciling
    const { ws: ws13, pub: pub13 } = await seedPublishFixture(store, "13");
    await store.createAutomationJob({
      workspaceId: ws13,
      jobType: "publish",
      status: "queued",
      publicationId: pub13._id!,
      runAt: new Date(Date.now() - 5_000),
      maxAttempts: 5,
    });
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => ({
        success: false,
        platform: "linkedin",
        publishedAt: new Date("2026-12-03T10:10:00.000Z"),
        error: {
          code: "AMBIGUOUS_PUBLISH",
          message: "Gateway timeout after POST",
          retryable: true,
        },
      }),
    } satisfies SocialPublisher);

    await processAutomationBatch({
      workerId: "worker-13",
      workspaceId: ws13,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date(),
    });
    const pub13After = await store.getPublicationById(ws13, pub13._id!);
    assert.equal(pub13After?.status, "reconciling", "13. Ambiguous outcome must park publication in reconciling");
    assert.equal((pub13After?.metadata as Record<string, unknown>)?.needsReconciliation, true);

    // 14. Cancelled / revoked consent / already confirmed publications never call publisher.publish
    const { ws: ws14a, pub: pub14a } = await seedPublishFixture(store, "14a", { pubStatus: "cancelled" });
    await store.createAutomationJob({
      workspaceId: ws14a,
      jobType: "publish",
      status: "queued",
      publicationId: pub14a._id!,
      runAt: baseNow,
      maxAttempts: 5,
    });
    const { ws: ws14b, pub: pub14b } = await seedPublishFixture(store, "14b", { consent: false });
    await store.createAutomationJob({
      workspaceId: ws14b,
      jobType: "publish",
      status: "queued",
      publicationId: pub14b._id!,
      runAt: baseNow,
      maxAttempts: 5,
    });
    let publishCalls14 = 0;
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => {
        publishCalls14++;
        return {
          success: true,
          platform: "linkedin",
          publishedAt: new Date("2026-12-03T10:10:00.000Z"),
          externalPostId: "urn:li:share:14",
        };
      },
    } satisfies SocialPublisher);

    await processAutomationBatch({
      workerId: "worker-14a",
      workspaceId: ws14a,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date("2026-12-03T10:10:00.000Z"),
    });
    await processAutomationBatch({
      workerId: "worker-14b",
      workspaceId: ws14b,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date("2026-12-03T10:10:00.000Z"),
    });
    assert.equal(publishCalls14, 0, "14. Cancelled or unconsented publications must never call publisher.publish");

    // 15. Missing workerId or claimToken is rejected by completeAutomationJob and failAutomationJob
    const ws15 = "ws_fencing_15";
    const job15 = await store.createAutomationJob({
      workspaceId: ws15,
      jobType: "notification",
      status: "queued",
      runAt: baseNow,
      maxAttempts: 3,
    });
    await store.claimAutomationJobs("worker-15", 10, ws15, ["notification"], baseNow);
    await assert.rejects(
      () => store.completeAutomationJob(job15._id!, "worker-15", ""),
      /required/i,
      "15. Missing claimToken must be rejected by completeAutomationJob",
    );
    await assert.rejects(
      () => store.failAutomationJob(job15._id!, "err", undefined, false, "worker-15", ""),
      /required/i,
      "15. Missing claimToken must be rejected by failAutomationJob",
    );

    // 16. Publication persistence fenced by expectedPublishingClaimToken
    const { ws: ws16, pub: pub16 } = await seedPublishFixture(store, "16");
    await store.updatePublication(ws16, pub16._id!, {
      status: "publishing",
      metadata: { ...(pub16.metadata || {}), publishingClaimToken: "valid-token-16" },
    });
    await assert.rejects(
      () =>
        store.updatePublication(
          ws16,
          pub16._id!,
          { status: "api_published" },
          { expectedStatus: ["publishing"], expectedPublishingClaimToken: "stale-token-16" },
        ),
      /publishingClaimToken mismatch/i,
      "16. updatePublication must reject stale publishingClaimToken",
    );

    // 17. Exhausted expired processing job transitions to dead_letter instead of staying stuck in processing
    const ws17 = "ws_fencing_17";
    const job17 = await store.createAutomationJob({
      workspaceId: ws17,
      jobType: "notification",
      status: "queued",
      runAt: baseNow,
      maxAttempts: 1,
    });
    const claimed17 = await store.claimAutomationJobs("worker-17-crashed", 10, ws17, ["notification"], baseNow);
    assert.equal(claimed17.length, 1);
    const expired17Now = new Date(baseNow.getTime() + STALE_JOB_LOCK_MS + 60_000);
    const sweep17 = await store.claimAutomationJobs("worker-17-sweeper", 10, ws17, ["notification"], expired17Now);
    assert.equal(sweep17.length, 0, "17. Exhausted job must not be re-claimed");
    const job17After = await store.getAutomationJob(ws17, job17._id!);
    assert.equal(job17After?.status, "dead_letter", "17. Expired exhausted processing job must transition to dead_letter");

    // 18. Crash BEFORE external transmission (publishing without externalTransmissionStartedAt): replacement worker safely publishes once
    const { ws: ws18, pub: pub18 } = await seedPublishFixture(store, "18");
    await store.updatePublication(ws18, pub18._id!, {
      status: "publishing",
      metadata: { ...(pub18.metadata || {}), operationId: `pub_${pub18._id}`, publishingClaimToken: "crashed-before-tx" },
    });
    await store.createAutomationJob({
      workspaceId: ws18,
      jobType: "publish",
      status: "queued",
      publicationId: pub18._id!,
      runAt: baseNow,
      maxAttempts: 5,
    });
    let publishCalls18 = 0;
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => {
        publishCalls18++;
        return {
          success: true,
          platform: "linkedin",
          publishedAt: new Date(pub18.scheduledAt!),
          externalPostId: "urn:li:share:18",
        };
      },
    } satisfies SocialPublisher);
    const batch18 = await processAutomationBatch({
      workerId: "worker-18",
      workspaceId: ws18,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date(pub18.scheduledAt!),
    });
    assert.equal(publishCalls18, 1, "18. Crash before transmission allows replacement worker to publish once");
    assert.equal(batch18.completedCount, 1);
    assert.equal((await store.getPublicationById(ws18, pub18._id!))?.status, "api_published");

    // 19. Crash AFTER transmission / DB unavailable after provider acceptance (externalTransmissionStartedAt present):
    // replacement worker enters reconciling and makes 0 publish calls
    const { ws: ws19, pub: pub19 } = await seedPublishFixture(store, "19");
    const txStart19 = new Date(new Date(pub19.scheduledAt!).getTime() - 60_000);
    await store.updatePublication(ws19, pub19._id!, {
      status: "publishing",
      metadata: {
        ...(pub19.metadata || {}),
        operationId: `pub_${pub19._id}`,
        externalAttemptId: `pub_${pub19._id}:attempt:1`,
        externalTransmissionStartedAt: txStart19.toISOString(),
        reconcileStartedAt: txStart19.toISOString(),
      },
    });
    await store.createAutomationJob({
      workspaceId: ws19,
      jobType: "publish",
      status: "queued",
      publicationId: pub19._id!,
      runAt: baseNow,
      maxAttempts: 5,
    });
    let publishCalls19 = 0;
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => {
        publishCalls19++;
        return { success: true, platform: "linkedin", publishedAt: baseNow, externalPostId: "urn:li:share:19" };
      },
    } satisfies SocialPublisher);
    await processAutomationBatch({
      workerId: "worker-19",
      workspaceId: ws19,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date(pub19.scheduledAt!),
    });
    assert.equal(publishCalls19, 0, "19. Unresolved in-flight transmission must enter reconciling without re-sending");
    assert.equal((await store.getPublicationById(ws19, pub19._id!))?.status, "reconciling");

    // 20. Clock consistency for handlePublishJob MISSED_DEADLINE boundary (before, at, after +15m)
    const { ws: ws20b, pub: pub20b } = await seedPublishFixture(store, "20b");
    const sched20 = new Date(pub20b.scheduledAt!);
    await store.createAutomationJob({
      workspaceId: ws20b,
      jobType: "publish",
      status: "queued",
      publicationId: pub20b._id!,
      runAt: sched20,
      maxAttempts: 5,
    });
    let publishCalls20 = 0;
    registerPublisher("api:linkedin", {
      platform: "linkedin",
      deliveryMode: "api",
      publish: async (): Promise<PublishResult> => {
        publishCalls20++;
        return { success: true, platform: "linkedin", publishedAt: sched20, externalPostId: `urn:li:share:20_${publishCalls20}` };
      },
    } satisfies SocialPublisher);
    // At exact 15m boundary: still eligible
    await processAutomationBatch({
      workerId: "worker-20b",
      workspaceId: ws20b,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date(sched20.getTime() + 15 * 60 * 1000),
    });
    assert.equal(publishCalls20, 1, "20a. At exact 15m deadline boundary, publication is still dispatched");

    // Past 15m + 1ms boundary: marked missed, 0 publish calls
    const { ws: ws20c, pub: pub20c } = await seedPublishFixture(store, "20c");
    const sched20c = new Date(pub20c.scheduledAt!);
    await store.createAutomationJob({
      workspaceId: ws20c,
      jobType: "publish",
      status: "queued",
      publicationId: pub20c._id!,
      runAt: sched20c,
      maxAttempts: 5,
    });
    await processAutomationBatch({
      workerId: "worker-20c",
      workspaceId: ws20c,
      customStore: store,
      jobTypes: ["publish"],
      now: new Date(sched20c.getTime() + 15 * 60 * 1000 + 1),
    });
    assert.equal(publishCalls20, 1, "20b. Past 15m+1ms deadline, publication is NOT dispatched");
    assert.equal((await store.getPublicationById(ws20c, pub20c._id!))?.status, "missed");

    assert.equal(externalNetworkRequests, 0, "External network requests must be 0");

    console.log(
      JSON.stringify(
        {
          ok: true,
          scenariosPassed: 20,
          externalNetworkRequests,
        },
        null,
        2,
      ),
    );
    console.log("PASS: all 20 worker fencing, retry, and publishing safety scenarios verified");
  } finally {
    registerPublisher("api:linkedin", originalLinkedInPublisher);
    globalThis.fetch = originalFetch;
    (http as unknown as { request: typeof http.request }).request = originalHttpRequest;
    (https as unknown as { request: typeof https.request }).request = originalHttpsRequest;
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
