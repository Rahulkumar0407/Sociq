import type { StorageBackend } from "@/lib/db/backend";
import { ensureStore } from "@/lib/db/connect";
import type { IMembership, IUser, IWorkspace } from "@/lib/types";
import { sendWelcomeEmail } from "@/lib/email";

/**
 * Window after the Supabase auth account creation in which provisioning still
 * treats the login as a fresh signup. The 0003_user_provisioning trigger
 * creates the profile (and workspace/membership) before the auth callback
 * runs, so `isNewUser` is false on the first real login; `created_at` is the
 * durable signal that the account itself is new.
 */
export const WELCOME_EMAIL_RECENT_SIGNUP_WINDOW_MS = 30 * 60 * 1000;

/**
 * Profile of the authenticated Supabase user, as provided by Supabase Auth.
 * `id` is the auth.users id and becomes the profiles primary key.
 * `createdAt` is the auth account creation timestamp (`user.created_at`).
 */
export interface AuthenticatedProfile {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  createdAt?: string | null;
}

function wasAuthAccountCreatedRecently(profile: AuthenticatedProfile): boolean {
  if (!profile.createdAt) return false;
  const createdAt = Date.parse(profile.createdAt);
  if (Number.isNaN(createdAt)) return false;
  return Date.now() - createdAt <= WELCOME_EMAIL_RECENT_SIGNUP_WINDOW_MS;
}

function isWelcomeEmailEligible(
  profile: AuthenticatedProfile,
  isNewUser: boolean,
): boolean {
  return isNewUser === true || wasAuthAccountCreatedRecently(profile);
}

/**
 * Send the welcome email after provisioning has fully resolved the
 * profile/workspace/membership. Delivery is best-effort: `sendWelcomeEmail`
 * never throws, and this guard ensures an unexpected provider failure can
 * never roll back or interrupt provisioning. The durable
 * `email_welcome_<userId>` key deduplicates repeat logins.
 */
async function sendWelcomeEmailIfEligible(input: {
  store: StorageBackend;
  user: IUser;
  workspace: IWorkspace;
  profile: AuthenticatedProfile;
  isNewUser: boolean;
}): Promise<void> {
  if (!isWelcomeEmailEligible(input.profile, input.isNewUser)) return;
  if (!input.user._id || !input.user.email) return;
  try {
    await sendWelcomeEmail({
      user: input.user,
      workspace: input.workspace,
      store: input.store,
    });
  } catch (err) {
    console.warn("[email] Welcome email error:", err);
  }
}

export interface ProvisionedWorkspaceContext {
  user: IUser;
  workspace: IWorkspace;
  membership: IMembership;
  allMemberships?: IMembership[];
  allWorkspaces?: IWorkspace[];
}

function workspaceName(profile: AuthenticatedProfile): string {
  return profile.name?.trim()
    ? `${profile.name.trim()}'s Workspace`
    : "Personal Workspace";
}

function workspaceSlug(user: IUser, profile: AuthenticatedProfile): string {
  const label = (profile.name?.trim() || profile.email.split("@")[0] || "personal")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "personal";
  return `${label}-workspace-${user._id!.slice(0, 8)}`;
}

/**
 * Resolve workspace context for a user. If `preferredWorkspaceId` is provided,
 * it is selected only if the user holds an active membership for it.
 * Otherwise, the primary owned workspace or first valid membership is selected.
 */
export async function resolveWorkspaceForUser(
  store: StorageBackend,
  user: IUser,
  preferredWorkspaceId?: string | null,
): Promise<
  | (Pick<ProvisionedWorkspaceContext, "workspace" | "membership"> & {
      allMemberships: IMembership[];
      allWorkspaces: IWorkspace[];
    })
  | null
