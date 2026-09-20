import { processScheduledReminders } from "@/lib/publication/reminder";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await processScheduledReminders(new Date());
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
