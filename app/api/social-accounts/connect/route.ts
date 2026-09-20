import { NextRequest, NextResponse } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { createOAuthState, generatePkce } from "@/lib/social/oauth/state";
import { getLinkedInAuthUrl, validateLinkedInConfig, LINKEDIN_UNAVAILABLE_MESSAGE } from "@/lib/social/oauth/linkedin";
import { getInstagramAuthUrl } from "@/lib/social/oauth/instagram";
import { getXAuthUrl } from "@/lib/social/oauth/x";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const acceptHeader = req.headers.get("accept") || "";
  const isBrowserNavigation = acceptHeader.includes("text/html");

  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const searchParams = req.nextUrl.searchParams;
    const platform = searchParams.get("platform") || "linkedin";
    const redirectTo = searchParams.get("redirectTo") || undefined;

    if (platform !== "linkedin" && platform !== "instagram" && platform !== "x") {
      return NextResponse.json(
        { success: false, error: `Platform '${platform}' is not supported for OAuth yet.` },
        { status: 400 }
      );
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
      const state = createOAuthState(workspaceId, platform, redirectTo, codeVerifier);
      authUrl = getXAuthUrl(state, codeChallenge);
    } else if (platform === "instagram") {
      const state = createOAuthState(workspaceId, platform, redirectTo);
      authUrl = getInstagramAuthUrl(state);
    } else {
      const state = createOAuthState(workspaceId, platform, redirectTo);
      authUrl = getLinkedInAuthUrl(state);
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
