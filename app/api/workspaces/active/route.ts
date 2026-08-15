import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import {
  ACTIVE_WORKSPACE_COOKIE,
  AuthenticationRequiredError,
  forbiddenResponse,
  getAuthenticatedProfile,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { resolveWorkspaceForUser } from "@/lib/auth/provisioning";
import { ensureStore } from "@/lib/db/connect";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const profile = await getAuthenticatedProfile();
    const body = (await req.json()) as { workspaceId?: string };
    const targetId = body?.workspaceId?.trim();

    if (!targetId) {
      return Response.json(
        { success: false, error: "Missing workspaceId in request body." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const user =
      (await store.getUserById(profile.id)) ??
      (await store.getUserByEmail(profile.email.toLowerCase()));

    if (!user) {
      return unauthorizedResponse("User profile not found.");
    }

    const resolved = await resolveWorkspaceForUser(store, user, targetId);
    if (!resolved || resolved.workspace._id !== targetId) {
      return forbiddenResponse(
        "You do not have permission to access the requested workspace.",
      );
    }

    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_WORKSPACE_COOKIE, targetId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });

    return Response.json({
      success: true,
      activeWorkspace: {
        id: resolved.workspace._id,
        name: resolved.workspace.name,
        slug: resolved.workspace.slug,
        role: resolved.membership.role,
      },
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return unauthorizedResponse();
    }
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
