export interface XTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

export interface XUserInfo {
  id: string;
  name: string;
  username: string;
  profile_image_url?: string;
}

export function getXClientId(): string {
  const clientId = process.env.X_CLIENT_ID || process.env.TWITTER_CLIENT_ID;
  if (!clientId) {
    throw new Error(
      "Missing X API OAuth Client ID. Please configure X_CLIENT_ID in .env.local or your developer settings.",
    );
  }
  return clientId;
}

export function getXClientSecret(): string {
  const clientSecret = process.env.X_CLIENT_SECRET || process.env.TWITTER_CLIENT_SECRET;
  if (!clientSecret) {
    throw new Error(
      "Missing X API OAuth Client Secret. Please configure X_CLIENT_SECRET in .env.local or your developer settings.",
    );
  }
  return clientSecret;
}

export function getXRedirectUri(): string {
  if (process.env.X_REDIRECT_URI) return process.env.X_REDIRECT_URI;
  if (process.env.TWITTER_REDIRECT_URI) return process.env.TWITTER_REDIRECT_URI;

  const baseUrl =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";

  return `${baseUrl.replace(/\/$/, "")}/api/social-accounts/callback`;
}

/**
 * Constructs the official OAuth 2.0 Authorization URL with PKCE (S256).
 */
export function getXAuthUrl(state: string, codeChallenge: string): string {
  const clientId = getXClientId();
  const redirectUri = getXRedirectUri();
  const scopes = [
    "tweet.read",
    "tweet.write",
    "users.read",
    "offline.access",
  ].join(" ");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  return `https://x.com/i/oauth2/authorize?${params.toString()}`;
}

/**
 * Exchanges the authorization code and PKCE code_verifier for OAuth 2.0 access & refresh tokens.
 */
export async function exchangeXCode(
  code: string,
  codeVerifier: string,
  redirectUri: string,
): Promise<XTokenResponse> {
  const clientId = getXClientId();
  const clientSecret = getXClientSecret();

  const bodyParams = new URLSearchParams({
    code,
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const authHeader = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;

  const response = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: authHeader,
    },
    body: bodyParams.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(errorText);
    } catch {
      // Ignore
    }
    const message = parsed.error_description || parsed.error || `HTTP ${response.status}: ${errorText}`;
    throw new Error(`X OAuth token exchange failed: ${message}`);
  }

  return response.json();
}

/**
 * Refreshes an expired OAuth 2.0 access token using the stored refresh token.
 */
export async function refreshXToken(refreshToken: string): Promise<XTokenResponse> {
  const clientId = getXClientId();
  const clientSecret = getXClientSecret();

  const bodyParams = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
  });

  const authHeader = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;

  const response = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: authHeader,
    },
    body: bodyParams.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`X token refresh failed: HTTP ${response.status} ${errorText}`);
  }

  return response.json();
}

/**
 * Fetches authenticated user identity information from the X API v2.
 */
export async function fetchXUserInfo(accessToken: string): Promise<XUserInfo> {
  const response = await fetch("https://api.x.com/2/users/me?user.fields=profile_image_url,description", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to fetch X user profile: HTTP ${response.status} ${errorText}`);
  }

  const json = await response.json();
  if (!json.data || !json.data.id) {
    throw new Error("Invalid profile response from X API v2");
  }

  return json.data;
}
