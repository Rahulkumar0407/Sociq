import type { StorageBackend } from "@/lib/db/backend";
import { STORY_CATEGORIES } from "@/lib/types";
import type { IPersonaStory, StoryCategory } from "@/lib/types";

export interface StoryInput {
  category?: string;
  title?: string;
  detail?: string;
  metrics?: string;
  tags?: string[] | string;
  isPublic?: boolean;
}

export interface ValidatedStoryInput {
  category: StoryCategory;
  title: string;
  detail: string;
  metrics?: string;
  tags: string[];
  isPublic: boolean;
}

function normalizeTags(tags: StoryInput["tags"]): string[] {
  const list = Array.isArray(tags)
    ? tags
    : typeof tags === "string"
      ? tags.split(",")
      : [];
  const seen = new Set<string>();
  for (const t of list) {
    const v = t.trim().toLowerCase().slice(0, 40);
    if (v) seen.add(v);
    if (seen.size >= 12) break;
  }
  return [...seen];
}

/**
 * Validates user-supplied story fields. Stories are USER-PROVIDED FACTS —
 * this validates shape/bounds only, never invents content.
 */
export function validateStoryInput(input: unknown): ValidatedStoryInput {
  const src = ((input || {}) as StoryInput);
  const category = (src.category || "").toUpperCase().trim();
  if (!(STORY_CATEGORIES as readonly string[]).includes(category)) {
    throw new Error(
      `Invalid story category. Allowed: ${STORY_CATEGORIES.join(", ")}.`,
    );
  }
  const title = (src.title || "").trim();
  if (title.length < 3 || title.length > 200) {
    throw new Error("Story title must be between 3 and 200 characters.");
  }
  const detail = (src.detail || "").trim();
  if (detail.length < 3 || detail.length > 2000) {
    throw new Error("Story detail must be between 3 and 2000 characters.");
  }
  const metrics = (src.metrics || "").trim();
  if (metrics.length > 300) {
    throw new Error("Story metrics must be 300 characters or fewer.");
  }
  return {
    category: category as StoryCategory,
    title,
    detail,
    metrics: metrics || undefined,
    tags: normalizeTags(src.tags),
    isPublic: src.isPublic === true,
  };
}

const STOPWORDS = new Set(
  "a,an,the,and,or,but,of,to,in,on,for,with,from,by,at,as,is,are,was,were,be,been,being,it,its,this,that,these,those,i,you,we,they,he,she,my,your,our,their,me,us,him,her,not,no,so,if,then,than,too,very,just,about,into,over,after,before,between,how,what,when,where,why,which,who,will,would,can,could,should,do,does,did,have,has,had,all,any,each,more,most,other,some,such,only,own,same".split(
    ",",
  ),
);

function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

/**
 * Keyword-overlap relevance score between a story and the generation context.
 * Deliberately simple (no vector DB): counts shared content tokens across
 * title/detail/metrics/tags/category, weighted toward title and tags.
 */
export function scoreStory(
  story: IPersonaStory,
  context: { idea: string; expertise?: string[] },
): number {
  const ctx = tokens(
    `${context.idea} ${(context.expertise || []).join(" ")}`,
  );
  if (ctx.size === 0) return 0;
  const titleT = tokens(story.title);
  const restT = tokens(`${story.detail} ${story.metrics || ""} ${story.category}`);
  const tagT = new Set((story.tags || []).map((t) => t.toLowerCase()));
  let score = 0;
  for (const t of ctx) {
    if (titleT.has(t)) score += 3;
    else if (tagT.has(t)) score += 2;
    else if (restT.has(t)) score += 1;
  }
  return score;
}

export interface RetrievedStory {
  story: IPersonaStory;
  score: number;
}

/**
 * Retrieve at most `limit` relevant stories for a generation request.
 * Returns [] when nothing scores above zero — callers must then generate
 * WITHOUT stories rather than forcing an irrelevant memory into the post.
 */
export async function retrieveRelevantStories(
  backend: StorageBackend,
  workspaceId: string,
  context: { idea: string; expertise?: string[]; excludeIds?: string[] },
  limit = 2,
): Promise<RetrievedStory[]> {
  let stories: IPersonaStory[];
  try {
    stories = await backend.listStories(workspaceId);
  } catch {
    return [];
  }
  const excluded = new Set(context.excludeIds || []);
  return stories
    .filter((s) => s._id && !excluded.has(s._id))
    .map((story) => ({ story, score: scoreStory(story, context) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(limit, 2)));
}

/**
 * Collects story ids recently used in generated content so retrieval can
 * prefer fresh memories. Best-effort: returns [] on any failure.
 */
export async function recentlyUsedStoryIds(
  backend: StorageBackend,
  workspaceId: string,
  limit = 10,
): Promise<string[]> {
  try {
    const contents = await backend.listContents(workspaceId, { limit });
    const ids: string[] = [];
    for (const c of contents) {
      const used = (c.metadata as Record<string, unknown> | undefined)?.usedStoryIds;
      if (Array.isArray(used)) {
        for (const id of used) {
          if (typeof id === "string" && !ids.includes(id)) ids.push(id);
        }
      }
    }
    return ids;
  } catch {
    return [];
  }
}
