// Follow Deno and Supabase Edge Function conventions
// Setup type definitions for built-in Supabase Runtime APIs
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const RETRY_DELAYS_SECONDS = [60, 300, 900, 1800];
const DEFAULT_MAX_ATTEMPTS = 5;

interface AutomationJobRow {
  id: string;
  workspace_id: string;
  job_type: string;
  status: string;
  publication_id: string | null;
  run_at: string;
  attempts: number;
  max_attempts: number;
  payload: Record<string, unknown> | null;
}

Deno.serve(async (req: Request) => {
  // CORS Preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
      },
    });
  }

  const startTime = Date.now();

  try {
    // 1. Verify Authentication / Secret
    const cronSecret = Deno.env.get("CRON_SECRET");
    const authHeader = req.headers.get("Authorization");
    const cronHeader = req.headers.get("x-cron-secret");

    if (!cronSecret) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized: CRON_SECRET is not configured." }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }
    const isBearerValid = authHeader === `Bearer ${cronSecret}`;
    const isHeaderValid = cronHeader === cronSecret;
    if (!isBearerValid && !isHeaderValid) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized: Invalid invocation secret." }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }

    // 2. Initialize Supabase Admin Client
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing Supabase configuration." }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false },
    });

    const workerId = `edge_${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const appUrl = Deno.env.get("APP_URL") || Deno.env.get("NEXT_PUBLIC_APP_URL");

    // 3. Workspace Sweep: identify workspaces due for autonomous cycles in AUTO mode
    const { data: dueAgentStates } = await supabase
      .from("agent_state")
      .select("workspace_id, automation_mode, automation_interval_minutes, next_automation_run_at")
      .eq("automation_mode", "autonomous")
      .or(`next_automation_run_at.is.null,next_automation_run_at.lte.${nowIso}`)
      .limit(10);

    if (dueAgentStates && dueAgentStates.length > 0) {
      for (const wsState of dueAgentStates) {
        const intervalMins = wsState.automation_interval_minutes || 30;
        const nextRun = new Date(Date.now() + intervalMins * 60 * 1000).toISOString();

        // Advance next_automation_run_at
        await supabase
          .from("agent_state")
          .update({ next_automation_run_at: nextRun, updated_at: nowIso })
          .eq("workspace_id", wsState.workspace_id);

        // Enqueue autonomous_cycle job if none is currently queued or processing
        const { data: existingJobs } = await supabase
          .from("automation_jobs")
          .select("id")
          .eq("workspace_id", wsState.workspace_id)
          .eq("job_type", "autonomous_cycle")
          .in("status", ["queued", "processing"])
          .limit(1);

        if (!existingJobs || existingJobs.length === 0) {
          await supabase.from("automation_jobs").insert({
            workspace_id: wsState.workspace_id,
            job_type: "autonomous_cycle",
            status: "queued",
            run_at: nowIso,
            max_attempts: 3,
            payload: { triggered_by: "supabase_cron_sweep" },
          });
        }
      }
    }

    // 4. Atomically claim queued jobs using PostgreSQL stored procedure.
    //
    // CRITICAL FIX: this function has branches for `reminder`,
    // `notification` and `autonomous_cycle` and NONE for `publish`. It used to
    // claim every job type, so a claimed `publish` job fell straight through
    // to "mark completed" at the bottom of the loop — the job was marked done
    // and the post was NEVER published. Scheduled publishing was silently dead
    // on this path.
    //
    // Two independent guards, because the first depends on a migration having
    // been applied:
    //   (a) ask the RPC for only the types this function can service
    //       (needs migration 0012's `p_job_types` parameter);
    //   (b) re-check the type after claiming and RELEASE anything else back to
    //       `queued` rather than completing it.
    // Guard (b) alone is enough to fix the bug; (a) avoids the churn.
    const HANDLED_JOB_TYPES = ["reminder", "notification", "autonomous_cycle"];
    const { data: claimed, error: claimErr } = await supabase.rpc("claim_automation_jobs", {
      p_worker_id: workerId,
      p_batch_size: 10,
      p_job_types: HANDLED_JOB_TYPES,
    });

    if (claimErr) {
      throw new Error(`claim_automation_jobs failed: ${claimErr.message}`);
    }

    const jobs = (claimed as AutomationJobRow[]) || [];
    let completedCount = 0;
    let failedCount = 0;
    let deadLetterCount = 0;

    // 5. Process claimed jobs
    for (const job of jobs) {
      try {
        if (job.job_type === "reminder" && job.publication_id) {
          // Fetch publication
          const { data: pub } = await supabase
            .from("publications")
            .select("id, workspace_id, platform, status, scheduled_at, delivery_mode, content_id, content_variant_id")
            .eq("id", job.publication_id)
            .eq("workspace_id", job.workspace_id)
            .single();

          // Idempotency: only transition if still scheduled
          if (pub && pub.status === "scheduled") {
            await supabase
              .from("publications")
              .update({
                status: "ready_to_publish",
                ready_at: nowIso,
              })
              .eq("id", pub.id);

            // Log activity
            await supabase.from("activities").insert({
              workspace_id: job.workspace_id,
              event: "publication_ready",
              post_id: pub.id,
              metadata: {
                publicationId: pub.id,
                platform: pub.platform,
                scheduledAt: pub.scheduled_at,
                deliveryMode: pub.delivery_mode,
                automationJobId: job.id,
              },
            });

            // Decoupled notification job: enqueue for independent processing
            await supabase.from("automation_jobs").insert({
              workspace_id: job.workspace_id,
              job_type: "notification",
              status: "queued",
              publication_id: pub.id,
              run_at: nowIso,
              max_attempts: 3,
              payload: {
                event: "publication_ready_notification",
                platform: pub.platform,
                scheduledAt: pub.scheduled_at,
                title: "Post Ready to Publish",
                message: `Your scheduled ${pub.platform} post is now ready to publish.`,
              },
            });
          }
        } else if (job.job_type === "notification") {
          // Handle decoupled notification delivery
          await supabase.from("activities").insert({
            workspace_id: job.workspace_id,
            event: "notification_sent",
            post_id: job.publication_id,
            metadata: {
              jobId: job.id,
              ...job.payload,
            },
          });
        } else if (job.job_type === "autonomous_cycle") {
          // If APP_URL is provided, trigger the server-side autonomous engine
          if (appUrl) {
            const resp = await fetch(`${appUrl}/api/agent/run?workspaceId=${job.workspace_id}`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(cronSecret ? { Authorization: `Bearer ${cronSecret}` } : {}),
              },
            });
            if (!resp.ok) {
              const errBody = await resp.text().catch(() => "");
              throw new Error(`Autonomous cycle HTTP trigger failed (${resp.status}): ${errBody.slice(0, 200)}`);
            }
          }

          // Update agent_state last_run_at
          await supabase
            .from("agent_state")
            .update({ last_run_at: nowIso, updated_at: nowIso })
            .eq("workspace_id", job.workspace_id);
        }

        // Guard (b): a job type this function cannot service must be put back
        // on the queue untouched, NOT marked completed. The app dispatcher
        // (/api/cron/publish) owns publishing, and it checks publication status
        // before sending, so re-queueing is safe.
        if (!HANDLED_JOB_TYPES.includes(job.job_type)) {
          await supabase
            .from("automation_jobs")
            .update({
              status: "queued",
              locked_at: null,
              locked_by: null,
              started_at: null,
              // Undo the attempt this claim consumed, so releasing does not
              // burn one of the job's retry budgets.
              attempts: Math.max(0, (job.attempts || 1) - 1),
              last_error: `released by process-automation: job type '${job.job_type}' is not handled here`,
              updated_at: nowIso,
            })
            .eq("id", job.id);
          continue;
        }

        // Mark completed
        await supabase
          .from("automation_jobs")
          .update({
            status: "completed",
            completed_at: nowIso,
            locked_at: null,
            locked_by: null,
            updated_at: nowIso,
          })
          .eq("id", job.id);

        completedCount++;
      } catch (err) {
        const errorMsg = (err as Error).message;
        const attempts = job.attempts || 1;
        const maxAttempts = job.max_attempts || DEFAULT_MAX_ATTEMPTS;

        if (attempts >= maxAttempts) {
          deadLetterCount++;
          await supabase
            .from("automation_jobs")
            .update({
              status: "dead_letter",
              failed_at: nowIso,
              last_error: errorMsg,
              locked_at: null,
              locked_by: null,
              updated_at: nowIso,
            })
            .eq("id", job.id);
        } else {
          failedCount++;
          const delayIdx = Math.min(attempts - 1, RETRY_DELAYS_SECONDS.length - 1);
          const delaySeconds = RETRY_DELAYS_SECONDS[Math.max(0, delayIdx)];
          const nextRunAt = new Date(Date.now() + delaySeconds * 1000).toISOString();

          await supabase
            .from("automation_jobs")
            .update({
              status: "queued",
              run_at: nextRunAt,
              failed_at: nowIso,
              last_error: errorMsg,
              locked_at: null,
              locked_by: null,
              updated_at: nowIso,
            })
            .eq("id", job.id);
        }
      }
    }


    return new Response(
      JSON.stringify({
        success: true,
        workerId,
        claimedCount: jobs.length,
        completedCount,
        failedCount,
        deadLetterCount,
        durationMs: Date.now() - startTime,
      }),
      {
        headers: { "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: (err as Error).message,
        durationMs: Date.now() - startTime,
      }),
      {
        headers: { "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});
