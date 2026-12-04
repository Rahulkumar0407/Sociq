import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import {
  BLOCKED_CONTENT_CODE,
  blockedContentMessage,
  isContentBlocked,
} from "@/lib/content/blocked";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { canManagePublications } from "@/lib/publication/permissions";
import { getPublisher } from "@/lib/publishing/registry";
import { assessLinkedInPublishingReadiness } from "@/lib/social/linkedin/readiness";
import { isLinkedInConfigured } from "@/lib/social/oauth/linkedin";
import { canDecryptSecret } from "@/lib/security/encryption";
import { randomUUID } from "node:crypto";
import { sha256Text } from "@/lib/generation/provenance";
import { enqueueAutomationJob } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import type { IContentIdea, ISocialAccount, ITopic } from "@/lib/types";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";

export const dynamic = "force-dynamic";

/**
 * IMMEDIATE PUBLISH TRIGGER
 *
 * Audited and hardened endpoint:
 * 1. Authenticates current user and enforces strict tenant workspace isolation.
 * 2. Reloads canonical publication, variant, content, and account from server store.
 * 3. Enforces full generation provenance, content quality, and trend-evidence gates
 *    BEFORE mutating any publication state.
 * 4. Strictly rejects deterministic template fallback content (leaves publication unchanged).
 * 5. Enforces concurrency and idempotency guards against double clicks and retries.
 */
