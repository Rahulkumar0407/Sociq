import type {
  AutomationOperationalStatus,
  IActivity,
  IAgentState,
  IAutomationJob,
  IAutomationStats,
  IFailedAutomationJobSummary,
  IPublication,
  IScheduleSlot,
  ISocialAccount,
  JobType,
} from "@/lib/types";
import { classifyAutomationJobFailure } from "@/lib/automation/failureClassifier";
import { computeNextDiscoverySlot } from "@/lib/trending/service";
import { normalizeWritingPreferences } from "@/lib/db/writingPreferences";
import { computeNextScheduledOccurrences } from "@/lib/publication/scheduleSlots";

const FORTY_EIGHT_HOURS_MS = 48 * 3600 * 1000;
const DISCOVERY_TOLERANCE_MS = 15 * 60 * 1000;

export interface ComputeOperationalStatusParams {
  agentState: IAgentState;
  stats: { queuedJobs: number; processingJobs: number };
  unresolvedFailures: IFailedAutomationJobSummary[];
  linkedInReady?: boolean;
  nextDiscoveryAt?: Date;
  schedulerVerified?: boolean;
  now?: Date;
}

/**
 * Computes the accurate, honest operational status for a workspace's
 * automation engine, distinguishing disabled, running, needs_attention,
 * scheduler_unavailable (>48h stale), delayed (<48h overdue), and scheduled.
 */
function minutesPastTodaySlot(
  now: Date,
  dailyDiscoveryTime: string,
  timeZone: string,
): number {
  const [hStr, mStr] = (dailyDiscoveryTime || "00:00").split(":");
  const targetMins = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const localMins = (get("hour") % 24) * 60 + get("minute");
    return localMins - targetMins;
  } catch {
    return 0;
  }
}

export function computeAutomationOperationalStatus(
  params: ComputeOperationalStatusParams,
): { status: AutomationOperationalStatus; message: string } {
  const {
    agentState,
    stats,
    unresolvedFailures,
    linkedInReady,
    nextDiscoveryAt,
    schedulerVerified,
  } = params;
  const now = params.now ?? new Date();

  if (
    agentState.automationMode === "manual" ||
    (agentState.dailyDiscoveryEnabled === false &&
      agentState.autoPublishEnabled !== true)
  ) {
    return {
      status: "disabled",
      message:
        agentState.automationMode === "manual"
          ? "Automation is paused in manual mode."
          : "Daily discovery and auto-publish are disabled.",
    };
  }

  // Only report "running" when a real active job exists in the queue.
  if (stats.processingJobs > 0) {
    return {
      status: "running",
      message: "Automation is currently running.",
    };
  }

  if (unresolvedFailures.length > 0) {
    const count = unresolvedFailures.length;
    return {
      status: "needs_attention",
      message: `${count} unresolved automation failure${count === 1 ? "" : "s"} need attention.`,
    };
  }

  if (
    agentState.autoPublishEnabled === true &&
    (!agentState.publishingConsent || linkedInReady === false)
  ) {
    return {
      status: "needs_attention",
      message: !agentState.publishingConsent
        ? "Auto-publish is enabled, but publishing consent is required."
        : "Auto-publish is enabled, but LinkedIn is not connected or ready.",
    };
  }

  if (agentState.dailyDiscoveryEnabled !== false) {
    const lastDiscoveryMs = agentState.lastDiscoveryAt
      ? new Date(agentState.lastDiscoveryAt).getTime()
      : 0;
    const lastRunMs = agentState.lastRunAt
      ? new Date(agentState.lastRunAt).getTime()
      : 0;
    const lastActivityMs = Math.max(lastDiscoveryMs, lastRunMs);

    if (lastActivityMs > 0) {
      if (now.getTime() - lastActivityMs > FORTY_EIGHT_HOURS_MS) {
        return {
          status: "scheduler_unavailable",
          message:
            "No recent scheduler execution detected (last run over 48h ago).",
        };
      }
    } else if (agentState.updatedAt) {
      const updatedMs = new Date(agentState.updatedAt).getTime();
      if (now.getTime() - updatedMs > FORTY_EIGHT_HOURS_MS) {
        return {
          status: "scheduler_unavailable",
          message:
            "No recent scheduler execution detected (last run over 48h ago).",
        };
      }
    }
  }

  if (nextDiscoveryAt && nextDiscoveryAt.getTime() <= now.getTime()) {
    const overdueMins = minutesPastTodaySlot(
      now,
      agentState.dailyDiscoveryTime || "00:00",
      agentState.timezone || "Asia/Kolkata",
    );
    if (overdueMins > DISCOVERY_TOLERANCE_MS / 60_000) {
      return {
        status: "delayed",
        message: `Daily discovery is overdue (${overdueMins}m past today's ${agentState.dailyDiscoveryTime || "00:00"} slot).`,
      };
    }
  }

  if (schedulerVerified === false) {
    return {
      status: "scheduled",
      message:
        "Scheduler health unverified (no execution history yet). Waiting for next scheduled run.",
    };
  }

  return {
    status: "scheduled",
    message: "Scheduled and waiting for next run.",
  };
}

