import { ensureStore } from "@/lib/db/connect";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";

import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = checkRateLimit(`notifications:${getClientIp(req)}`, 60, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { success: false, error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }
  try {
    const { workspace } = await getAuthenticatedContext();
    const store = await ensureStore();
    const url = new URL(req.url);
    const unreadOnly = url.searchParams.get("unread") === "true";

    const [notifications, unreadCount] = await Promise.all([
      store.listInAppNotifications(workspace._id!, {
        limit: 50,
        unreadOnly,
      }),
      store.getUnreadNotificationCount(workspace._id!),
    ]);

    return Response.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const store = await ensureStore();
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      notificationId?: string;
    };

    if (body.action === "mark_all_read") {
      await store.markAllInAppNotificationsRead(workspace._id!);
    } else if (body.action === "mark_read" && body.notificationId && typeof body.notificationId === "string") {
      // Validate notificationId format
      const trimmedId = body.notificationId.trim();
      if (!trimmedId || trimmedId.length > 128) {
        return Response.json({ success: false, error: "Invalid notification ID" }, { status: 400 });
      }
      await store.markInAppNotificationRead(workspace._id!, trimmedId);
    } else {
      return Response.json(
        { success: false, error: "Invalid action. Supported: 'mark_read', 'mark_all_read'" },
        { status: 400 },
      );
    }

    const unreadCount = await store.getUnreadNotificationCount(workspace._id!);

    return Response.json({
      success: true,
      unreadCount,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
