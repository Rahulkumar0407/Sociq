import {
  type CycleResult,
  type IActivity,
  type ITopic,
} from "@/lib/types";
import { ensureStore } from "@/lib/db/connect";
import { discoverTopics } from "@/lib/agent/discovery";
import { isDuplicateTopic, saveDiscoveredTopic } from "@/lib/agent/memory";
import { evaluateTopic } from "@/lib/agent/judge";
import { checkPublishingCadence } from "@/lib/agent/cadence";
import { performDeepResearch } from "@/lib/agent/research";
import { generatePost } from "@/lib/agent/writer";
import { validatePost } from "@/lib/agent/validator";

const STALE_LOCK_MS = 5 * 60 * 1000;
const MAX_EVALUATED_PER_CYCLE = 20;

async function logActivity(
  workspaceId: string,
  activity: Omit<IActivity, "timestamp" | "workspaceId">,
): Promise<void> {
  const store = await ensureStore();
  await store.saveActivity(workspaceId, {
    workspaceId,
    timestamp: new Date(),
    ...activity,
  });
}

async function publishTopic(
  workspaceId: string,
  topic: ITopic,
  totalScore: number,
  breakdown: ITopic["scoreBreakdown"],
): Promise<string | undefined> {
  const store = await ensureStore();
  const research = await performDeepResearch(topic);
  await logActivity(workspaceId, {
    event: "research_completed",
    topicTitle: topic.title,
  });

  const draft = await generatePost(topic, research);
  await logActivity(workspaceId, {
    event: "post_generated",
    topicTitle: topic.title,
  });

  const validation = validatePost(draft);
  if (!validation.isValid) {
    await store.updateTopic(workspaceId, topic._id!, {
      status: "REJECTED",
      rejectionReason: `Validation failed: ${validation.error}`,
    });
    const state = await store.getAgentState(workspaceId);
    await store.updateAgentState(workspaceId, {
      topicsRejected: state.topicsRejected + 1,
    });
    await logActivity(workspaceId, {
      event: "validation_failed",
      topicTitle: topic.title,
      reason: validation.error,
    });
    return undefined;
  }

  const post = await store.savePost(workspaceId, {
    workspaceId,
    topicId: topic._id!,
    title: draft.title ?? topic.title,
    content: draft.content ?? "",
    summary: draft.summary ?? "",
    whySelected: draft.whySelected ?? "",
    whyNow: draft.whyNow ?? "",
    sources: draft.sources ?? [topic.url],
    editorialScore: totalScore,
    scoreBreakdown: breakdown ?? {
      technicalSignificance: 0,
      novelty: 0,
      practicalImpact: 0,
      personaAlignment: 0,
      sourceQuality: 0,
    },
    persona: "Byte",
    keyTakeaways: draft.keyTakeaways ?? [],
    publishedAt: new Date(),
  });
  await store.updateTopic(workspaceId, topic._id!, {
    status: "PUBLISHED",
    publishedAt: new Date(),
  });
  const state = await store.getAgentState(workspaceId);
  await store.updateAgentState(workspaceId, {
    postsPublished: state.postsPublished + 1,
    lastPublicationAt: new Date(),
  });
  await logActivity(workspaceId, {
    event: "post_published",
    topicTitle: topic.title,
    postId: post._id,
    score: totalScore,
  });
  return post._id;
}

/**
 * Run a single autonomous discovery→judge→publish cycle for ONE workspace.
 *
 * A workspace_id is always required and explicit. This function never operates
 * across workspaces implicitly. Persistence goes through the resolved storage
 * backend (Supabase in production via the privileged client for background
 * runs), always scoped to `workspaceId`.
 */
