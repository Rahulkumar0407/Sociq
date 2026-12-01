import assert from "node:assert/strict";
import type { FeedPost } from "@/app/types";
import type { IPublication, PublicationStatus } from "@/lib/types";
import {
  filterPostsByState,
  getPublicationLiveUrl,
  isConfirmedPublicationStatus,
  publicationConfirmedAt,
  resolvePostState,
  resolvePublicationState,
} from "@/lib/dashboard/post-state";

const NOW = Date.UTC(2026, 9, 22, 12, 0, 0);

function makePost(overrides: Partial<FeedPost> = {}): FeedPost {
  return {
    _id: "post-1",
    title: "A generated post",
    content: "Body",
    summary: "Summary",
    whySelected: "Why",
    whyNow: "Now",
    sources: ["Hacker News"],
    editorialScore: 86,
    scoreBreakdown: {
      technicalSignificance: 18,
      novelty: 16,
      practicalImpact: 19,
      personaAlignment: 17,
      sourceQuality: 16,
    },
    persona: "Rahul",
    keyTakeaways: ["Takeaway"],
    publishedAt: new Date(NOW - 24 * 60 * 60 * 1000).toISOString(),
    topic: {
      title: "A topic",
      url: "https://news.ycombinator.com/",
      source: "Hacker News",
    },
    ...overrides,
  };
}

function makePublication(
  status: PublicationStatus,
  overrides: Partial<IPublication> = {},
): IPublication {
  return {
    _id: `pub-${status}`,
    workspaceId: "workspace-1",
    contentVariantId: "variant-1",
    platform: "linkedin",
    status,
    deliveryMode: "assisted",
    ...overrides,
  };
}

