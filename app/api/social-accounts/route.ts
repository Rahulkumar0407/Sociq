import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import type { SocialPlatform } from "@/lib/types";
import { isLinkedInConfigured } from "@/lib/social/oauth/linkedin";
import { assessLinkedInPublishingReadiness } from "@/lib/social/linkedin/readiness";
import { canDecryptSecret } from "@/lib/security/encryption";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const accounts = await store.listSocialAccounts(workspaceId);
    const now = Date.now();
    const sanitized = accounts.map(({ encryptedAccessToken, encryptedRefreshToken, ...rest }) => {
      const hasApi = Boolean(encryptedAccessToken);
      let status = rest.status;
      // Truthful status: manual handle without token cannot be 'connected'
      if (status === "connected" && !hasApi) {
        status = "assisted_profile";
      }
      // Expiry-aware health without mutating storage: a connected account
      // whose token is past expiry (and has no refresh path surfaced) reads expired.
      const expiresAt = rest.tokenExpiresAt ? new Date(rest.tokenExpiresAt).getTime() : NaN;
      if (status === "connected" && hasApi && !Number.isNaN(expiresAt) && expiresAt <= now) {
        status = "expired";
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
                // Prove the stored ciphertext is readable here rather than
                // assuming a present token is a usable one.
                tokenReadable: hasApi
                  ? canDecryptSecret(encryptedAccessToken)
                  : undefined,
              },
            )
          : null;
      const needsReconnect = readiness
        ? !readiness.ready &&
          Boolean(
            status === "attention_required" ||
              status === "expired" ||
              readiness.reasons.includes("unreadable_token") ||
              readiness.reasons.includes("missing_w_member_social") ||
              readiness.reasons.includes("missing_author_identity") ||
              readiness.reasons.includes("token_expired"),
          )
        : status === "attention_required" || status === "expired";
      return {
        ...rest,
        status,
        hasApiAuth: hasApi,
        authType: hasApi ? ("oauth" as const) : ("assisted" as const),
        publishingSupported:
          readiness?.ready ??
          (hasApi && status !== "attention_required" && status !== "expired"),
        needsReconnect,
        ...(readiness ? { readiness } : {}),
      };
    });
    return Response.json({
      success: true,
      accounts: sanitized,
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
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can connect social accounts.");
    }
    const workspaceId = workspace._id!;

    let body: {
      platform: SocialPlatform;
      accountHandle: string;
      displayName?: string;
      avatarUrl?: string;
      isActive?: boolean;
    };

    try {
      body = await req.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    if (!body.platform || !body.accountHandle) {
      return Response.json(
        { success: false, error: "platform and accountHandle are required." },
        { status: 400 },
      );
    }

    // Preserved OAuth code aside, a coming-soon/unsupported platform cannot
    // be connected into a usable publishing path. Existing records untouched.
    try {
      enforcePlatformAvailable(body.platform, "connect this platform");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus },
        );
      }
      throw platformError;
    }

    if (body.platform === "linkedin") {
      return Response.json(
        {
          success: false,
          error: "LinkedIn requires official OAuth 2.0 authentication. Please use 'Connect LinkedIn' in Settings.",
        },
        { status: 400 },
      );
    }

    const cleanHandle = body.accountHandle.startsWith("@")
      ? body.accountHandle
      : `@${body.accountHandle}`;

    const store = await ensureStore();
    await store.init();

    // Manual handle entry creates an Assisted profile (not OAuth connected)
    const created = await store.createSocialAccount(workspaceId, {
      workspaceId,
      platform: body.platform,
      accountHandle: cleanHandle,
      displayName: body.displayName || cleanHandle.replace(/^@/, ""),
      avatarUrl: body.avatarUrl,
      isActive: body.isActive ?? true,
      status: "assisted_profile",
      publishingSupported: false,
    });

    const sanitizedCreated = { ...(created as unknown as Record<string, unknown>) };
    delete sanitizedCreated.encryptedAccessToken;
    delete sanitizedCreated.encryptedRefreshToken;
    return Response.json({
      success: true,
      account: {
        ...sanitizedCreated,
        hasApiAuth: false,
        authType: "assisted",
      },
    }, { status: 201 });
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
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
