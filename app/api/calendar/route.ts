import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { computeNextScheduledOccurrences } from "@/lib/publication/scheduleSlots";
import type {
  IContent,
  IPublication,
  IScheduledSlotOccurrence,
  ITopic,
  OccurrenceOrigin,
  OccurrenceStatus,
  SocialPlatform,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export type CalendarStatus =
  | "planned"
  | "preparing"
  | "awaiting_approval"
  | "scheduled"
  | "publishing"
  | "published"
  | "needs_reconciliation"
  | "failed"
  | "cancelled"
  | "skipped"
  | "missed";

function mapPublicationToCalendarStatus(pub: IPublication): CalendarStatus {
  switch (pub.status) {
    case "published":
    case "api_published":
    case "user_published":
      return "published";
    case "publishing":
      return "publishing";
    case "reconciling":
      return "needs_reconciliation";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "missed":
      return "missed";
    case "scheduled":
    case "queued":
    case "ready_to_publish":
      return "scheduled";
    case "draft":
    case "approved":
    default:
      return "awaiting_approval";
  }
}

function mapOccurrenceStatus(
  occStatus: OccurrenceStatus,
  pub?: IPublication,
  content?: IContent,
): CalendarStatus {
  if (pub) return mapPublicationToCalendarStatus(pub);
  if (content && (content.status === "needs-review" || content.status === "draft")) {
    return "awaiting_approval";
  }
  if (occStatus === "needs_attention") return "needs_reconciliation";
  return occStatus as CalendarStatus;
}

function formatLocalDateInZone(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(instant);
  } catch {
    return instant.toISOString().slice(0, 10);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const { searchParams } = new URL(req.url);
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const statusParam = searchParams.get("status");
    const originParam = searchParams.get("origin");
    const platformParam = searchParams.get("platform") as SocialPlatform | null;

    const fromDate = fromParam ? new Date(fromParam) : undefined;
    const toDate = toParam ? new Date(toParam) : undefined;

    const store = await ensureStore();
    await store.init();

    const [agentState, slots, occurrences, publications, contents, topics] =
      await Promise.all([
        store.getAgentState(workspaceId),
        store.listScheduleSlots(workspaceId),
        store.listSlotOccurrences(workspaceId, {
          from: fromDate && !isNaN(fromDate.getTime()) ? fromDate : undefined,
          to: toDate && !isNaN(toDate.getTime()) ? toDate : undefined,
        }),
        store.listPublications(workspaceId, { limit: 300 }),
        store.listContents(workspaceId, { limit: 300 }),
        store.getTopics(workspaceId, { limit: 400 }),
      ]);

    const topicById = new Map<string, ITopic>();
    for (const t of topics) {
      if (t._id) topicById.set(t._id, t);
    }
    const pubById = new Map<string, IPublication>();
    const pubByOccurrenceId = new Map<string, IPublication>();
    for (const p of publications) {
      if (p._id) pubById.set(p._id, p);
      if (p.occurrenceId) pubByOccurrenceId.set(p.occurrenceId, p);
    }
    const contentById = new Map<string, IContent>();
    const contentByOccurrenceId = new Map<string, IContent>();
    for (const c of contents) {
      if (c._id) contentById.set(c._id, c);
      if (c.occurrenceId) contentByOccurrenceId.set(c.occurrenceId, c);
    }

    const tz = agentState.timezone || "Asia/Kolkata";
    const postingFrequency = agentState.postingFrequency || "daily";
    const postingTimes =
      agentState.postingTimes && agentState.postingTimes.length > 0
        ? agentState.postingTimes
        : [agentState.postingTime || "09:00"];

    const linkedPubIds = new Set<string>();
    const linkedContentIds = new Set<string>();

    const extractValidationDetails = (content?: IContent, pub?: IPublication, occ?: IScheduledSlotOccurrence) => {
      const cMeta = (content?.metadata ?? {}) as Record<string, unknown>;
      const pMeta = (pub?.metadata ?? {}) as Record<string, unknown>;
      const finalValidation = cMeta.finalValidation as Record<string, unknown> | undefined;
      const issues = Array.isArray(finalValidation?.issues) ? finalValidation.issues : [];
      const blockedReason =
        typeof cMeta.blockedReason === "string" ? cMeta.blockedReason : undefined;
      const blockingCodes = Array.isArray(cMeta.blockingCodes)
        ? (cMeta.blockingCodes as string[])
        : undefined;
      const errorMessage =
        pub?.errorMessage ??
        occ?.errorMessage ??
        (typeof pMeta.lastError === "string" ? pMeta.lastError : undefined) ??
        blockedReason ??
        null;
      return {
        errorMessage,
        blockedReason,
        blockingCodes,
        validationErrors: issues,
      };
    };

    const items: Array<Record<string, unknown>> = [];

    for (const occ of occurrences) {
      const pub =
        (occ.publicationId ? pubById.get(occ.publicationId) : undefined) ??
        pubByOccurrenceId.get(occ._id);
      const content =
        (pub?.contentId ? contentById.get(pub.contentId) : undefined) ??
        contentByOccurrenceId.get(occ._id);
      const topic = occ.ideaId ? topicById.get(occ.ideaId) : undefined;

      if (pub?._id) linkedPubIds.add(pub._id);
      if (content?._id) linkedContentIds.add(content._id);

      const status = mapOccurrenceStatus(occ.status, pub, content);
      const origin: OccurrenceOrigin = occ.origin || "autonomous";
      const platform: SocialPlatform = pub?.platform || occ.platform || "linkedin";
      const scheduledAt = pub?.scheduledAt
        ? new Date(pub.scheduledAt)
        : new Date(occ.scheduledAt);
      const itemTz = pub?.timezone || occ.timezone || tz;
      const pMeta = (pub?.metadata ?? {}) as Record<string, unknown>;
      const title =
        (typeof pMeta.title === "string" && pMeta.title.trim()) ||
        content?.title ||
        topic?.title ||
        occ.title ||
        "Scheduled Post";

      const validation = extractValidationDetails(content, pub, occ);

      items.push({
        id: occ._id,
        occurrenceId: occ._id,
        slotId: occ.slotId ?? null,
        localDate: occ.localDate || formatLocalDateInZone(scheduledAt, itemTz),
        scheduledAt: scheduledAt.toISOString(),
        preparationAt: occ.preparationAt ? new Date(occ.preparationAt).toISOString() : null,
        timezone: itemTz,
        platform,
        status,
        origin,
        title,
        ideaId: occ.ideaId ?? null,
        topicTitle: topic?.title ?? null,
        topicUrl: topic?.url ?? null,
        contentId: content?._id ?? pub?.contentId ?? null,
        contentVariantId: pub?.contentVariantId ?? null,
        publicationId: pub?._id ?? occ.publicationId ?? null,
        deliveryMode: pub?.deliveryMode ?? null,
        externalPostId: pub?.externalPostId ?? null,
        externalUrl: pub?.externalUrl ?? null,
        publishedAt: pub?.publishedAt ? new Date(pub.publishedAt).toISOString() : null,
        cancelledAt: pub?.cancelledAt
          ? new Date(pub.cancelledAt).toISOString()
          : occ.cancelledAt
            ? new Date(occ.cancelledAt).toISOString()
            : null,
        authorizeGeneration: occ.authorizeGeneration ?? false,
        authorizeAutoPublish: occ.authorizeAutoPublish ?? false,
        writingPreferencesOverride: occ.writingPreferencesOverride ?? null,
        textPreview:
          (typeof pMeta.customEditedText === "string" && pMeta.customEditedText.slice(0, 280)) ||
          (typeof pMeta.content === "string" && pMeta.content.slice(0, 280)) ||
          (content?.canonicalText ? content.canonicalText.slice(0, 280) : null),
        ...validation,
      });
    }

    // Include standalone publications (not linked to an occurrence)
    for (const pub of publications) {
      if (pub._id && linkedPubIds.has(pub._id)) continue;
      const scheduledAt = pub.scheduledAt
        ? new Date(pub.scheduledAt)
        : pub.publishedAt
          ? new Date(pub.publishedAt)
          : pub.createdAt
            ? new Date(pub.createdAt)
            : new Date();
      if (fromDate && !isNaN(fromDate.getTime()) && scheduledAt.getTime() < fromDate.getTime()) {
        continue;
      }
      if (toDate && !isNaN(toDate.getTime()) && scheduledAt.getTime() > toDate.getTime()) {
        continue;
      }

      const content = pub.contentId ? contentById.get(pub.contentId) : undefined;
      if (content?._id) linkedContentIds.add(content._id);

      const pMeta = (pub.metadata ?? {}) as Record<string, unknown>;
      const source = pMeta.source;
      const origin: OccurrenceOrigin =
        source === "autopilot"
          ? "autonomous"
          : source === "user_selected"
            ? "user_selected"
            : "manual";
      const status = mapPublicationToCalendarStatus(pub);
      const itemTz = pub.timezone || tz;
      const title =
        (typeof pMeta.title === "string" && pMeta.title.trim()) ||
        content?.title ||
        "Manual Post";
      const validation = extractValidationDetails(content, pub, undefined);

      items.push({
        id: `pub_${pub._id}`,
        occurrenceId: pub.occurrenceId ?? null,
        slotId: null,
        localDate: formatLocalDateInZone(scheduledAt, itemTz),
        scheduledAt: scheduledAt.toISOString(),
        preparationAt: null,
        timezone: itemTz,
        platform: pub.platform || "linkedin",
        status,
        origin,
        title,
        ideaId: null,
        topicTitle: null,
        topicUrl: null,
        contentId: content?._id ?? pub.contentId ?? null,
        contentVariantId: pub.contentVariantId ?? null,
        publicationId: pub._id ?? null,
        deliveryMode: pub.deliveryMode ?? null,
        externalPostId: pub.externalPostId ?? null,
        externalUrl: pub.externalUrl ?? null,
        publishedAt: pub.publishedAt ? new Date(pub.publishedAt).toISOString() : null,
        cancelledAt: pub.cancelledAt ? new Date(pub.cancelledAt).toISOString() : null,
        authorizeGeneration: false,
        authorizeAutoPublish: pub.deliveryMode === "api",
        writingPreferencesOverride:
          (pMeta.writingPreferences as Record<string, unknown> | undefined) ?? null,
        textPreview:
          (typeof pMeta.customEditedText === "string" && pMeta.customEditedText.slice(0, 280)) ||
          (typeof pMeta.content === "string" && pMeta.content.slice(0, 280)) ||
          (content?.canonicalText ? content.canonicalText.slice(0, 280) : null),
        ...validation,
      });
    }

    // Apply optional filters
    let filteredItems = items;
    if (statusParam) {
      const allowed = new Set(statusParam.split(",").map((s) => s.trim()));
      filteredItems = filteredItems.filter((i) => allowed.has(String(i.status)));
    }
    if (originParam) {
      const allowed = new Set(originParam.split(",").map((s) => s.trim()));
      filteredItems = filteredItems.filter((i) => allowed.has(String(i.origin)));
    }
    if (platformParam) {
      filteredItems = filteredItems.filter((i) => i.platform === platformParam);
    }

    filteredItems.sort(
      (a, b) =>
        new Date(String(a.scheduledAt)).getTime() -
        new Date(String(b.scheduledAt)).getTime(),
    );

    // Unscheduled drafts / needs-review contents
    const drafts = contents
      .filter((c) => c._id && !linkedContentIds.has(c._id))
      .map((c) => {
        const validation = extractValidationDetails(c, undefined, undefined);
        return {
          contentId: c._id,
          title: c.title || "Untitled Draft",
          status: c.status,
          canonicalText: c.canonicalText,
          createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : null,
          ...validation,
        };
      });

    const nextScheduledOccurrences = computeNextScheduledOccurrences({
      slots,
      timezone: tz,
      frequency: postingFrequency,
    });

    return Response.json({
      success: true,
      count: filteredItems.length,
      items: filteredItems,
      drafts,
      slots,
      nextScheduledOccurrences,
      timezone: tz,
      postingFrequency,
      postingTimes,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
