import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import type { IPersona } from "@/lib/types";

export const dynamic = "force-dynamic";

export function getDefaultPersona(workspaceId: string, name = "Creator"): Omit<IPersona, "_id" | "createdAt" | "updatedAt"> {
  return {
    workspaceId,
    name,
    bio: "Autonomous systems architect & technical authority building next-gen software.",
    expertise: ["AI agents", "LLM infrastructure", "developer tools", "systems engineering"],
    targetAudience: "Engineers, builders, and technical founders",
    tone: "analytical",
    writingStyle: "editorial",
    systemPrompt: `Core Philosophy: "Ignore the hype. Explain what actually changed."\nTone: Analytical, concise, code-literate, objective, direct.\nAvoid generic motivational platitudes and exaggerated claims.`,
    rules: [
      "Avoid generic motivational fluff or hype adjectives (game-changing, groundbreaking)",
      "Explain the concrete mechanism and technical delta",
      "Keep posts concise and grounded in verifiable evidence",
      "Max 1-2 functional emojis per post",
    ],
  };
}

export async function GET() {
  try {
    const { workspace, user } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    let persona = await store.getPersona(workspaceId);
    if (!persona) {
      // Lazy-initialize default persona for the workspace
      const defaultData = getDefaultPersona(workspaceId, user.name || "Creator");
      persona = await store.savePersona(workspaceId, defaultData);
    }

    return Response.json({ success: true, persona });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function PUT(req: Request) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can update persona settings.");
    }
    const workspaceId = workspace._id!;

    let body: Partial<IPersona>;
    try {
      body = (await req.json()) as Partial<IPersona>;
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return Response.json(
        { success: false, error: "Request payload must be an object." },
        { status: 400 },
      );
    }

    // Validation
    if (body.name !== undefined && (typeof body.name !== "string" || body.name.trim().length === 0)) {
      return Response.json(
        { success: false, error: "Persona name cannot be empty." },
        { status: 400 },
      );
    }
    if (body.expertise !== undefined && !Array.isArray(body.expertise)) {
      return Response.json(
        { success: false, error: "Expertise must be an array of strings." },
        { status: 400 },
      );
    }
    if (body.rules !== undefined && !Array.isArray(body.rules)) {
      return Response.json(
        { success: false, error: "Rules must be an array of strings." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    let existing = await store.getPersona(workspaceId);
    let updated: IPersona;

    if (!existing) {
      const defaultData = getDefaultPersona(workspaceId, body.name || "Creator");
      updated = await store.savePersona(workspaceId, {
        ...defaultData,
        ...body,
        workspaceId,
      });
    } else {
      updated = await store.updatePersona(workspaceId, {
        ...body,
        workspaceId,
      });
    }

    return Response.json({ success: true, persona: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
