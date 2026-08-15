import {
  AuthenticationRequiredError,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    const activeId = ctx.workspace._id;

    const memberships = ctx.allMemberships ?? [ctx.membership];
    const workspaces = ctx.allWorkspaces ?? [ctx.workspace];

    const list = workspaces.map((ws) => {
      const mem = memberships.find((m) => m.workspaceId === ws._id);
      return {
        id: ws._id,
        name: ws.name,
        slug: ws.slug,
        ownerId: ws.ownerId,
        role: mem?.role ?? "viewer",
        isActive: ws._id === activeId,
      };
    });

    return Response.json({
      success: true,
      activeWorkspaceId: activeId,
      workspaces: list,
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
