import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import type { SocialPlatform } from "@/lib/types";
import { isLinkedInConfigured } from "@/lib/social/oauth/linkedin";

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
      const needsReconnect = status === "attention_required" || status === "expired";
      return {
        ...rest,
        status,
        hasApiAuth: hasApi,
        authType: hasApi ? ("oauth" as const) : ("assisted" as const),
        publishingSupported: hasApi && status !== "attention_required" && status !== "expired",
        needsReconnect,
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
    const { workspace } = await getAuthenticatedContext();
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

    const { encryptedAccessToken, encryptedRefreshToken, ...sanitizedCreated } = created as any;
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
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
