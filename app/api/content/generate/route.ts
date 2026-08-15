import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { connectToDatabase } from "@/lib/db/connect";
import { generateContentFromIdea } from "@/lib/content/generator";
import type { IGenerateContentRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { user, workspace } = await getAuthenticatedContext();
    const backend = await connectToDatabase();

    let body: IGenerateContentRequest;
    try {
      body = (await req.json()) as IGenerateContentRequest;
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON body provided." },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return Response.json(
        { success: false, error: "Request payload must be an object." },
        { status: 400 },
      );
    }

    if (!body.idea || typeof body.idea !== "string" || body.idea.trim().length < 3) {
      return Response.json(
        { success: false, error: "Field 'idea' is required and must be at least 3 characters." },
        { status: 400 },
      );
    }

    try {
      const result = await generateContentFromIdea({
        workspaceId: workspace._id!,
        request: body,
        backend,
        userId: user._id,
      });

      return Response.json({
        success: true,
        data: result,
      });
    } catch (genError) {
      const msg = (genError as Error)?.message || "Content generation failed.";
      const isClientError = msg.includes("Invalid generation request");
      return Response.json(
        { success: false, error: msg },
        { status: isClientError ? 400 : 500 },
      );
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();

    const msg = (error as Error)?.message || "Internal server error";
    return Response.json(
      { success: false, error: `Internal Server Error: ${msg}` },
      { status: 500 },
    );
  }
}
