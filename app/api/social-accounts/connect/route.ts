import { NextRequest, NextResponse } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { createOAuthState, generatePkce } from "@/lib/social/oauth/state";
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
    const { user, workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;
    const userId = user._id!;

    const searchParams = req.nextUrl.searchParams;
    const platform = searchParams.get("platform") || "linkedin";
    const redirectTo = searchParams.get("redirectTo") || undefined;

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

    if (platform === "x") {
      const { codeVerifier, codeChallenge } = generatePkce();
      const state = createOAuthState(workspaceId, userId, platform, redirectTo, codeVerifier);
      authUrl = getXAuthUrl(state, codeChallenge);
    } else if (platform === "instagram") {
      const state = createOAuthState(workspaceId, userId, platform, redirectTo);
      authUrl = getInstagramAuthUrl(state);
    } else {
      const redirectUri = getLinkedInRedirectUri();
      const state = createOAuthState(workspaceId, userId, platform, redirectTo, undefined, redirectUri);
      authUrl = getLinkedInAuthUrl(state, redirectUri);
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
