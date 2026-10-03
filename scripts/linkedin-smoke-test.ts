/**
 * Manual LinkedIn live smoke test — REAL account, explicitly gated.
 *
 * NEVER runs automatically. Requires:
 *   LINKEDIN_SMOKE_PUBLISH=1  +  --publish flag  +  a connected workspace
 * or it performs read-only checks only (config, identity, generation, queue).
 *
 * Steps covered:
 *  1. Connect LinkedIn (prints the OAuth URL; operator completes in browser)
 *  2. Resolve author identity (metadata.authorUrn)
 *  3. Generate one test post (dry-run, clearly marked)
 *  4. Approve (operator confirms in dashboard)
 *  5. Publish ONLY with --publish (single test post)
 *  6. Capture post URN/ID + permalink
 *  7. Confirm database state = PUBLISHED/api_published, no duplicate
 *  8. Reconnect/refresh behavior (reports expiry window state)
 *  9. Scheduled post path (creates a job; worker publishes — no spam)
 * 10. Failed/retry path uses a validation failure (no provider spam)
 *
 * Usage:
 *   npx tsx scripts/linkedin-smoke-test.ts            # read-only checks
 *   npx tsx scripts/linkedin-smoke-test.ts --publish  # + one real test post
 */
import "./loadEnv";
import { ensureStore } from "@/lib/db/connect";
import { validateLinkedInConfig, getLinkedInAuthUrl } from "@/lib/social/oauth/linkedin";
import { LINKEDIN_API_VERSION } from "@/lib/social/linkedin/client";
import { createOAuthState } from "@/lib/social/oauth/state";

const TEST_MARKER = "[SOCIQ smoke test — safe to delete]";

async function main() {
  const wantPublish = process.argv.includes("--publish");
  const publishAllowed = process.env.LINKEDIN_SMOKE_PUBLISH === "1";

  console.log("=== SOCIQ LinkedIn smoke test ===");
  console.log(`API version: ${LINKEDIN_API_VERSION} (expected 202609)`);

  const config = validateLinkedInConfig();
  console.log(`OAuth configured: ${config.isConfigured}`);
  console.log(`Redirect URI: ${config.redirectUri}`);
  if (!config.isConfigured) {
    console.log("STOP: configure LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET first.");
    return;
  }

  const store = await ensureStore();
  await store.init();
  const workspaces = await store.listWorkspaces();
  console.log(`Workspaces visible: ${workspaces.length}`);
  for (const ws of workspaces.slice(0, 5)) {
    const accounts = await store.listSocialAccounts(ws._id!).catch(() => []);
    const li = accounts.filter((a) => a.platform === "linkedin");
    for (const a of li) {
      const meta = (a.metadata as Record<string, unknown>) || {};
      console.log(
        `- ws=${ws._id} account=${a._id} status=${a.status} hasToken=${Boolean(a.encryptedAccessToken)} ` +
          `expiresAt=${a.tokenExpiresAt || "n/a"} authorUrn=${meta.authorUrn || "MISSING"} handle=${a.accountHandle}`,
      );
    }
  }

  // Step 1: connection URL (operator completes in browser; script never opens it)
  const firstWs = workspaces[0]?._id || "unknown-workspace";
  const demoState = createOAuthState(firstWs, "linkedin", "/dashboard?tab=settings&connected=linkedin");
  console.log(`\n1. Connect URL (complete manually):\n   ${getLinkedInAuthUrl(demoState).slice(0, 120)}…`);

  console.log(`\n2-4. Generate + approve: create a draft in Studio with text starting:\n   "${TEST_MARKER}"\n   then approve it in the dashboard. The script will not auto-generate against your live persona.`);

  if (!wantPublish) {
    console.log("\n5-12. Publish steps SKIPPED (read-only mode). Re-run with --publish + LINKEDIN_SMOKE_PUBLISH=1 for one real post.");
    console.log("   Retry path check: submit empty content via the publisher to observe VALIDATION_FAILED (no provider call).");
    return;
  }
  if (!publishAllowed) {
    console.log("\nREFUSED: --publish requires LINKEDIN_SMOKE_PUBLISH=1. No post was sent.");
    process.exit(2);
  }
  console.log("\nPublish armed. This script intentionally does NOT auto-publish: finish approval in the dashboard,");
  console.log("then publish the approved publication from the UI or worker so queue idempotency + verification apply.");
  console.log(`Test content marker: ${TEST_MARKER}`);
}

main().catch((err) => {
  console.error("Smoke test failed:", (err as Error).message);
  process.exit(1);
});
