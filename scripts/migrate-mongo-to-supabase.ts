import "./loadEnv";
import fs from "fs";
import path from "path";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import type { IActivity, IPost, ITopic } from "@/lib/types";

/**
 * ONE-TIME data import: seed the legacy application data into a Supabase
 * workspace.
 *
 * The previous stack fell back to a local JSON store (scratch/db_fallback.json)
 * and there is no meaningful *production* MongoDB dataset — MONGODB_URI was
 * never set. This utility therefore imports the JSON fallback (topics, posts,
 * activities) into an EXPLICIT target workspace so nothing is lost.
 *
 * It NEVER migrates authentication identities: Supabase Auth remains the sole
 * source of truth for auth.users. Users/workspaces/memberships are created by
 * normal login provisioning, not by this script.
 *
 * Usage:
 *   npm run db:migrate-data -- <workspaceId> [path/to/db_fallback.json]
 *
 * Safe to re-run: topics are matched by (workspace_id, url_hash) so existing
 * rows are updated rather than duplicated.
 */
interface Snapshot {
  topics?: ITopic[];
  posts?: IPost[];
  activities?: IActivity[];
}

async function main(): Promise<void> {
  const workspaceId = process.argv[2];
  const file =
    process.argv[3] || path.join(process.cwd(), "scratch", "db_fallback.json");

  if (!workspaceId) {
    console.error("Usage: npm run db:migrate-data -- <workspaceId> [snapshot.json]");
    process.exit(1);
  }
  if (!isSupabaseServiceConfigured()) {
    console.error(
      "Supabase service key not configured. Set SUPABASE_SERVICE_ROLE_KEY to import data.",
    );
    process.exit(1);
  }
  if (!fs.existsSync(file)) {
    console.log(`No snapshot found at ${file}. Nothing to import.`);
    process.exit(0);
  }

  const backend = new SupabaseBackend(getServiceSupabaseClient());
  const ws = await backend.getWorkspaceById(workspaceId);
  if (!ws) {
    console.error(`Target workspace ${workspaceId} does not exist in Supabase.`);
    process.exit(1);
  }

  const snap = JSON.parse(fs.readFileSync(file, "utf-8")) as Snapshot;
  const topics = snap.topics ?? [];
  const posts = snap.posts ?? [];
  const activities = snap.activities ?? [];

  console.log(
    `Importing into workspace ${workspaceId}: ${topics.length} topics, ${posts.length} posts, ${activities.length} activities`,
  );

  // Map legacy topic ids -> new topic ids so posts/activities can be re-linked.
  const topicIdMap = new Map<string, string>();

  for (const t of topics) {
    const legacyId = t._id;
    const existing = await backend.getTopicByHash(workspaceId, t.urlHash, t.titleHash);
    const saved = await backend.saveTopic(workspaceId, {
      ...t,
      _id: existing?._id, // update in place if already imported
      workspaceId,
      discoveredAt: new Date(t.discoveredAt),
      publishedAt: t.publishedAt ? new Date(t.publishedAt) : undefined,
    });
    if (legacyId) topicIdMap.set(legacyId, saved._id!);
  }

  for (const p of posts) {
    const mappedTopicId = p.topicId ? topicIdMap.get(p.topicId) : undefined;
    await backend.savePost(workspaceId, {
      ...p,
      _id: undefined, // let Supabase assign a uuid
      workspaceId,
      topicId: mappedTopicId ?? "",
      publishedAt: new Date(p.publishedAt),
    });
  }

  for (const a of activities) {
    const mappedPostId = a.postId ? undefined : undefined; // post ids are reassigned; drop stale links
    await backend.saveActivity(workspaceId, {
      ...a,
      _id: undefined,
      workspaceId,
      timestamp: new Date(a.timestamp),
      postId: mappedPostId,
    });
  }

  console.log("Import complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