const tests: Array<{ name: string; fn: () => void }> = [
  {
    name: "a generated post with a past timestamp is Draft, not Published",
    fn: () => {
      const post = makePost({
        publishedAt: new Date(NOW - 5 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const state = resolvePostState(post, NOW);
      assert.equal(state.label, "Draft");
      assert.equal(state.isPublished, false);
      assert.equal(state.liveUrl, null);
      assert.equal(state.date, "Created 5d ago");
      assert.equal(state.date.includes("Published"), false);
      assert.deepEqual(
        filterPostsByState([post], "published").map((item) => item._id),
        [],
      );
      assert.deepEqual(
        filterPostsByState([post], "draft").map((item) => item._id),
        ["post-1"],
      );
      assert.deepEqual(
        filterPostsByState([post], "scheduled").map((item) => item._id),
        [],
      );
      assert.deepEqual(
        filterPostsByState([post], "all").map((item) => item._id),
        ["post-1"],
      );
    },
  },
  {
    name: "a generated post with a future timestamp is still not Scheduled",
    fn: () => {
      const future = makePost({
        publishedAt: new Date(NOW + 5 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const state = resolvePostState(future, NOW);
      assert.equal(state.label, "Draft");
      assert.equal(state.isPublished, false);
      assert.equal(filterPostsByState([future], "scheduled").length, 0);
      assert.equal(filterPostsByState([future], "published").length, 0);
    },
  },
  {
    name: "missing or invalid generated timestamps stay Draft",
    fn: () => {
      assert.equal(resolvePostState({ publishedAt: "" }, NOW).label, "Draft");
      assert.equal(resolvePostState({ publishedAt: "not-a-date" }, NOW).label, "Draft");
      assert.equal(
        resolvePostState({ publishedAt: null as unknown as string }, NOW).label,
        "Draft",
      );
    },
  },
  {
    name: "scheduled and ready-to-publish are distinct from Published",
    fn: () => {
      const scheduled = makePublication("scheduled", {
        scheduledAt: new Date(NOW + 3 * 60 * 60 * 1000),
        deliveryMode: "assisted",
      });
      const ready = makePublication("ready_to_publish", {
        readyAt: new Date(NOW - 30 * 60 * 1000),
        deliveryMode: "assisted",
      });
      const scheduledState = resolvePublicationState(scheduled, NOW);
      const readyState = resolvePublicationState(ready, NOW);
      assert.equal(scheduledState.label, "Scheduled");
      assert.equal(scheduledState.isPublished, false);
      assert.equal(scheduledState.liveUrl, null);
      assert.match(scheduledState.date, /^For /);
      assert.equal(readyState.label, "Ready to publish");
      assert.equal(readyState.isPublished, false);
      assert.equal(readyState.liveUrl, null);
      assert.notEqual(scheduledState.label, readyState.label);
    },
  },
  {
    name: "user-confirmed publication is Published only with its own timestamp",
    fn: () => {
      const publication = makePublication("user_published", {
        userPublishedAt: new Date(NOW - 2 * 60 * 60 * 1000),
        publishedAt: new Date(NOW - 2 * 60 * 60 * 1000),
        externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:1",
      });
      const state = resolvePublicationState(publication, NOW);
      assert.equal(state.label, "Published (manual)");
      assert.equal(state.isPublished, true);
      assert.equal(state.liveUrl, "https://www.linkedin.com/feed/update/urn:li:share:1");
      assert.equal(publicationConfirmedAt(publication)?.toISOString(), new Date(NOW - 2 * 60 * 60 * 1000).toISOString());
      assert.match(state.date, /^Published /);
    },
  },
  {
    name: "API-confirmed publication and legacy published are Published",
    fn: () => {
      const api = makePublication("api_published", {
        publishedAt: new Date(NOW - 60 * 60 * 1000),
        externalUrl: "https://x.com/i/web/status/123",
      });
      const legacy = makePublication("published", {
        publishedAt: new Date(NOW - 3 * 60 * 60 * 1000),
      });
      assert.equal(resolvePublicationState(api, NOW).label, "API published");
      assert.equal(resolvePublicationState(api, NOW).isPublished, true);
      assert.equal(resolvePublicationState(api, NOW).liveUrl, "https://x.com/i/web/status/123");
      assert.equal(resolvePublicationState(legacy, NOW).label, "Published");
      assert.equal(resolvePublicationState(legacy, NOW).isPublished, true);
    },
  },
  {
    name: "failed, cancelled, missed, publishing and reconciling are not Published",
    fn: () => {
      const expected: Array<[PublicationStatus, string]> = [
        ["failed", "Failed"],
        ["cancelled", "Cancelled"],
        ["missed", "Missed"],
        ["publishing", "Publishing"],
        ["reconciling", "Reconciling"],
        ["queued", "Queued"],
        ["draft", "Draft"],
        ["approved", "Approved"],
      ];
      for (const [status, label] of expected) {
        const state = resolvePublicationState(
          makePublication(status, {
            publishedAt: new Date(NOW - 60 * 60 * 1000),
            externalUrl: "https://example.com/should-not-be-live",
          }),
          NOW,
        );
        assert.equal(state.label, label, `${status} label`);
        assert.equal(state.isPublished, false, `${status} isPublished`);
        assert.equal(state.liveUrl, null, `${status} liveUrl`);
        assert.equal(publicationConfirmedAt(makePublication(status)), null);
      }
      assert.equal(isConfirmedPublicationStatus("failed"), false);
      assert.equal(isConfirmedPublicationStatus("api_published"), true);
    },
  },
  {
    name: "assisted ready stays review, while assisted confirmation is Published",
    fn: () => {
      const ready = makePublication("ready_to_publish", {
        deliveryMode: "assisted",
        readyAt: new Date(NOW - 5 * 60 * 1000),
      });
      const confirmed = makePublication("user_published", {
        deliveryMode: "assisted",
        userPublishedAt: new Date(NOW - 5 * 60 * 1000),
      });
      assert.equal(resolvePublicationState(ready, NOW).isPublished, false);
      assert.equal(resolvePublicationState(ready, NOW).label, "Ready to publish");
      assert.equal(resolvePublicationState(confirmed, NOW).isPublished, true);
    },
  },
  {
    name: "missing or non-terminal destinations never produce a live link",
    fn: () => {
      const confirmedWithoutUrl = makePublication("user_published", {
        userPublishedAt: new Date(NOW - 60 * 60 * 1000),
      });
      const scheduledWithUrl = makePublication("scheduled", {
        scheduledAt: new Date(NOW + 60 * 60 * 1000),
        externalUrl: "https://example.com/not-live-yet",
      });
      const unsafeUrl = makePublication("api_published", {
        publishedAt: new Date(NOW - 60 * 60 * 1000),
        externalUrl: "javascript:alert(1)",
      });
      assert.equal(getPublicationLiveUrl(confirmedWithoutUrl), null);
      assert.equal(getPublicationLiveUrl(scheduledWithUrl), null);
      assert.equal(getPublicationLiveUrl(unsafeUrl), null);
      assert.equal(resolvePublicationState(confirmedWithoutUrl, NOW).liveUrl, null);
    },
  },
  {
    name: "feed state exposes no fabricated platform or live destination",
    fn: () => {
      const state = resolvePostState(makePost(), NOW);
      assert.equal("platform" in state, false);
      assert.equal(state.liveUrl, null);
      assert.equal(state.isPublished, false);
    },
  },
  {
    name: "filters and the inspector share one deterministic state resolver",
    fn: () => {
      const posts = [
        makePost({ _id: "p1" }),
        makePost({ _id: "p2", publishedAt: new Date(NOW + 86_400_000).toISOString() }),
        makePost({ _id: "p3", publishedAt: "" }),
      ];
      const first = resolvePostState(posts[0], NOW);
      const second = resolvePostState(posts[0], NOW);
      assert.deepEqual(first, second);
      assert.equal(first.date, "Created 1d ago");
      assert.equal(filterPostsByState(posts, "all").length, 3);
      assert.equal(filterPostsByState(posts, "draft").length, 3);
      assert.equal(filterPostsByState(posts, "scheduled").length, 0);
      assert.equal(filterPostsByState(posts, "published").length, 0);
      for (const post of posts) {
        assert.equal(resolvePostState(post, NOW).label, first.label);
      }
    },
  },
];

let passed = 0;
let failed = 0;

async function main(): Promise<void> {
  for (const testCase of tests) {
    try {
      await testCase.fn();
      passed++;
      console.log(`  ✓ ${testCase.name}`);
    } catch (error) {
      failed++;
      console.error(`  ✗ ${testCase.name}`);
      if (error instanceof Error) console.error(`    ${error.message}`);
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("Test runner failed:", error instanceof Error ? error.message : "Unknown error");
  process.exit(1);
});
