import { NextRequest, NextResponse } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import { encryptSecret } from "@/lib/security/encryption";
import { verifyAndConsumeOAuthState } from "@/lib/social/oauth/state";
import { canManagePublications } from "@/lib/publication/permissions";
import { authorUrnMetadata } from "@/lib/social/linkedin/identity";
import { assessLinkedInPublishingReadiness } from "@/lib/social/linkedin/readiness";
import {
  exchangeLinkedInCode,
  fetchLinkedInUserInfo,
  getLinkedInRedirectUri,
} from "@/lib/social/oauth/linkedin";
import {
  exchangeInstagramCode,
  fetchInstagramAccountInfo,
  getInstagramRedirectUri,
} from "@/lib/social/oauth/instagram";
import {
  exchangeXCode,
  fetchXUserInfo,
  getXRedirectUri,
} from "@/lib/social/oauth/x";
import { SocialPlatform } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  let baseUrl =
    req.nextUrl.origin ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";

  // If redirected to localhost via an HTTPS tunnel callback, force http:
  // Local dev server only speaks plain HTTP; https://localhost:3000 throws ERR_SSL_PROTOCOL_ERROR
  if (baseUrl.includes("localhost:") || baseUrl.includes("127.0.0.1:")) {
    baseUrl = baseUrl.replace(/^https:/i, "http:");
  }

  if (error || errorDescription) {
    const isDenied =
      error === "access_denied" ||
      error === "user_cancelled_login" ||
      error === "user_cancelled_authorize" ||
      (errorDescription && /denied|cancel/i.test(errorDescription));
    const message = isDenied
      ? "Connection was canceled or permission was denied."
      : "OAuth authorization failed with provider.";
    return NextResponse.redirect(
      new URL(`/dashboard?tab=settings&oauth_error=${encodeURIComponent(message)}`, baseUrl)
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL(
        `/dashboard?tab=settings&oauth_error=${encodeURIComponent("Missing authorization code or security state.")}`,
        baseUrl
      )
    );
  }

  // 1. Atomically verify and consume CSRF state token (replay-safe)
  const payload = verifyAndConsumeOAuthState(state);
  if (!payload) {
    return NextResponse.redirect(
      new URL(
        `/dashboard?tab=settings&oauth_error=${encodeURIComponent("The connection session expired or was invalid. Please try connecting again.")}`,
        baseUrl
      )
    );
  }

  // Revalidate authenticated identity, workspace membership, and editor+ role before privileged storage writes.
  try {
    const { getAuthenticatedContext } = await import("@/lib/auth/context");
    const ctx = await getAuthenticatedContext(payload.workspaceId);
    if (ctx.user._id !== payload.userId) {
      throw new Error("OAuth callback user mismatch.");
    }
    const hasMembership = ctx.allMemberships?.some((m) => m.workspaceId === payload.workspaceId);
    if (!hasMembership || !canManagePublications(ctx.membership.role)) {
      throw new Error("Editor workspace membership required.");
    }
  } catch {
    return NextResponse.redirect(
      new URL(
        `/dashboard?tab=settings&oauth_error=${encodeURIComponent("Workspace authorization required to complete this connection.")}`,
        baseUrl
      )
    );
  }

  try {
    const store = await ensureStore();
    await store.init();

    // Durable, atomic anti-replay check across serverless instances.
    if (typeof store.consumeOAuthStateNonce === "function") {
      const consumed = await store.consumeOAuthStateNonce({
        nonce: payload.nonce,
        userId: payload.userId,
        workspaceId: payload.workspaceId,
        platform: payload.platform,
      });
      if (!consumed) {
        return NextResponse.redirect(
          new URL(
            `/dashboard?tab=settings&oauth_error=${encodeURIComponent("The connection session expired or was already used. Please try connecting again.")}`,
            baseUrl
          )
        );
      }
    }

    if (payload.platform === "linkedin") {
      console.log(`[OAuth Callback] Step A: Code received (${Boolean(code)}), State received (${Boolean(state)})`);
      console.log(`[OAuth Callback] Step B: State validated (workspace=${payload.workspaceId}, platform=linkedin)`);

      const redirectUri = payload.redirectUri || getLinkedInRedirectUri();
      console.log("[OAuth Callback] Step C: Exchanging authorization code with LinkedIn");
      const tokenResponse = await exchangeLinkedInCode(code, redirectUri);
      console.log(`[OAuth Callback] Step D: Token exchange succeeded (hasAccessToken=${Boolean(tokenResponse.access_token)})`);

      const userInfo = await fetchLinkedInUserInfo(tokenResponse.access_token);
      console.log(`[OAuth Callback] Step E: OIDC user info retrieved (hasSub=${Boolean(userInfo.sub)}, name=${userInfo.name || "present"})`);

      const encryptedAccessToken = encryptSecret(tokenResponse.access_token);
      const encryptedRefreshToken = tokenResponse.refresh_token
        ? encryptSecret(tokenResponse.refresh_token)
        : undefined;

      const tokenExpiresAt = new Date(Date.now() + tokenResponse.expires_in * 1000);

      const accountHandle = userInfo.email
        ? `@${userInfo.email.split("@")[0]}`
        : `@${userInfo.name.replace(/\s+/g, "").toLowerCase()}`;

      console.log(`[OAuth Callback] Step F: Upserting social account into database for workspace=${payload.workspaceId}`);
      // Canonical LinkedIn identity: persist the member URN once at connect
      // time. The publish layer resolves it server-side — never from client input.
      const existingForMeta = await store.listSocialAccounts(payload.workspaceId).catch(() => []);
      const existingLinkedIn = existingForMeta.find(
        (a: { platform: string; accountId?: string }) =>
          a.platform === "linkedin" && a.accountId === userInfo.sub,
      );
      // LinkedIn returns the granted scope as a space- or comma-delimited
      // string ("openid,profile,email,w_member_social" is common). Splitting on
      // whitespace alone stored one comma-joined element, so the recorded
      // capability never matched `w_member_social` and readiness wrongly asked
      // the user to reconnect. Split on either delimiter, and ignore empties.
      const scopes = tokenResponse.scope
        ? tokenResponse.scope.split(/[,\s]+/).filter(Boolean)
        : [];
      const metadata = authorUrnMetadata(userInfo.sub, existingLinkedIn?.metadata);
      const readiness = assessLinkedInPublishingReadiness(
        {
          platform: "linkedin",
          status: "connected",
          accountId: userInfo.sub,
          encryptedAccessToken,
          encryptedRefreshToken,
          tokenExpiresAt,
          scopes,
          metadata,
        },
        { oauthConfigured: true, tokenReadable: true },
      );
      await store.createSocialAccount(payload.workspaceId, {
        workspaceId: payload.workspaceId,
        platform: "linkedin" as SocialPlatform,
        accountId: userInfo.sub,
        accountName: userInfo.name,
        accountHandle,
        displayName: userInfo.name,
        avatarUrl: userInfo.picture,
        encryptedAccessToken,
        encryptedRefreshToken,
        tokenExpiresAt,
        scopes,
        isActive: true,
        status: "connected",
        publishingSupported: readiness.ready,
        metadata,
      });
      console.log("[OAuth Callback] Step G: Social account successfully stored in database");

      const redirectPath = payload.redirectTo || "/dashboard?tab=settings&connected=linkedin";
      console.log(`[OAuth Callback] Step H: Redirecting browser to ${redirectPath}`);
      return NextResponse.redirect(new URL(redirectPath, baseUrl));
    }

    if (payload.platform === "instagram") {
      const redirectUri = getInstagramRedirectUri();
      const tokenResponse = await exchangeInstagramCode(code, redirectUri);
      const igInfo = await fetchInstagramAccountInfo(tokenResponse.access_token);

      const encryptedAccessToken = encryptSecret(tokenResponse.access_token);
      const tokenExpiresAt = new Date(
        Date.now() + (tokenResponse.expires_in || 60 * 24 * 3600) * 1000
      );

      await store.createSocialAccount(payload.workspaceId, {
        workspaceId: payload.workspaceId,
        platform: "instagram" as SocialPlatform,
        accountId: igInfo.instagramBusinessId,
        accountName: igInfo.name || igInfo.username,
        accountHandle: `@${igInfo.username}`,
        displayName: igInfo.name || igInfo.username,
        avatarUrl: igInfo.profilePictureUrl,
        encryptedAccessToken,
        tokenExpiresAt,
        scopes: [
          "instagram_basic",
          "instagram_content_publish",
          "pages_show_list",
          "pages_read_engagement",
        ],
        isActive: true,
        status: "connected",
        publishingSupported: true,
        metadata: {
          pageId: igInfo.pageId,
          pageName: igInfo.pageName,
          pageAccessTokenEncrypted: encryptSecret(igInfo.pageAccessToken),
        },
      });

      const redirectPath = payload.redirectTo || "/dashboard?tab=settings&connected=instagram";
      return NextResponse.redirect(new URL(redirectPath, baseUrl));
    }

    if (payload.platform === "x") {
      const redirectUri = getXRedirectUri();
      if (!payload.codeVerifier) {
        throw new Error("Missing PKCE code verifier in OAuth state.");
      }
      const tokenResponse = await exchangeXCode(code, payload.codeVerifier, redirectUri);
      const userInfo = await fetchXUserInfo(tokenResponse.access_token);

      const encryptedAccessToken = encryptSecret(tokenResponse.access_token);
      const encryptedRefreshToken = tokenResponse.refresh_token
        ? encryptSecret(tokenResponse.refresh_token)
        : undefined;

      const tokenExpiresAt = new Date(Date.now() + (tokenResponse.expires_in || 7200) * 1000);

      await store.createSocialAccount(payload.workspaceId, {
        workspaceId: payload.workspaceId,
        platform: "x" as SocialPlatform,
        accountId: userInfo.id,
        accountName: userInfo.name,
        accountHandle: `@${userInfo.username}`,
        displayName: userInfo.name,
        avatarUrl: userInfo.profile_image_url,
        encryptedAccessToken,
        encryptedRefreshToken,
        tokenExpiresAt,
        scopes: (tokenResponse.scope || "tweet.read tweet.write users.read offline.access").split(" "),
        isActive: true,
        status: "connected",
        publishingSupported: true,
        metadata: {
          byoApi: true,
        },
      });

      const redirectPath = payload.redirectTo || "/dashboard?tab=settings&connected=x";
      return NextResponse.redirect(new URL(redirectPath, baseUrl));
    }

    return NextResponse.redirect(
      new URL(`/dashboard?tab=settings&oauth_error=unsupported_platform_${payload.platform}`, baseUrl)
    );
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("OAuth callback error:", errorMessage);
    // Never expose raw stack traces, API keys, or provider internals to the user
    let userMessage = "Failed to complete account connection. Please try again.";
    if (/token exchange/i.test(errorMessage)) {
      userMessage = "Failed to verify credentials with provider. Please try connecting again.";
    } else if (/user info/i.test(errorMessage)) {
      userMessage = "Failed to retrieve account details from provider. Please try connecting again.";
    }
    return NextResponse.redirect(
      new URL(`/dashboard?tab=settings&oauth_error=${encodeURIComponent(userMessage)}`, baseUrl)
    );
  }
}
