import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { computeReminderAt, DEFAULT_REMINDER_OFFSET_MINUTES } from "@/lib/publication/lifecycle";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import type { IPublication, PublicationStatus, SocialPlatform } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status");
    const platformParam = searchParams.get("platform");
    const limitParam = searchParams.get("limit");

    const store = await ensureStore();
    await store.init();

    let statusFilter: PublicationStatus | PublicationStatus[] | undefined;
    if (statusParam) {
      if (statusParam.includes(",")) {
        statusFilter = statusParam.split(",") as PublicationStatus[];
      } else {
        statusFilter = statusParam as PublicationStatus;
      }
    }

    const publications = await store.listPublications(workspaceId, {
      status: statusFilter,
      platform: platformParam ? (platformParam as SocialPlatform) : undefined,
      limit: limitParam ? parseInt(limitParam, 10) : undefined,
    });

    return Response.json({ success: true, publications });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    let body: {
      contentVariantId?: string;
      contentId?: string;
      platform?: SocialPlatform;
      scheduledAt?: string;
      reminderOffsetMinutes?: number;
      deliveryMode?: "assisted" | "api";
      text?: string;
      customText?: string;
      idea?: string;
      metadata?: Record<string, unknown>;
    };

    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const exactText = (body.customText ?? body.text ?? "").trim();
    let variantId = body.contentVariantId;
    let contentId = body.contentId;
    let variant: any = null;

    if (variantId) {
      variant = await store.getContentVariantById(workspaceId, variantId);
      if (!variant) {
        return Response.json(
          { success: false, error: "Content variant not found in active workspace." },
          { status: 404 },
        );
      }
      // If user provided modified/exact text, persist it directly to the variant
      if (exactText && exactText !== variant.text) {
        variant = await store.updateContentVariant(workspaceId, variant._id!, {
          text: exactText,
          characterCount: exactText.length,
        });
      }
    } else if (exactText && body.platform) {
      // Direct creation with exact text without re-calling any LLM
      const content = await store.createContent(workspaceId, {
        workspaceId,
        title: body.idea || exactText.slice(0, 80),
        canonicalText: exactText,
        status: "ready",
      });
      contentId = content._id!;
      const format =
        body.platform === "linkedin"
          ? "linkedin_post"
          : body.platform === "instagram"
          ? "instagram_caption"
          : "x_post";
      variant = await store.createContentVariant(workspaceId, {
        workspaceId,
        contentId: content._id!,
        platform: body.platform,
        format,
        text: exactText,
        characterCount: exactText.length,
        metadata: { toneScore: 10 },
      });
      variantId = variant._id!;
    } else {
      return Response.json(
        { success: false, error: "contentVariantId or post text is required." },
        { status: 400 },
      );
    }

    const platform = body.platform || variant.platform;
    const deliveryMode = body.deliveryMode || "assisted";
    let scheduledAt: Date | undefined;
    let reminderAt: Date | undefined;
    let initialStatus: PublicationStatus = "draft";

    if (body.scheduledAt) {
      scheduledAt = new Date(body.scheduledAt);
      if (isNaN(scheduledAt.getTime())) {
        return Response.json(
          { success: false, error: "Invalid scheduledAt date format." },
          { status: 400 },
        );
      }
      if (scheduledAt.getTime() <= Date.now()) {
        return Response.json(
          { success: false, error: "Scheduled time must be in the future." },
          { status: 400 },
        );
      }

      const offsetMinutes = body.reminderOffsetMinutes ?? DEFAULT_REMINDER_OFFSET_MINUTES;
      reminderAt = computeReminderAt(scheduledAt, offsetMinutes);
      initialStatus = "scheduled";
    }

    const pub = await store.createPublication(workspaceId, {
      workspaceId,
      contentId: body.contentId || variant.contentId,
      contentVariantId: variant._id!,
      platform,
      deliveryMode,
      status: initialStatus,
      scheduledAt,
      metadata: {
        ...body.metadata,
        customEditedText: exactText || undefined,
      },
    });

    // Log publication activity
    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: new Date(),
      event: initialStatus === "scheduled" ? "publication_scheduled" : "publication_created",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        scheduledAt: pub.scheduledAt,
        reminderAt: pub.reminderAt,
        deliveryMode: pub.deliveryMode,
      },
    });

    // Enqueue corresponding automation job
    if (initialStatus === "scheduled" && pub._id) {
      try {
        if (pub.deliveryMode === "api" && pub.scheduledAt) {
          await enqueuePublishJob(workspaceId, pub._id, pub.scheduledAt, store);
        } else if (pub.deliveryMode === "assisted" && pub.reminderAt) {
          await enqueueReminderJob(workspaceId, pub._id, pub.reminderAt, store);
        }
      } catch (queueErr) {
        console.warn("Failed to enqueue automation job for publication:", queueErr);
      }
    }

    return Response.json({ success: true, publication: pub }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
