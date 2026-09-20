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
        return {
          ...rest,
          status,
          hasApiAuth: hasApi,
          authType: hasApi ? ("oauth" as const) : ("assisted" as const),
          publishingSupported: hasApi && status !== "attention_required" && status !== "expired",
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
