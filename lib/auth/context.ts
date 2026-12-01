import { cookies } from "next/headers";
import { getServerSupabaseClient } from "@/lib/supabase/server";
import {
  provisionAuthenticatedUser,
  type AuthenticatedProfile,
  type ProvisionedWorkspaceContext,
} from "@/lib/auth/provisioning";

export const ACTIVE_WORKSPACE_COOKIE = "sociq_active_workspace";

export class AuthenticationRequiredError extends Error {
  constructor() {
    super("Authentication is required.");
    this.name = "AuthenticationRequiredError";
  }
}

export class WorkspaceAccessDeniedError extends Error {
  constructor(message = "Access to the requested workspace is denied.") {
    super(message);
    this.name = "WorkspaceAccessDeniedError";
  }
}

/**
 * Safely retrieve the active workspace ID from the request cookies.
 * Returns null if executed outside of a request context or if no cookie is set.
 */
export async function getActiveWorkspaceIdFromCookies(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(ACTIVE_WORKSPACE_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the profile of the currently authenticated Supabase user from the
 * request session. Throws AuthenticationRequiredError when there is no valid,
 * verified user.
 *
 * `supabase.auth.getUser()` re-validates the JWT with the Supabase Auth server,
 * so the identity here is trustworthy (unlike a decoded-only session).
 */
export async function getAuthenticatedProfile(): Promise<AuthenticatedProfile> {
  const supabase = await getServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    throw new AuthenticationRequiredError();
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    null;
  const image =
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    null;

  return {
    id: user.id,
    email: user.email,
    name,
    image,
    createdAt: user.created_at ?? null,
  };
}

/**
 * Resolve the full authenticated workspace context: { user, workspace,
 * membership, allMemberships, allWorkspaces }.
 *
 * This:
 *   1. reads the verified Supabase user from the session,
 *   2. provisions/loads the profile,
 *   3. resolves the user's active/default workspace (checking the active cookie),
 *   4. verifies membership against the database.
 *
 * Authorization is derived from auth.uid() + membership only. Client-supplied
 * user/workspace ids are NEVER trusted for authorization.
 */
export async function getAuthenticatedContext(
  preferredWorkspaceId?: string | null,
): Promise<ProvisionedWorkspaceContext> {
  const profile = await getAuthenticatedProfile();
  const targetId =
    preferredWorkspaceId ?? (await getActiveWorkspaceIdFromCookies());
  return provisionAuthenticatedUser(profile, undefined, targetId);
}

export function unauthorizedResponse(
  message = "Authentication required",
): Response {
  return Response.json({ success: false, error: message }, { status: 401 });
}

export function forbiddenResponse(message = "Access denied"): Response {
  return Response.json({ success: false, error: message }, { status: 403 });
}