export async function POST(
  _req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
  opts?: { testWorkspaceId?: string; testStore?: any },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json(
        { success: false, error: "Publication ID is required.", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }

    let workspaceId: string;
    if (opts?.testWorkspaceId) {
      workspaceId = opts.testWorkspaceId;
    } else {
      const { workspace, membership } = await getAuthenticatedContext();
      // Publishing now posts to the connected account immediately, so it is
      // strictly an editor-level action. The `testWorkspaceId` seam above is
      // internal to offline tests and is never reachable over HTTP.
      if (!canManagePublications(membership.role)) {
        return forbiddenResponse(
          "Editor access is required to manage publications.",
        );
      }
      workspaceId = workspace._id ?? "";
    }
    if (!workspaceId) {
      return forbiddenResponse();
    }

    const store = opts?.testStore ?? (await ensureStore());
    if (typeof store.init === "function") {
      await store.init();
    }

    // 1. Reload canonical publication strictly within active workspace context
    const existing = await store.getPublicationById(workspaceId, id);
    if (!existing) {
      return Response.json(
        {
          success: false,
          error: "Publication not found in active workspace.",
          code: "NOT_FOUND",
        },
        { status: 404 },
      );
    }
    if (existing.workspaceId !== workspaceId) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace.", code: "NOT_FOUND" },
        { status: 404 },
      );
    }

    // Controlled platform gate: an inactive/unsupported publication can never
    // reach a publisher or mutate its state through Publish Now. The record is
    // left intact; the body follows the shared 422 rejection contract.
    try {
      enforcePlatformAvailable(existing.platform, "publish content now");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus },
        );
      }
      throw platformError;
    }

    // 2. Idempotency & In-flight guards
    if (
      existing.status === "api_published" ||
      existing.status === "user_published" ||
      existing.status === "published"
    ) {
      return Response.json(
        {
          success: true,
          publication: existing,
          message: "Publication is already published.",
          alreadyPublished: true,
        },
        { status: 200 },
      );
    }

    if (existing.status === "cancelled") {
      return Response.json(
        {
          success: false,
          error: "Cannot publish a cancelled publication.",
          code: "CANCELLED",
        },
        { status: 400 },
      );
    }

    if (existing.status === "publishing" || existing.status === "reconciling") {
      return Response.json(
        {
          success: false,
          error: "Publication is currently being dispatched.",
          code: "PUBLISH_IN_PROGRESS",
        },
        { status: 409 },
      );
    }

    // 3. Reload canonical variant and parent content from server store
    const variant = existing.contentVariantId
      ? await store.getContentVariantById(workspaceId, existing.contentVariantId)
      : null;
    if (
      variant &&
      (variant.workspaceId !== workspaceId ||
        variant.platform !== existing.platform ||
        (existing.contentId && variant.contentId !== existing.contentId))
    ) {
      return Response.json(
        {
          success: false,
          error: "Publication content provenance does not match the selected publication.",
          code: "CONTENT_PROVENANCE_MISMATCH",
        },
        { status: 400 },
      );
    }
    const parentContentId = existing.contentId ?? variant?.contentId;
    const content = parentContentId
      ? await store.getContentById(workspaceId, parentContentId)
      : null;
    if (
      content &&
      (content.workspaceId !== workspaceId || content._id !== parentContentId)
    ) {
      return Response.json(
        {
          success: false,
          error: "Publication content provenance does not match the selected publication.",
          code: "CONTENT_PROVENANCE_MISMATCH",
        },
        { status: 400 },
      );
    }

    // 4. Content safety check (never publish blocked content)
    if (isContentBlocked(content)) {
      return Response.json(
        {
          success: false,
          error: blockedContentMessage(content),
          code: BLOCKED_CONTENT_CODE,
        },
        { status: 403 },
      );
    }

    // 5. Account resolution & publishing readiness
    const accounts: ISocialAccount[] = await store.listSocialAccounts(workspaceId);
    let account: ISocialAccount | null = null;
    if (existing.socialAccountId) {
      account =
        accounts.find(
          (a: ISocialAccount) =>
            a._id === existing.socialAccountId &&
            a.platform === existing.platform &&
            a.workspaceId === workspaceId &&
            a.isActive,
        ) ?? null;
    } else {
      account =
        accounts.find(
          (a: ISocialAccount) =>
            a.platform === existing.platform &&
            a.workspaceId === workspaceId &&
            (a.isActive || accounts.length === 1),
        ) ?? null;
    }

    if (!account) {
      return Response.json(
        {
          success: false,
          error: `No active connected account found for ${existing.platform}. Please connect your account in Settings.`,
          code: "NO_ACTIVE_ACCOUNT",
        },
        { status: 400 },
      );
    }

    if (existing.platform === "linkedin") {
      const readiness = assessLinkedInPublishingReadiness(account, {
        oauthConfigured: isLinkedInConfigured(),
        tokenReadable: account.encryptedAccessToken
          ? canDecryptSecret(account.encryptedAccessToken)
          : undefined,
      });

      if (!readiness.ready) {
        return Response.json(
          {
            success: false,
            error: `Account is not ready for autonomous publishing: ${readiness.reasons.join(", ")}`,
            code: "ACCOUNT_NOT_READY",
          },
          { status: 400 },
        );
      }
    }

    // 6. Resolve publishable text without leaking canonical thought
    const customEdited = (existing.metadata as Record<string, unknown> | undefined)
      ?.customEditedText;
    const metadataContent = (existing.metadata as Record<string, unknown> | undefined)
      ?.content;
    const contentText =
      typeof customEdited === "string" && customEdited.trim()
        ? customEdited
        : variant?.text?.trim()
          ? variant.text
          : typeof metadataContent === "string" && metadataContent.trim()
            ? metadataContent
            : "";

    if (!contentText) {
      return Response.json(
        {
          success: false,
          error: "No publishable text found for this publication.",
          code: "CONTENT_MISSING",
        },
        { status: 400 },
      );
    }

    // 7. Server-side Eligibility Gate: Assess full provenance, trend-evidence & depth
    const publisher = getPublisher(existing.platform, "api");
    const platformMethodSupported = publisher.deliveryMode === "api";

    let idea: IContentIdea | null = null;
    if (content?.ideaId) {
      idea = await store.getContentIdeaById(workspaceId, content.ideaId);
      if (!idea || idea.workspaceId !== workspaceId) {
        return Response.json(
          {
            success: false,
            error: "Publication content provenance could not be verified.",
            code: "CONTENT_PROVENANCE_MISSING",
          },
          { status: 400 },
        );
      }
    }
    let linkedTopic: ITopic | null = null;
    if (idea?.sourceTopicId) {
      const topics: ITopic[] = await store.getTopics(workspaceId);
      linkedTopic =
        topics.find(
          (t: ITopic) =>
            t._id === idea!.sourceTopicId && t.workspaceId === workspaceId,
        ) ?? null;
      if (!linkedTopic) {
        return Response.json(
          {
            success: false,
            error: "Publication content provenance could not be verified.",
            code: "CONTENT_PROVENANCE_MISSING",
          },
          { status: 400 },
        );
      }
    }

    // Evaluate eligibility targeting API delivery mode
    const eligibility = assessPublishEligibility({
      publication: { ...existing, deliveryMode: "api" },
      content,
      variant,
      idea,
      linkedTopic,
      text: contentText,
      platformMethodSupported,
    });

    if (!eligibility.eligible) {
      // CRITICAL INVARIANT: Leave the publication completely unchanged!
      return Response.json(
        {
          success: false,
          code: eligibility.code ?? "PUBLICATION_INELIGIBLE",
          error:
            eligibility.message ??
            "Content is ineligible for autonomous API publication.",
        },
        { status: 400 },
      );
    }

    // The status compare-and-set is the single-winner claim for concurrent
    // Publish Now requests. Persist the exact body in metadata so dispatch
    // reloads and sends the same bytes rather than re-resolving edited text.
    const scheduledAt = new Date();
    const publishNowClaimToken = randomUUID();
    const currentMetadata =
      (existing.metadata as Record<string, unknown> | undefined) ?? {};
    try {
      await store.updatePublication(
        workspaceId,
        id,
        {
          status: "publishing",
          deliveryMode: "api",
          scheduledAt,
          errorMessage: null,
          metadata: {
            ...currentMetadata,
            customEditedText: contentText,
            publishNowClaimToken,
            publishNowBodySha256: sha256Text(contentText),
          },
        },
        {
          expectedStatus: [
            "scheduled",
            "ready_to_publish",
            "missed",
            "approved",
            "draft",
          ],
        },
      );
    } catch {
      const current = await store.getPublicationById(workspaceId, id).catch(() => null);
      if (
        current?.status === "api_published" ||
        current?.status === "user_published" ||
        current?.status === "published"
      ) {
        return Response.json({
          success: true,
          publication: current,
          message: "Publication is already published.",
          alreadyPublished: true,
        });
      }
      return Response.json(
        {
          success: false,
          error: "Publication changed while dispatch was being claimed. Please refresh and try again.",
          code: current?.status === "publishing" || current?.status === "reconciling"
            ? "PUBLISH_IN_PROGRESS"
            : "PUBLICATION_CHANGED",
        },
        { status: 409 },
      );
    }

    // Carry the single-winner claim into the dispatcher so an older queued job
    // cannot race this request after the status claim.
    await enqueueAutomationJob(workspaceId, "publish", scheduledAt, {
      publicationId: id,
      payload: { publishNowClaimToken },
      customStore: store,
    });

    const batchResult = await processAutomationBatch({
      workspaceId,
      publicationId: id,
      immediate: true,
      batchSize: 5,
      jobTypes: ["publish"],
      customStore: store,
    });

    // If no job was claimed, the publication must not remain stuck in
    // "publishing". Revert to "scheduled" so the user can retry.
    if ((batchResult?.claimedCount ?? 0) === 0) {
      // Only revert if this request still owns the publishing claim.
      const current = await store.getPublicationById(workspaceId, id).catch(() => null);
      const ownsClaim =
        current?.status === "publishing" &&
        (current?.metadata as Record<string, unknown> | undefined)?.publishNowClaimToken ===
          publishNowClaimToken;
      if (ownsClaim) {
        try {
          await store.updatePublication(
            workspaceId,
            id,
            { status: "scheduled", errorMessage: "Publish Now could not dispatch; please retry." },
            { expectedStatus: ["publishing"] },
          );
        } catch {
          // Best-effort revert.
        }
      }
      return Response.json(
        {
          success: false,
          error: "Publication could not be dispatched. Please retry.",
          code: "DISPATCH_FAILED",
        },
        { status: 503 },
      );
    }

    const fresh = await store.getPublicationById(workspaceId, id);
    if (!fresh) {
      return Response.json(
        {
          success: false,
          error: "Publication record missing after dispatch.",
          code: "DISPATCH_ERROR",
        },
        { status: 500 },
      );
    }

    if (fresh.status === "api_published") {
      return Response.json({
        success: true,
        publication: fresh,
        externalUrl: fresh.externalUrl,
        message: "Published successfully to platform.",
      });
    }

    if (fresh.status === "failed") {
      return Response.json(
        {
          success: false,
          error: "Publication could not be completed. Check the publication status and connected account.",
          code: "PUBLISH_FAILED",
        },
        { status: 400 },
      );
    }

    return Response.json({
      success: true,
      publication: fresh,
      message: "Publication in progress.",
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof PlatformAvailabilityError) {
      return Response.json(
        platformErrorBody(error),
        { status: error.httpStatus },
      );
    }
    return Response.json(
      {
        success: false,
        error: "Unable to process this publication right now. Please try again.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 },
    );
  }
}
