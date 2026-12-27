import { ensureStore } from "@/lib/db/connect";
import { computeNextPostingSlot } from "@/lib/agent/pipeline";
import type { IAgentState } from "@/lib/types";

const PREP_BUFFER_MS = 30 * 60 * 1000;

export interface RecomputeResult {
  value: Date | null;
  revision: number;
}

/**
 * Centralized recomputation of agent_state.next_preparation_at.
 * Returns both the computed value and the revision it was computed against.
 */
export async function recomputeNextPreparationAt(
  workspaceId: string,
  now: Date = new Date(),
  customStore?: any,
): Promise<RecomputeResult> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  let agentState: IAgentState;
  try {
    agentState = await store.getAgentState(workspaceId);
  } catch {
    return { value: null, revision: 0 };
  }

  const revision = agentState.preparationRevision ?? 0;

  if (agentState.automationMode !== "autonomous") return { value: null, revision };
  if (agentState.autoPublishEnabled !== true || agentState.publishingConsent !== true) return { value: null, revision };

  if (agentState.aiProviderBlocked === true && agentState.aiProviderBlockUntil) {
    if (now.getTime() < new Date(agentState.aiProviderBlockUntil).getTime()) return { value: null, revision };
  }

  const tz = agentState.timezone || "Asia/Kolkata";
  const times = agentState.postingTimes && agentState.postingTimes.length
    ? agentState.postingTimes
    : [agentState.postingTime || "09:00"];
  const freq = agentState.postingFrequency || "daily";

  let slots;
  try {
    slots = await store.ensureScheduleSlots(workspaceId, times);
  } catch {
    return { value: null, revision };
  }

  let pubs: any[] = [];
  try {
    pubs = await store.listPublications(workspaceId, { platform: "linkedin" });
  } catch {
    pubs = [];
  }

  let earliest: number | null = null;
  for (const slotRow of slots) {
    if (!slotRow.enabled) continue;
    const postingTime = slotRow.localTime;
    const slot = computeNextPostingSlot(now, postingTime, tz, freq);

    const eligible = pubs.some((p: any) => {
      if (!["scheduled", "queued", "ready_to_publish"].includes(p.status)) return false;
      if (!p.scheduledAt) return false;
      return Math.abs(new Date(p.scheduledAt).getTime() - slot.getTime()) <= 5 * 60 * 1000;
    });
    if (eligible) continue;

    const prepStart = slot.getTime() - PREP_BUFFER_MS;
    if (earliest === null || prepStart < earliest) {
      earliest = prepStart;
    }
  }

  if (earliest === null) return { value: null, revision };
  return { value: new Date(earliest), revision };
}

/**
 * Persist recomputed value + revision atomically via conditional update.
 * Only persists if preparation_revision hasn't changed since recompute started.
 */
export async function persistNextPreparationAt(
  workspaceId: string,
  value: Date | null,
  revision: number,
  customStore?: any,
): Promise<boolean> {
  const store = customStore ?? (await ensureStore());
  await store.init();
  try {
    // Atomic CAS via database function (not application-level re-read).
    return await store.persistPreparationCAS(workspaceId, value, revision);
  } catch {
    return false;
  }
}

export async function refreshNextPreparationAt(
  workspaceId: string,
  now: Date = new Date(),
  customStore?: any,
): Promise<void> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  const before = await store.getAgentState(workspaceId).catch(() => null);
  const beforeRevision = before?.preparationRevision ?? 0;

  const result = await recomputeNextPreparationAt(workspaceId, now, store);

  const after = await store.getAgentState(workspaceId).catch(() => null);
  const afterRevision = after?.preparationRevision ?? 0;

  // If revision changed during recompute (concurrent mutation), skip persist.
  if (afterRevision !== beforeRevision) {
    return;
  }

  await persistNextPreparationAt(workspaceId, result.value, result.revision, store);
}