import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { getStatus, getFeed, getTopicViews, getActivities } from "@/lib/agent/queries";
import { getSafeErrorMessage } from "@/lib/utils/errors";
import { isLinkedInConfigured } from "@/lib/social/oauth/linkedin";
import { assessLinkedInPublishingReadiness } from "@/lib/social/linkedin/readiness";
import { canDecryptSecret } from "@/lib/security/encryption";
import { processAutomationBatch } from "@/lib/automation/dispatcher";

export const dynamic = "force-dynamic";

/**
 * Unified Dashboard Overview Endpoint
 *
 * Replaces 7 parallel polling requests with a single consolidated call.
 * Reuses existing service query functions to prevent logic duplication.
 */
export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    // Opportunistic due-job sweep: ensures due publications and reminders advance
    // reliably even in local dev or between external cron ticks.
    try {
      await processAutomationBatch({
        workspaceId,
        batchSize: 5,
        jobTypes: ["publish", "reminder"],
        customStore: store,
      });
    } catch {
      // Non-blocking opportunistic sweep
    }

    // Concurrently fetch all sections using verified service functions
    const [
      status,
      posts,
      topics,
      activities,
      persona,
      rawAccounts,
      readyPublications,
      automationStats,
    ] = await Promise.all([
      getStatus(workspaceId).catch(() => null),
      getFeed(workspaceId, 50).catch(() => []),
      getTopicViews(workspaceId, 200).catch(() => []),
      getActivities(workspaceId, 50).catch(() => []),
      store.getPersona(workspaceId).catch(() => null),
      store.listSocialAccounts(workspaceId).catch(() => []),
      store.listPublications(workspaceId, { status: "ready_to_publish" }).catch(() => []),
      store.getAutomationStats(workspaceId).catch(() => null),
    ]);

    // Strip client-inappropriate fields from social accounts and ensure truthful status
    const socialAccounts = rawAccounts.map(
      ({ encryptedAccessToken, encryptedRefreshToken, ...rest }) => {
        const hasApi = Boolean(encryptedAccessToken);
        let status = rest.status;
        if (status === "connected" && !hasApi) {
          status = "assisted_profile";
        }
        const readiness =
          rest.platform === "linkedin"
            ? assessLinkedInPublishingReadiness(
                {
                  ...rest,
                  status,
                  encryptedAccessToken,
                  encryptedRefreshToken,
                },
                {
                  oauthConfigured: isLinkedInConfigured(),
                  tokenReadable: hasApi
                    ? canDecryptSecret(encryptedAccessToken)
                    : undefined,
                },
              )
            : null;
        return {
          ...rest,
          status,
          hasApiAuth: hasApi,
          authType: hasApi ? ("oauth" as const) : ("assisted" as const),
          publishingSupported:
            readiness?.ready ??
            (hasApi && status !== "attention_required" && status !== "expired"),
          needsReconnect:
            readiness?.ready === false
              ? !readiness.ready &&
                Boolean(
                  status === "attention_required" ||
                    status === "expired" ||
                    readiness.reasons.includes("unreadable_token") ||
                    readiness.reasons.includes("missing_w_member_social") ||
                    readiness.reasons.includes("missing_author_identity") ||
                    readiness.reasons.includes("token_expired"),
                )
              : status === "attention_required" || status === "expired",
          ...(readiness ? { readiness } : {}),
        };
      }
    );

    return Response.json({
      success: true,
      workspaceId,
      status,
      posts,
      topics,
      activities,
      persona,
      socialAccounts,
      readyPublications,
      automationStats,
      integrations: {
        linkedin: {
          configured: isLinkedInConfigured(),
        },
      },
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: getSafeErrorMessage(error) },
      { status: 500 },
    );
  }
}
