import {
  provisionAuthenticatedUser,
  resolveWorkspaceForUser,
} from "@/lib/auth/provisioning";
import { MemoryBackend } from "@/lib/db/memoryStore";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

async function main(): Promise<void> {
  const store = new MemoryBackend();
  await store.init();

  console.log("Authenticated user provisioning");
  const authId = "11111111-1111-1111-1111-111111111111";
  const first = await provisionAuthenticatedUser(
    {
      id: authId,
      email: "Ada@Example.com",
      name: "Ada Lovelace",
      image: "https://example.com/ada.png",
    },
    store,
  );
  assert(first.user._id === authId, "profile id is bound to the Supabase auth user id");
  assert(first.user.email === "ada@example.com", "new authenticated user is normalized and created");
  assert(first.workspace.name === "Ada Lovelace's Workspace", "default workspace is created from the profile name");
  assert(first.membership.role === "owner", "default membership has owner role");

  console.log("Repeated login idempotency");
  const second = await provisionAuthenticatedUser(
    { id: authId, email: "ADA@example.com", name: "Ada Lovelace" },
    store,
  );
  assert(second.user._id === first.user._id, "existing authenticated user is reused");
  assert(second.workspace._id === first.workspace._id, "repeated authentication does not create a workspace");
  assert(second.membership._id === first.membership._id, "repeated authentication does not create a membership");
  assert((await store.listMembershipsForUser(authId)).length === 1, "user has exactly one default membership");
  assert((await store.listWorkspaces()).length === 1, "no duplicate workspace is created on repeated login");

  console.log("Default workspace name fallback");
  const noName = await provisionAuthenticatedUser(
    { id: "22222222-2222-2222-2222-222222222222", email: "grace@example.com" },
    store,
  );
  assert(noName.workspace.name === "Personal Workspace", "workspace falls back to 'Personal Workspace' when no name");
  assert(noName.membership.role === "owner", "fallback workspace still gets owner membership");

  console.log("Workspace resolution");
  const resolved = await resolveWorkspaceForUser(store, first.user);
  assert(resolved?.workspace._id === first.workspace._id, "workspace resolution returns the owned workspace");
  const stranger = await store.createUser({ email: "stranger@example.com", name: "Stranger" });
  assert(
    (await resolveWorkspaceForUser(store, stranger)) === null,
    "a user cannot resolve a workspace without membership",
  );

  console.log("Active & Preferred Workspace switching");
  const secondWs = await store.createWorkspace({
    name: "Collaborative Team Workspace",
    slug: "collab-team",
    ownerId: stranger._id!,
  });
  await store.createMembership({
    userId: first.user._id!,
    workspaceId: secondWs._id!,
    role: "editor",
  });

  const preferredSwitch = await resolveWorkspaceForUser(store, first.user, secondWs._id!);
  assert(
    preferredSwitch?.workspace._id === secondWs._id! && preferredSwitch?.membership.role === "editor",
    "resolveWorkspaceForUser selects preferred workspace when membership is valid",
  );

  const invalidSwitch = await resolveWorkspaceForUser(store, first.user, "non-existent-or-unauthorized-id");
  assert(
    invalidSwitch?.workspace._id === first.workspace._id,
    "invalid preferred workspace falls back safely to default owned workspace",
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
