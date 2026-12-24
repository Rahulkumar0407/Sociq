import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { connectToDatabase } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import { generateContentFromIdea } from "@/lib/content/generator";
import { AIProviderRequiredError, LLMUnavailableError } from "@/lib/llm/client";
import { resolveRequestUserLLMCredentials } from "@/lib/security/transientUserLlmCredentials";
import { getSafeErrorMessage } from "@/lib/utils/errors";
import {
  PlatformAvailabilityError,
  normalizeRequestedPlatforms,
  platformErrorBody,
} from "@/lib/platformAvailability";
import type { IGenerateContentRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can generate content.");
    }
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

    // Explicit x/instagram (or any non-active platform) is rejected here,
    // before any idea/content row is persisted. Omitted platforms normalize
    // to ["linkedin"] only. Generated output is validated against the same
    // normalized set inside the generator.
    try {
      normalizeRequestedPlatforms(body.platforms, "generate content");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus },
        );
      }
      throw platformError;
    }

    try {
      // Browser-local keys (when sent) are used transiently for this request
      // only and are never stored server-side; otherwise falls back to any
      // legacy server-stored credentials.
      const userCredentials = await resolveRequestUserLLMCredentials(
        req,
        user._id!,
        workspace._id!,
      );
      const result = await generateContentFromIdea({
        workspaceId: workspace._id!,
        request: body,
        backend,
        userId: user._id,
        userCredentials,
      });

      return Response.json({
        success: true,
        data: result,
      });
    } catch (genError) {
      if (genError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(genError),
          { status: genError.httpStatus },
        );
      }
      if (
        genError instanceof AIProviderRequiredError ||
        (genError instanceof LLMUnavailableError &&
          (genError.errorCode === "AI_PROVIDER_REQUIRED" ||
            genError.errorCode === "LLM_USER_CREDENTIALS_REQUIRED"))
      ) {
        return Response.json(
          {
            success: false,
            code: "AI_PROVIDER_REQUIRED",
            errorCode: "AI_PROVIDER_REQUIRED",
            error: getSafeErrorMessage(
              genError,
              "Add a Groq or Gemini API key in Settings to generate content.",
            ),
          },
          { status: 422 },
        );
      }
      const msg = (genError as Error)?.message || "Content generation failed.";
      const isClientError = msg.includes("Invalid generation request");
      const isLLMUnavailable = genError instanceof LLMUnavailableError;
      const errorCode = isLLMUnavailable
        ? (genError as LLMUnavailableError).errorCode
        : undefined;

      return Response.json(
        {
          success: false,
          error: getSafeErrorMessage(genError, "Content generation failed."),
          ...(errorCode ? { code: errorCode } : {}),
        },
        { status: isClientError ? 400 : isLLMUnavailable ? 503 : 500 },
      );
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof PlatformAvailabilityError) {
      return Response.json(
        platformErrorBody(error),
        { status: error.httpStatus },
      );
    }

    return Response.json(
      {
        success: false,
        error: getSafeErrorMessage(error, "Internal server error."),
      },
      { status: 500 },
    );
  }
}
