export interface InstagramTokenResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
}

export interface InstagramAccountInfo {
  pageId: string;
  pageName: string;
  instagramBusinessId: string;
  username: string;
  name?: string;
  profilePictureUrl?: string;
  pageAccessToken: string;
}

const META_GRAPH_VERSION = "v20.0";
const META_OAUTH_DIALOG_URL = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;
const META_GRAPH_BASE_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export function getInstagramRedirectUri(): string {
  const baseUrl =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";
  return `${baseUrl.replace(/\/$/, "")}/api/social-accounts/callback`;
}

/**
 * Builds the Meta / Instagram OAuth 2.0 authorization URL.
 * Requests permissions required for Instagram Content Publishing.
 */
export function getInstagramAuthUrl(state: string, redirectUri?: string): string {
  const clientId = process.env.META_APP_ID || process.env.INSTAGRAM_CLIENT_ID || "";
  const finalRedirectUri = redirectUri || getInstagramRedirectUri();
  const scopes = [
    "instagram_basic",
    "instagram_content_publish",
    "pages_show_list",
    "pages_read_engagement",
  ].join(",");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: finalRedirectUri,
    state,
    scope: scopes,
    response_type: "code",
  });

  return `${META_OAUTH_DIALOG_URL}?${params.toString()}`;
}

/**
 * Exchanges the authorization code for a short-lived user access token,
 * then exchanges it for a 60-day long-lived access token.
 */
export async function exchangeInstagramCode(
  code: string,
  redirectUri?: string,
  fetchFn: typeof fetch = fetch
): Promise<InstagramTokenResponse> {
  const clientId = process.env.META_APP_ID || process.env.INSTAGRAM_CLIENT_ID || "";
  const clientSecret = process.env.META_APP_SECRET || process.env.INSTAGRAM_CLIENT_SECRET || "";
  const finalRedirectUri = redirectUri || getInstagramRedirectUri();

  // 1. Code exchange for short-lived token
  const tokenUrl = `${META_GRAPH_BASE_URL}/oauth/access_token?${new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: finalRedirectUri,
    code,
  }).toString()}`;

  const shortLivedRes = await fetchFn(tokenUrl, { method: "GET" });
  if (!shortLivedRes.ok) {
    const errText = await shortLivedRes.text();
    throw new Error(`Meta code exchange failed (${shortLivedRes.status}): ${errText}`);
  }

  const shortLivedData = (await shortLivedRes.json()) as InstagramTokenResponse;

  // 2. Exchange for long-lived user token (60-day lifespan)
  const longLivedUrl = `${META_GRAPH_BASE_URL}/oauth/access_token?${new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: clientId,
    client_secret: clientSecret,
    fb_exchange_token: shortLivedData.access_token,
  }).toString()}`;

  const longLivedRes = await fetchFn(longLivedUrl, { method: "GET" });
  if (!longLivedRes.ok) {
    // If long-lived exchange fails, return short-lived token gracefully
    return shortLivedData;
  }

  const longLivedData = (await longLivedRes.json()) as InstagramTokenResponse;
  return {
    ...shortLivedData,
    access_token: longLivedData.access_token,
    expires_in: longLivedData.expires_in || 60 * 24 * 3600, // default 60 days
  };
}

/**
 * Fetches the user's Facebook Pages and inspects them for linked Instagram Professional accounts.
 * Validates eligibility (requires Business or Creator account).
 */
export async function fetchInstagramAccountInfo(
  accessToken: string,
  fetchFn: typeof fetch = fetch
): Promise<InstagramAccountInfo> {
  const accountsUrl = `${META_GRAPH_BASE_URL}/me/accounts?${new URLSearchParams({
    fields: "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}",
    access_token: accessToken,
  }).toString()}`;

  const res = await fetchFn(accountsUrl, { method: "GET" });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to query user Facebook pages (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    data?: Array<{
      id: string;
      name: string;
      access_token: string;
      instagram_business_account?: {
        id: string;
        username: string;
        name?: string;
        profile_picture_url?: string;
      };
    }>;
  };

  const pages = data.data || [];
  if (pages.length === 0) {
    throw new Error(
      "No Facebook Page found. Instagram Professional accounts must be linked to a Facebook Page to use the Instagram Publishing API."
    );
  }

  // Find page with linked Instagram Business Account
  const pageWithIg = pages.find((p) => p.instagram_business_account && p.instagram_business_account.id);
  if (!pageWithIg || !pageWithIg.instagram_business_account) {
    throw new Error(
      "No Instagram Professional (Business or Creator) account found linked to your Facebook Pages. Please convert your Instagram profile to a Professional account in the Instagram app and connect it to your Facebook Page."
    );
  }

  const igAccount = pageWithIg.instagram_business_account;

  return {
    pageId: pageWithIg.id,
    pageName: pageWithIg.name,
    instagramBusinessId: igAccount.id,
    username: igAccount.username,
    name: igAccount.name || igAccount.username,
    profilePictureUrl: igAccount.profile_picture_url,
    pageAccessToken: pageWithIg.access_token,
  };
}
