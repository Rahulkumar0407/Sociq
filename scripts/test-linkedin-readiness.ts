import assert from "node:assert/strict";
import type { ISocialAccount } from "@/lib/types";
import { assessLinkedInPublishingReadiness } from "@/lib/social/linkedin/readiness";
import { canDecryptSecret, encryptSecret } from "@/lib/security/encryption";

const NOW = Date.UTC(2026, 9, 23, 12, 0, 0);

function makeAccount(overrides: Partial<ISocialAccount> = {}): ISocialAccount {
  return {
    _id: "account-1",
    workspaceId: "workspace-1",
    platform: "linkedin",
    accountHandle: "member",
    displayName: "Member",
    isActive: true,
    status: "connected",
    publishingSupported: true,
    encryptedAccessToken: "encrypted-access-token",
    tokenExpiresAt: new Date(NOW + 7 * 24 * 60 * 60 * 1000),
    scopes: ["openid", "profile", "email", "w_member_social"],
    accountId: "member-123",
    metadata: {},
    ...overrides,
  };
}

const tests: Array<{ name: string; fn: () => void }> = [
  {
    name: "connected token with recorded scope and identity is ready",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(makeAccount(), {
        now: NOW,
        oauthConfigured: true,
      });
      assert.equal(readiness.ready, true);
      assert.deepEqual(readiness.reasons, []);
      assert.equal(readiness.scopeRecorded, true);
      assert.equal(readiness.authorUrnResolvable, true);
    },
  },
  {
    name: "missing w_member_social is not ready even with a valid token",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({ scopes: ["openid", "profile", "email"] }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.ready, false);
      assert.equal(readiness.scopeRecorded, false);
      assert.ok(readiness.reasons.includes("missing_w_member_social"));
    },
  },
  {
    name: "missing token is not ready",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({ encryptedAccessToken: undefined }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.ready, false);
      assert.equal(readiness.hasToken, false);
      assert.ok(readiness.reasons.includes("missing_token"));
    },
  },
  {
    name: "expired token without refresh or OAuth configuration is blocked",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({
          tokenExpiresAt: new Date(NOW - 60_000),
          encryptedRefreshToken: undefined,
        }),
        { now: NOW, oauthConfigured: false },
      );
      assert.equal(readiness.ready, false);
      assert.equal(readiness.tokenExpired, true);
      assert.equal(readiness.canRefreshToken, false);
      assert.ok(readiness.reasons.includes("token_expired"));
      assert.ok(readiness.reasons.includes("reconnect_unavailable"));
    },
  },
  {
    name: "expired token with a refresh path can be ready",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({
          tokenExpiresAt: new Date(NOW - 60_000),
          encryptedRefreshToken: "encrypted-refresh-token",
        }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.ready, true);
      assert.equal(readiness.tokenExpired, true);
      assert.equal(readiness.canRefreshToken, true);
    },
  },
  {
    name: "missing member identity is not ready",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({ accountId: undefined, username: undefined }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.ready, false);
      assert.equal(readiness.authorUrnResolvable, false);
      assert.ok(readiness.reasons.includes("missing_author_identity"));
    },
  },
  {
    name: "comma-joined scopes recorded by older callbacks still grant scope",
    fn: () => {
      // LinkedIn returned "openid,profile,email,w_member_social"; the old
      // callback split on whitespace only and stored it as one element.
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({ scopes: ["email,openid,profile,w_member_social"] }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.scopeRecorded, true);
      assert.equal(readiness.ready, true);
      assert.deepEqual(readiness.reasons, []);
    },
  },
  {
    name: "comma-joined scopes without w_member_social stay blocked",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({ scopes: ["email,openid,profile"] }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.scopeRecorded, false);
      assert.ok(readiness.reasons.includes("missing_w_member_social"));
    },
  },
  {
    name: "persisted authorUrn satisfies identity without accountId",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({
          accountId: undefined,
          username: undefined,
          metadata: { authorUrn: "urn:li:person:member-123" },
        }),
        { now: NOW, oauthConfigured: true },
      );
      assert.equal(readiness.authorUrnResolvable, true);
      assert.equal(readiness.ready, true);
    },
  },
  {
    name: "attention_required and non-LinkedIn accounts are not ready",
    fn: () => {
      const attention = assessLinkedInPublishingReadiness(
        makeAccount({ status: "attention_required" }),
        { now: NOW, oauthConfigured: true },
      );
      const other = assessLinkedInPublishingReadiness(
        makeAccount({ platform: "x" }),
        { now: NOW, oauthConfigured: true },
      );
      assert.ok(attention.reasons.includes("not_connected"));
      assert.equal(attention.ready, false);
      assert.ok(other.reasons.includes("not_linkedin"));
      assert.equal(other.ready, false);
    },
  },
  {
    name: "missing token and scope are reported together",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(
        makeAccount({
          encryptedAccessToken: undefined,
          scopes: [],
        }),
        { now: NOW, oauthConfigured: false },
      );
      assert.ok(readiness.reasons.includes("missing_token"));
      assert.ok(readiness.reasons.includes("missing_w_member_social"));
      assert.equal(readiness.ready, false);
    },
  },
  {
    // Regression: a ciphertext written by a different deployment (or before a
    // key rotation) is present but fails the GCM tag. The account used to
    // report ready=true with no reasons, inviting a publish that is guaranteed
    // to fail at AUTH_DECRYPTION_FAILED before any LinkedIn request.
    name: "stored token that cannot be decrypted is not ready",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(makeAccount(), {
        now: NOW,
        oauthConfigured: true,
        tokenReadable: false,
      });
      assert.equal(readiness.ready, false);
      assert.equal(readiness.tokenReadable, false);
      assert.ok(readiness.reasons.includes("unreadable_token"));
    },
  },
  {
    name: "readable token remains ready and reports the proof",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(makeAccount(), {
        now: NOW,
        oauthConfigured: true,
        tokenReadable: true,
      });
      assert.deepEqual(readiness.reasons, []);
      assert.equal(readiness.ready, true);
      assert.equal(readiness.tokenReadable, true);
    },
  },
  {
    name: "unprobed token reports unknown readability instead of assuming it",
    fn: () => {
      const readiness = assessLinkedInPublishingReadiness(makeAccount(), {
        now: NOW,
        oauthConfigured: true,
      });
      assert.equal(readiness.tokenReadable, null);
      // Unknown readability is not itself a blocking reason: callers with
      // storage access are expected to pass the probe result.
      assert.equal(readiness.ready, true);
    },
  },
  {
    // The probe behind `tokenReadable` must be total: true only for ciphertext
    // this runtime can actually read, false for null and for anything the GCM
    // tag rejects. It must never throw into a request path.
    name: "canDecryptSecret is exact and never throws",
    fn: () => {
      const ciphertext = encryptSecret("tok_probe_value");
      assert.equal(canDecryptSecret(ciphertext), true);
      assert.equal(canDecryptSecret(null), false);
      assert.equal(canDecryptSecret(undefined), false);
      assert.equal(canDecryptSecret(""), false);
      assert.equal(canDecryptSecret("not-a-ciphertext"), false);
      // Flip one ciphertext byte: the auth tag must reject it.
      const parts = ciphertext.split(":");
      const last = parts[2];
      const flipped =
        last.slice(0, -1) + (last.endsWith("0") ? "1" : "0");
      assert.equal(canDecryptSecret([parts[0], parts[1], flipped].join(":")), false);
      // A ciphertext from a different key must also read as unreadable.
      const original = process.env.SOCIQ_ENCRYPTION_KEY;
      try {
        process.env.SOCIQ_ENCRYPTION_KEY = "a-completely-different-key-material-000000";
        assert.equal(canDecryptSecret(ciphertext), false);
      } finally {
        if (original === undefined) delete process.env.SOCIQ_ENCRYPTION_KEY;
        else process.env.SOCIQ_ENCRYPTION_KEY = original;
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