export async function runAutonomousCycle(
  workspaceId: string,
): Promise<CycleResult> {
  if (!workspaceId?.trim()) {
    throw new Error("runAutonomousCycle requires an explicit workspaceId.");
  }
  const start = Date.now();
  const cycleId = `cycle_${Date.now()}`;
  const store = await ensureStore();
  await store.init();

  const current = await store.getAgentState(workspaceId);
  const lastUpdate = current.updatedAt ? new Date(current.updatedAt).getTime() : 0;
  const lockFresh = current.isProcessing && Date.now() - lastUpdate < STALE_LOCK_MS;
  if (lockFresh) {
    return {
      success: false,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: 0,
      duplicatesCount: 0,
      evaluatedCount: 0,
      acceptedCount: 0,
      status: "skipped",
      message: "Cycle already in progress",
    };
  }

  await store.updateAgentState(workspaceId, {
    isProcessing: true,
    lastRunAt: new Date(),
  });

  const summary = {
    discoveredCount: 0,
    duplicatesCount: 0,
    evaluatedCount: 0,
    acceptedCount: 0,
    publishedPostId: undefined as string | undefined,
  };

  try {
    const items = await discoverTopics();
    await logActivity(workspaceId, {
      event: "discovery_started",
      metadata: { count: items.length, cycleId },
    });

    let evaluatedThisCycle = 0;

    for (const item of items) {
      const dup = await isDuplicateTopic(workspaceId, item);
      if (dup.isDuplicate) {
        summary.duplicatesCount++;
        await store.updateAgentState(workspaceId, {
          duplicatesAvoided:
            (await store.getAgentState(workspaceId)).duplicatesAvoided + 1,
        });
        await logActivity(workspaceId, {
          event: "duplicate_detected",
          topicTitle: item.title,
          topicUrl: item.url,
          reason: dup.reason,
        });
        continue;
      }

      const topic = await saveDiscoveredTopic(workspaceId, item, "DISCOVERED");
      summary.discoveredCount++;
      await store.updateAgentState(workspaceId, {
        topicsDiscovered:
          (await store.getAgentState(workspaceId)).topicsDiscovered + 1,
      });
      await logActivity(workspaceId, {
        event: "topic_discovered",
        topicTitle: topic.title,
        topicUrl: topic.url,
      });

      if (evaluatedThisCycle >= MAX_EVALUATED_PER_CYCLE) continue;

      const { score, decision, rationale } = await evaluateTopic(topic);
      summary.evaluatedCount++;
      evaluatedThisCycle++;

      const breakdown = {
        technicalSignificance: score.technicalSignificance,
        novelty: score.novelty,
        practicalImpact: score.practicalImpact,
        personaAlignment: score.personaAlignment,
        sourceQuality: score.sourceQuality,
      };

      await store.updateTopic(workspaceId, topic._id!, {
        status: decision === "REJECT" ? "REJECTED" : "EVALUATED",
        editorialScore: score.totalScore,
        scoreBreakdown: breakdown,
        rejectionReason: decision === "REJECT" ? rationale : undefined,
        acceptanceReason: decision === "ACCEPT" ? rationale : undefined,
      });
      await logActivity(workspaceId, {
        event: "topic_evaluated",
        topicTitle: topic.title,
        score: score.totalScore,
      });

      if (decision === "REJECT") {
        await store.updateAgentState(workspaceId, {
          topicsRejected:
            (await store.getAgentState(workspaceId)).topicsRejected + 1,
        });
        await logActivity(workspaceId, {
          event: "topic_rejected",
          topicTitle: topic.title,
          topicUrl: topic.url,
          score: score.totalScore,
          reason: rationale,
        });
        continue;
      }

      summary.acceptedCount++;
      await logActivity(workspaceId, {
        event: "topic_accepted",
        topicTitle: topic.title,
        topicUrl: topic.url,
        score: score.totalScore,
      });

      const cadence = await checkPublishingCadence(workspaceId);
      if (!cadence.canPublish) {
        await store.updateTopic(workspaceId, topic._id!, {
          status: "QUEUED",
        });
        await store.updateAgentState(workspaceId, {
          topicsQueued:
            (await store.getAgentState(workspaceId)).topicsQueued + 1,
        });
        await logActivity(workspaceId, {
          event: "cadence_deferred",
          topicTitle: topic.title,
          reason: cadence.reason,
        });
        continue;
      }

      const pid = await publishTopic(workspaceId, topic, score.totalScore, breakdown);
      if (pid) summary.publishedPostId = pid;
    }

    // Drain accepted-but-deferred (QUEUED) topics as cadence allows.
    const queued = (
      await store.getTopics(workspaceId, { status: "QUEUED" })
    ).sort(
      (a, b) => +new Date(a.discoveredAt) - +new Date(b.discoveredAt),
    );
    for (const q of queued) {
      const cadence = await checkPublishingCadence(workspaceId);
      if (!cadence.canPublish) {
        await logActivity(workspaceId, {
          event: "cadence_deferred",
          topicTitle: q.title,
          reason: cadence.reason,
        });
        break;
      }
      const qScore = q.editorialScore ?? 0;
      const qBreakdown = q.scoreBreakdown ?? {
        technicalSignificance: 0,
        novelty: 0,
        practicalImpact: 0,
        personaAlignment: 0,
        sourceQuality: 0,
      };
      const pid = await publishTopic(workspaceId, q, qScore, qBreakdown);
      if (pid) summary.publishedPostId = pid;
    }

    await logActivity(workspaceId, {
      event: "cycle_completed",
      metadata: { ...summary, cycleId },
    });

    return {
      success: true,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: summary.discoveredCount,
      duplicatesCount: summary.duplicatesCount,
      evaluatedCount: summary.evaluatedCount,
      acceptedCount: summary.acceptedCount,
      publishedPostId: summary.publishedPostId,
      status: "completed",
    };
  } catch (err) {
    const message = (err as Error).message;
    await logActivity(workspaceId, { event: "error", reason: message });
    return {
      success: false,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: summary.discoveredCount,
      duplicatesCount: summary.duplicatesCount,
      evaluatedCount: summary.evaluatedCount,
      acceptedCount: summary.acceptedCount,
      status: "error",
      message,
    };
  } finally {
    await store.updateAgentState(workspaceId, {
      isProcessing: false,
      lastDiscoveryAt: new Date(),
    });
  }
}

/**
 * Deliberate orchestration: run the autonomous cycle for EVERY workspace, one
 * at a time, each with an explicit workspace_id. This is the only sanctioned
 * way to run "for all workspaces" — there is never an implicit cross-tenant run.
 */
export async function runAutonomousCycleForAllWorkspaces(): Promise<
  Array<{ workspaceId: string; result: CycleResult }>
> {
  const store = await ensureStore();
  await store.init();
  const workspaces = await store.listWorkspaces();
  const results: Array<{ workspaceId: string; result: CycleResult }> = [];
  for (const workspace of workspaces) {
    const result = await runAutonomousCycle(workspace._id!);
    results.push({ workspaceId: workspace._id!, result });
  }
  return results;
}
