import { NextRequest } from "next/server";
import { processAutomationBatch } from "@/lib/automation/dispatcher";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.get("Authorization");
    const cronHeader = req.headers.get("x-cron-secret");

    // If CRON_SECRET is set, require either Bearer auth or x-cron-secret header
    if (cronSecret) {
      const isBearerValid = authHeader === `Bearer ${cronSecret}`;
      const isHeaderValid = cronHeader === cronSecret;
      if (!isBearerValid && !isHeaderValid) {
        return Response.json(
          { success: false, error: "Unauthorized: Invalid invocation secret." },
          { status: 401 },
        );
      }
    }

    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get("workspaceId") || undefined;
    const batchSize = searchParams.get("batchSize")
      ? parseInt(searchParams.get("batchSize")!, 10)
      : undefined;

    const result = await processAutomationBatch({
      workspaceId,
      batchSize,
    });

    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