> {
  const memberships = await store.listMembershipsForUser(user._id!);
  if (memberships.length === 0) return null;

  const allWorkspaces: IWorkspace[] = [];
  for (const m of memberships) {
    const ws = await store.getWorkspaceById(m.workspaceId);
    if (ws) allWorkspaces.push(ws);
  }

  // 1. If preferredWorkspaceId is specified and valid, use it.
  if (preferredWorkspaceId) {
    const preferredMem = memberships.find(
      (m) => m.workspaceId === preferredWorkspaceId,
    );
    if (preferredMem) {
      const preferredWs = allWorkspaces.find(
        (w) => w._id === preferredWorkspaceId,
      );
      if (preferredWs) {
        return {
          workspace: preferredWs,
          membership: preferredMem,
          allMemberships: memberships,
          allWorkspaces,
        };
      }
    }
  }

  // 2. Fall back to deterministic precedence: owned workspace first, then alpha.
  const ordered = [...memberships].sort((a, b) => {
    if (a.role === "owner" && b.role !== "owner") return -1;
    if (b.role === "owner" && a.role !== "owner") return 1;
    return a.workspaceId.localeCompare(b.workspaceId);
  });

  for (const membership of ordered) {
    const workspace = allWorkspaces.find((w) => w._id === membership.workspaceId);
    if (workspace) {
      return {
        workspace,
        membership,
        allMemberships: memberships,
        allWorkspaces,
      };
    }
  }
  return null;
}

/**
 * Idempotently provision the authenticated user:
 *   1. profile (bound to the Supabase auth user id)
 *   2. default workspace
 *   3. owner membership
 *
 * Runs against the privileged (service-role) backend so it can create the
 * bootstrap owner membership despite RLS. Safe to call on every login: existing
 * profile/workspace/membership are reused. Database unique constraints
 * (profiles.id, workspaces.slug, workspace_members(workspace_id,user_id)) make
 * this resilient to races. If the 0003 DB trigger has already provisioned the
 * user, this function simply resolves and returns the existing records.
 */
export async function provisionAuthenticatedUser(
  profile: AuthenticatedProfile,
  backend?: StorageBackend,
  preferredWorkspaceId?: string | null,
): Promise<ProvisionedWorkspaceContext> {
  const store = backend ?? (await ensureStore());
  await store.init();
  const email = profile.email.trim().toLowerCase();
  if (!email) throw new Error("Authenticated users must have an email address.");
  if (!profile.id) throw new Error("Authenticated users must have an id.");

  let user = await store.getUserById(profile.id);
  if (!user) {
    user = await store.getUserByEmail(email);
  }
  let isNewUser = false;
  if (!user) {
    try {
      user = await store.createUser({
        _id: profile.id,
        email,
        name: profile.name?.trim() || undefined,
        avatarUrl: profile.image || undefined,
      });
      isNewUser = true;
    } catch {
      user = (await store.getUserById(profile.id)) ?? (await store.getUserByEmail(email));
      if (!user) throw new Error("Unable to provision authenticated user.");
    }
  }

  const existing = await resolveWorkspaceForUser(store, user, preferredWorkspaceId);
  if (existing) {
    await sendWelcomeEmailIfEligible({
      store,
      user,
      workspace: existing.workspace,
      profile,
      isNewUser,
    });
    return { user, ...existing };
  }

  const slug = workspaceSlug(user, profile);
  let workspace = await store.getWorkspaceBySlug(slug);
  if (!workspace) {
    try {
      workspace = await store.createWorkspace({
        name: workspaceName(profile),
        slug,
        ownerId: user._id!,
      });
    } catch {
      workspace = await store.getWorkspaceBySlug(slug);
      if (!workspace) throw new Error("Unable to provision default workspace.");
    }
  }

  let membership = await store.getMembership(user._id!, workspace._id!);
  if (!membership) {
    try {
      membership = await store.createMembership({
        userId: user._id!,
        workspaceId: workspace._id!,
        role: "owner",
      });
    } catch {
      membership = await store.getMembership(user._id!, workspace._id!);
      if (!membership) throw new Error("Unable to provision workspace membership.");
    }
  }

  await sendWelcomeEmailIfEligible({
    store,
    user,
    workspace,
    profile,
    isNewUser,
  });

  return {
    user,
    workspace,
    membership,
    allMemberships: [membership],
    allWorkspaces: [workspace],
  };
}
