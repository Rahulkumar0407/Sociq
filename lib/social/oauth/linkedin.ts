export interface LinkedInTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
  token_type: string;
}

export interface LinkedInUserInfo {
  sub: string;
  name: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  email?: string;
}

export interface LinkedInConfigValidation {
  isConfigured: boolean;
  clientId?: string;
  clientSecret?: string;
  redirectUri: string;
  error?: string;
}

const LINKEDIN_AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization";
const LINKEDIN_TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo";

export const LINKEDIN_UNAVAILABLE_MESSAGE =
  "LinkedIn connection is temporarily unavailable because the integration is not configured.";

/**
 * Centralized LinkedIn REST API version. Defaults to 202609; override with
 * LINKEDIN_API_VERSION only for a controlled migration.
 */
export function getLinkedInApiVersion(): string {
  return (process.env.LINKEDIN_API_VERSION || "202609").trim() || "202609";
}

/**
 * Validates LinkedIn OAuth environment configuration server-side.
 * Never exposes secrets or raw environment variable names in error messages.
 */
export function validateLinkedInConfig(redirectUriOverride?: string): LinkedInConfigValidation {
  const clientId = (process.env.LINKEDIN_CLIENT_ID || "").trim();
  const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || "").trim();
  const redirectUri = redirectUriOverride || getLinkedInRedirectUri();

  if (!clientId || !clientSecret) {
    return {
      isConfigured: false,
      redirectUri,
      error: LINKEDIN_UNAVAILABLE_MESSAGE,
    };
  }

  try {
    const parsed = new URL(redirectUri);
    const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

    // In production environments (Vercel or NODE_ENV=production), require HTTPS and disallow localhost
    if (isProd && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.protocol !== "https:")) {
      return {
        isConfigured: false,
        redirectUri,
        error: LINKEDIN_UNAVAILABLE_MESSAGE,
      };
    }

    // Security check: Must use http: or https: and terminate on the designated callback endpoint
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        isConfigured: false,
        redirectUri,
        error: LINKEDIN_UNAVAILABLE_MESSAGE,
      };
    }

    if (parsed.pathname !== "/api/social-accounts/callback") {
      return {
        isConfigured: false,
        redirectUri,
        error: LINKEDIN_UNAVAILABLE_MESSAGE,
      };
    }
  } catch {
    return {
      isConfigured: false,
      redirectUri,
      error: LINKEDIN_UNAVAILABLE_MESSAGE,
    };
  }

  return {
    isConfigured: true,
    clientId,
    clientSecret,
    redirectUri,
  };
}

/**
 * Returns true if LinkedIn OAuth has both a client ID and client secret configured.
 */
export function isLinkedInConfigured(): boolean {
  return validateLinkedInConfig().isConfigured;
}

/**
 * Canonical redirect URI resolver for LinkedIn OAuth.
 * Priority:
 * 1. LINKEDIN_REDIRECT_URI environment variable (if explicitly defined)
 * 2. Vercel deployment URL variables (production or preview) if running on Vercel and APP_URL is localhost/unset
 * 3. APP_URL or NEXT_PUBLIC_APP_URL
 * 4. Production fallback (https://www.sociq.live) when NODE_ENV=production
 * 5. Localhost fallback (http://localhost:3000) for local development
 */
export function getLinkedInRedirectUri(): string {
  if (process.env.LINKEDIN_REDIRECT_URI && process.env.LINKEDIN_REDIRECT_URI.trim()) {
    return process.env.LINKEDIN_REDIRECT_URI.trim();
  }

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL;

  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_URL);
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();
  const isAppUrlLocal = !appUrl || appUrl.includes("localhost") || appUrl.includes("127.0.0.1");
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

  let baseUrl = isProd ? "https://www.sociq.live" : "http://localhost:3000";

  if (isVercel && vercelHost && isAppUrlLocal) {
    baseUrl = `https://${vercelHost}`;
  } else if (appUrl) {
    baseUrl = appUrl;
  } else if (vercelHost) {
    baseUrl = `https://${vercelHost}`;
  }

  return `${baseUrl.replace(/\/$/, "")}/api/social-accounts/callback`;
}

/**
 * Builds the LinkedIn OAuth 2.0 authorization URL.
 * Throws a clean, user-safe error if LinkedIn configuration is missing.
 * Never generates an authorization URL with an empty client_id.
 */
export function getLinkedInAuthUrl(state: string, redirectUri?: string): string {
  const config = validateLinkedInConfig(redirectUri);
  if (!config.isConfigured || !config.clientId) {
    throw new Error(config.error || LINKEDIN_UNAVAILABLE_MESSAGE);
  }

  const finalRedirectUri = redirectUri || config.redirectUri;
  if (!finalRedirectUri) {
    throw new Error(LINKEDIN_UNAVAILABLE_MESSAGE);
  }

  const scopes = ["openid", "profile", "email", "w_member_social"].join(" ");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: finalRedirectUri,
    state,
    scope: scopes,
  });

  return `${LINKEDIN_AUTH_URL}?${params.toString()}`;
}

/**
 * Exchanges the authorization code for an access token.
 */
export async function exchangeLinkedInCode(
  code: string,
  redirectUri?: string,
  fetchFn: typeof fetch = fetch
): Promise<LinkedInTokenResponse> {
  const config = validateLinkedInConfig(redirectUri);
  if (!config.isConfigured || !config.clientId || !config.clientSecret) {
    throw new Error(config.error || LINKEDIN_UNAVAILABLE_MESSAGE);
  }

  const finalRedirectUri = redirectUri || config.redirectUri;

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: finalRedirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const response = await fetchFn(LINKEDIN_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    // Sanitize response to never leak credentials or internal stack
    throw new Error(`LinkedIn token exchange failed (${response.status}): ${errorText}`);
  }

  return response.json();
}

/**
 * Fetches the user profile info from the OpenID UserInfo endpoint.
 */
export async function fetchLinkedInUserInfo(
  accessToken: string,
  fetchFn: typeof fetch = fetch
): Promise<LinkedInUserInfo> {
  const response = await fetchFn(LINKEDIN_USERINFO_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to fetch LinkedIn user info (${response.status}): ${errorText}`);
  }

  return response.json();
}

/**
 * Refreshes an expired LinkedIn access token using a refresh token.
 */
export async function refreshLinkedInToken(
  refreshToken: string,
  fetchFn: typeof fetch = fetch
): Promise<LinkedInTokenResponse> {
  const config = validateLinkedInConfig();
  if (!config.isConfigured || !config.clientId || !config.clientSecret) {
    throw new Error(config.error || LINKEDIN_UNAVAILABLE_MESSAGE);
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const response = await fetchFn(LINKEDIN_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`LinkedIn token refresh failed (${response.status}): ${errorText}`);
  }

  return response.json();
}