export function buildAutomationStatsSummary(params: {
  agentState: IAgentState;
  jobs: IAutomationJob[];
  publications: IPublication[];
  socialAccounts: ISocialAccount[];
  activities: IActivity[];
  scheduleSlots?: IScheduleSlot[];
  now?: Date;
}): IAutomationStats {
  const { agentState, jobs, publications, socialAccounts, activities, scheduleSlots } = params;
  const now = params.now ?? new Date();

  const counts = {
    queued: 0,
    processing: 0,
    completed: 0,
    failed: 0,
    dead_letter: 0,
  };

  const latestCompletedByType = new Map<JobType, number>();
  let lastAttemptedDiscoveryMs = 0;
  for (const j of jobs) {
    if (j.status in counts) {
      counts[j.status as keyof typeof counts]++;
    }
    if (j.jobType === "autonomous_cycle") {
      const attemptTs = new Date(
        j.startedAt ?? j.failedAt ?? j.completedAt ?? j.updatedAt ?? j.createdAt ?? 0,
      ).getTime();
      if (attemptTs > lastAttemptedDiscoveryMs) lastAttemptedDiscoveryMs = attemptTs;
    }
    if (j.status === "completed") {
      const ts = new Date(
        j.completedAt ?? j.updatedAt ?? j.createdAt ?? 0,
      ).getTime();
      const prev = latestCompletedByType.get(j.jobType) ?? 0;
      if (ts > prev) latestCompletedByType.set(j.jobType, ts);
    }
  }
  const lastAttemptedDiscoveryAt =
    lastAttemptedDiscoveryMs > 0 ? new Date(lastAttemptedDiscoveryMs) : undefined;

  const acknowledgedIds = new Set<string>();
  for (const act of activities) {
    if ((act.event as string) !== "automation_failure_acknowledged") continue;
    const rawIds = (act.metadata as Record<string, unknown> | undefined)?.jobIds;
    if (Array.isArray(rawIds)) {
      for (const id of rawIds) {
        if (typeof id === "string" && id.trim()) acknowledgedIds.add(id);
      }
    }
  }

  const pubById = new Map<string, IPublication>();
  let nextPublicationAt: Date | undefined;
  for (const pub of publications) {
    if (pub._id) pubById.set(pub._id, pub);
    if (pub.status === "scheduled" && pub.scheduledAt) {
      const sched = new Date(pub.scheduledAt);
      if (
        sched.getTime() > now.getTime() &&
        (!nextPublicationAt || sched.getTime() < nextPublicationAt.getTime())
      ) {
        nextPublicationAt = sched;
      }
    }
  }

  const failedJobs = jobs
    .filter((j) => j.status === "failed" || j.status === "dead_letter")
    .sort((a, b) => {
      const ta = new Date(a.failedAt ?? a.updatedAt ?? a.createdAt ?? 0).getTime();
      const tb = new Date(b.failedAt ?? b.updatedAt ?? b.createdAt ?? 0).getTime();
      return tb - ta;
    });

  const classifiedFailures = failedJobs.map((job) => {
    const jobTs = new Date(
      job.failedAt ?? job.updatedAt ?? job.createdAt ?? 0,
    ).getTime();
    const latestCompleted = latestCompletedByType.get(job.jobType) ?? 0;
    const newerCompletedSameType = latestCompleted > jobTs;
    const linkedPublication = job.publicationId
      ? pubById.get(job.publicationId) ?? null
      : null;
    return classifyAutomationJobFailure(
      job,
      linkedPublication,
      acknowledgedIds,
      newerCompletedSameType,
    );
  });

  const unresolvedFailures = classifiedFailures.filter((f) => !f.resolved);
  const recentFailures = classifiedFailures.slice(0, 20);

  const linkedInReady = socialAccounts.some(
    (a) =>
      a.platform === "linkedin" &&
      a.status === "connected" &&
      a.hasApiAuth !== false,
  );

  const dailyDiscoveryTime = agentState.dailyDiscoveryTime || "00:00";
  const timezone = agentState.timezone || "Asia/Kolkata";
  const dailyDiscoveryEnabled = agentState.dailyDiscoveryEnabled ?? true;
  const activeMode = agentState.automationMode || "autonomous";

  const nextDiscoveryAt =
    dailyDiscoveryEnabled !== false && activeMode !== "manual"
      ? computeNextDiscoverySlot(
          now,
          dailyDiscoveryTime,
          timezone,
          agentState.lastDiscoveryAt,
        )
      : undefined;

  const schedulerVerified = Boolean(
    agentState.lastRunAt ||
      agentState.lastDiscoveryAt ||
      counts.completed > 0 ||
      counts.failed > 0 ||
      counts.dead_letter > 0,
  );

  const { status: operationalStatus, message: operationalMessage } =
    computeAutomationOperationalStatus({
      agentState,
      stats: {
        queuedJobs: counts.queued,
        processingJobs: counts.processing,
      },
      unresolvedFailures,
      linkedInReady,
      nextDiscoveryAt,
      schedulerVerified,
      now,
    });

  const postingTimes =
    agentState.postingTimes && agentState.postingTimes.length > 0
      ? agentState.postingTimes
      : scheduleSlots && scheduleSlots.some((s) => s.enabled)
        ? scheduleSlots.filter((s) => s.enabled).map((s) => s.localTime).sort()
        : [agentState.postingTime || "09:00"];
  const postingFrequency = agentState.postingFrequency || "daily";
  const effectiveSlots: IScheduleSlot[] =
    scheduleSlots && scheduleSlots.length > 0
      ? scheduleSlots
      : postingTimes.map((localTime) => ({
          _id: `virtual_${localTime}`,
          workspaceId: agentState.workspaceId,
          localTime,
          enabled: activeMode === "autonomous" && agentState.autoPublishEnabled === true,
          frequency: postingFrequency,
          preparationLeadMinutes: 30,
          revision: 1,
        }));
  const nextScheduledOccurrences = computeNextScheduledOccurrences({
    slots: effectiveSlots,
    timezone,
    frequency: postingFrequency,
    now,
  });

  return {
    activeMode,
    dailyDiscoveryEnabled,
    dailyDiscoveryTime,
    autoPublishEnabled: agentState.autoPublishEnabled ?? false,
    publishingConsent: agentState.publishingConsent ?? false,
    allowRejectedIdeas: agentState.allowRejectedIdeas ?? false,
    postingTime: postingTimes[0] || agentState.postingTime || "09:00",
    postingTimes,
    writingPreferences: normalizeWritingPreferences(agentState.writingPreferences),
    scheduleSlots: effectiveSlots,
    nextScheduledOccurrences,
    timezone,
    postingFrequency,
    lastRunAt: agentState.lastRunAt,
    lastDiscoveryAt: agentState.lastDiscoveryAt,
    lastAttemptedDiscoveryAt,
    lastPublicationAt: agentState.lastPublicationAt,
    schedulerVerified,
    nextRunAt: agentState.nextAutomationRunAt,
    nextDiscoveryAt,
    nextPublicationAt,
    operationalStatus,
    operationalMessage,
    queuedJobs: counts.queued,
    processingJobs: counts.processing,
    completedJobs: counts.completed,
    failedJobs: counts.failed,
    deadLetterJobs: counts.dead_letter,
    unresolvedFailureCount: unresolvedFailures.length,
    recentFailures,
  };
}
