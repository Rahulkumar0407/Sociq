import { NextRequest, NextResponse } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { createOAuthState, generatePkce, verifyOAuthState } from "@/lib/social/oauth/state";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import { sanitizeSafeRelativeRedirect } from "@/lib/security/redirect";
import {
  getLinkedInAuthUrl,
  getLinkedInRedirectUri,
  validateLinkedInConfig,
  LINKEDIN_UNAVAILABLE_MESSAGE,
} from "@/lib/social/oauth/linkedin";
import { getInstagramAuthUrl } from "@/lib/social/oauth/instagram";
import { getXAuthUrl } from "@/lib/social/oauth/x";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const acceptHeader = req.headers.get("accept") || "";
  const isBrowserNavigation = acceptHeader.includes("text/html");

  try {
    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Editor access is required to connect social accounts.");
    }
    const workspaceId = workspace._id!;
    const userId = user._id!;

    const searchParams = req.nextUrl.searchParams;
    const platform = searchParams.get("platform") || "linkedin";
    const rawRedirectTo = searchParams.get("redirectTo") || undefined;
    const redirectTo = rawRedirectTo
      ? sanitizeSafeRelativeRedirect(rawRedirectTo, "/dashboard?tab=settings")
      : undefined;

    if (platform !== "linkedin" && platform !== "instagram" && platform !== "x") {
      return NextResponse.json(
        { success: false, error: `Platform '${platform}' is not supported for OAuth yet.` },
        { status: 400 }
      );
    }

    // OAuth integration code for x/instagram is preserved, but starting a new
    // connection for a temporarily unavailable platform is a controlled
    // rejection rather than a misleading 500 or a live OAuth round-trip.
    try {
      enforcePlatformAvailable(platform, "connect this platform");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        if (isBrowserNavigation) {
          const originUrl = req.nextUrl.origin || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
          return NextResponse.redirect(
            new URL(`/dashboard?tab=settings&oauth_error=${encodeURIComponent(platformError.message)}`, originUrl)
          );
        }
        return NextResponse.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus }
        );
      }
      throw platformError;
    }

    if (platform === "linkedin") {
      const config = validateLinkedInConfig();
      if (!config.isConfigured) {
        const errorMsg = config.error || LINKEDIN_UNAVAILABLE_MESSAGE;
        if (isBrowserNavigation) {
          const originUrl = req.nextUrl.origin || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
          return NextResponse.redirect(
            new URL(`/dashboard?tab=settings&oauth_error=${encodeURIComponent(errorMsg)}`, originUrl)
          );
        }
        return NextResponse.json({ success: false, error: errorMsg }, { status: 400 });
      }
    }

    let authUrl: string;
    let state: string;

    if (platform === "x") {
      const { codeVerifier, codeChallenge } = generatePkce();
      state = createOAuthState(workspaceId, userId, platform, redirectTo, codeVerifier);
      authUrl = getXAuthUrl(state, codeChallenge);
    } else if (platform === "instagram") {
      state = createOAuthState(workspaceId, userId, platform, redirectTo);
      authUrl = getInstagramAuthUrl(state);
    } else {
      const redirectUri = getLinkedInRedirectUri();
      state = createOAuthState(workspaceId, userId, platform, redirectTo, undefined, redirectUri);
      authUrl = getLinkedInAuthUrl(state, redirectUri);
    }

    const decodedState = verifyOAuthState(state);
    if (decodedState?.nonce) {
      const store = await ensureStore();
      await store.init();
      if (typeof store.recordOAuthStateNonce === "function") {
        await store.recordOAuthStateNonce({
          nonce: decodedState.nonce,
          userId,
          workspaceId,
          platform,
          expiresAt: new Date(decodedState.timestamp + 10 * 60 * 1000),
        });
      }
    }

    // If request accepts HTML / browser navigation, redirect directly
    if (isBrowserNavigation) {
      return NextResponse.redirect(authUrl);
    }

    return NextResponse.json({ success: true, authUrl });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();

    const errorMsg = (error as Error).message || "Failed to initialize OAuth connection.";
    if (isBrowserNavigation) {
      const originUrl = req.nextUrl.origin || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      return NextResponse.redirect(
        new URL(`/dashboard?tab=settings&oauth_error=${encodeURIComponent(errorMsg)}`, originUrl)
      );
    }

    return NextResponse.json(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}
