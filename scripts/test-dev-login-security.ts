import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  performDevLogin,
  resolveDevLoginAccess,
  type DevLoginDependencies,
} from "@/lib/auth/dev-login";
import { updateSession } from "@/lib/supabase/middleware";
import { createExplicitServiceSupabaseClient } from "@/lib/supabase/service";
import { POST as devLoginPost } from "@/app/api/auth/dev-login/route";

const ROOT = process.cwd();
const ROUTE_PATH = path.join(ROOT, "app/api/auth/dev-login/route.ts");
const POLICY_PATH = path.join(ROOT, "lib/auth/dev-login.ts");
const UI_PATH = path.join(ROOT, "app/components/ui/sociq-auth.tsx");
const ENV_EXAMPLE_PATH = path.join(ROOT, ".env.example");
const OAUTH_CALLBACK_PATH = path.join(ROOT, "app/auth/callback/route.ts");
const MIDDLEWARE_PATH = path.join(ROOT, "lib/supabase/middleware.ts");

const TEST_EMAIL = "dev-login-test@example.invalid";
const TEST_PASSWORD = "unit-test-only-password";
const TEST_SERVICE_KEY = "unit-test-service-role-key-not-real";
const TEST_URL = "https://unit-test.supabase.co";
const TEST_PUBLIC_KEY = "unit-test-publishable-key-not-real";

const BASE_ENV: Record<string, string | undefined> = {
  NODE_ENV: "development",
  ALLOW_DEV_LOGIN: "true",
  DEV_LOGIN_EMAIL: TEST_EMAIL,
  DEV_LOGIN_PASSWORD: TEST_PASSWORD,
  DEV_LOGIN_NAME: "Dev Login Test",
  SUPABASE_SERVICE_ROLE_KEY: TEST_SERVICE_KEY,
  NEXT_PUBLIC_SUPABASE_URL: TEST_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLIC_KEY,
};

const MANAGED_ENV_KEYS = [
  "NODE_ENV",
  "VERCEL_ENV",
  "ALLOW_DEV_LOGIN",
  "DEV_LOGIN_EMAIL",
  "DEV_LOGIN_PASSWORD",
  "DEV_LOGIN_NAME",
  "DEV_LOGIN_ALLOW_PASSWORD_RESET",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "SECRET_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

type EnvOverrides = Record<string, string | undefined>;

async function withEnv<T>(overrides: EnvOverrides, fn: () => Promise<T>): Promise<T> {
  const previous = new Map<string, string | undefined>();
  for (const key of MANAGED_ENV_KEYS) {
    previous.set(key, process.env[key]);
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function without(key: string): EnvOverrides {
  return { ...BASE_ENV, [key]: undefined };
}

function installFetchSpy(handler?: () => Promise<Response>): {
  calls: () => number;
  restore: () => void;
} {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    if (handler) return handler();
    throw new Error("network-disabled-in-test");
  }) as typeof fetch;
  return {
    calls: () => calls,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

async function captureConsoleError<T>(fn: () => Promise<T>): Promise<{
  result: T;
  logs: string[];
}> {
  const originalError = console.error;
  const logs: string[] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args.map((value) => String(value)).join(" "));
  };
  try {
    const result = await fn();
    return { result, logs };
  } finally {
    console.error = originalError;
  }
}

async function invokeDeniedDevLogin(overrides: EnvOverrides): Promise<{
  status: number;
  body: string;
  setCookies: string[];
  fetchCalls: number;
  logs: string[];
}> {
  return withEnv(overrides, async () => {
    const spy = installFetchSpy();
    try {
      const { result: response, logs } = await captureConsoleError(async () =>
        devLoginPost(),
      );
      const body = await response.text();
      const setCookies =
        typeof response.headers.getSetCookie === "function"
          ? response.headers.getSetCookie()
          : [response.headers.get("set-cookie")].filter(
              (value): value is string => Boolean(value),
            );
      return {
        status: response.status,
        body,
        setCookies,
        fetchCalls: spy.calls(),
        logs,
      };
    } finally {
      spy.restore();
    }
  });
}

function assertNoSensitiveData(value: string, label: string): void {
  for (const secret of [TEST_EMAIL, TEST_PASSWORD, TEST_SERVICE_KEY, TEST_URL]) {
    assert.equal(
      value.includes(secret),
      false,
      `${label} must not contain test secret/config values`,
    );
  }
}

async function assertDenied(
  overrides: EnvOverrides,
  expectedStatus: number,
  label: string,
): Promise<void> {
  const result = await invokeDeniedDevLogin(overrides);
  assert.equal(result.status, expectedStatus, `${label}: unexpected status`);
  assert.equal(result.fetchCalls, 0, `${label}: no Supabase/network call`);
  assert.equal(result.setCookies.length, 0, `${label}: no session cookie`);
  assert.equal(result.logs.length, 0, `${label}: no error log leaks`);
  assertNoSensitiveData(result.body, `${label}: response`);
  assertNoSensitiveData(result.logs.join(" "), `${label}: logs`);
  assert.doesNotMatch(
    result.body,
    /demo|user|email|supabase/i,
    `${label}: response must not reveal account/config state`,
  );
}

type TestCase = { name: string; fn: () => Promise<void> };
const tests: TestCase[] = [];
function test(name: string, fn: () => Promise<void>): void {
  tests.push({ name, fn });
}

test("production denies dev login before any privileged operation", async () => {
  await assertDenied(
    { ...BASE_ENV, NODE_ENV: "production" },
    404,
    "production",
  );
});

test("preview and test environments deny dev login even with the opt-in flag", async () => {
  await assertDenied(
    { ...BASE_ENV, NODE_ENV: "production", VERCEL_ENV: "preview" },
    404,
    "preview",
  );
  await assertDenied({ ...BASE_ENV, NODE_ENV: "test" }, 404, "test env");
  await assertDenied(
    { ...BASE_ENV, NODE_ENV: "development", VERCEL_ENV: "preview" },
    404,
    "hosted preview marker",
  );
});

test("development without explicit opt-in denies dev login", async () => {
  await assertDenied(without("ALLOW_DEV_LOGIN"), 404, "missing opt-in");
  await assertDenied(
    { ...BASE_ENV, ALLOW_DEV_LOGIN: "TRUE" },
    404,
    "malformed opt-in",
  );
  await assertDenied(
    { ...BASE_ENV, ALLOW_DEV_LOGIN: "1" },
    404,
    "numeric opt-in",
  );
});

test("missing demo credentials fail safely", async () => {
  await assertDenied(without("DEV_LOGIN_EMAIL"), 503, "missing email");
  await assertDenied(without("DEV_LOGIN_PASSWORD"), 503, "missing password");
  await assertDenied(
    { ...BASE_ENV, DEV_LOGIN_PASSWORD: "" },
    503,
    "empty password",
  );
});

test("missing explicit service-role key fails even when generic secret fallback exists", async () => {
  await assertDenied(
    {
      ...without("SUPABASE_SERVICE_ROLE_KEY"),
      SUPABASE_SECRET_KEY: "generic-secret-fallback-not-allowed",
      SECRET_KEY: "generic-secret-key-not-allowed",
    },
    503,
    "generic secret fallback",
  );
});

test("missing Supabase public configuration fails safely", async () => {
  await assertDenied(
    without("NEXT_PUBLIC_SUPABASE_URL"),
    503,
    "missing URL",
  );
  await assertDenied(
    without("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    503,
    "missing publishable key",
  );
});

test("access resolver permits only explicit local development configuration", async () => {
  await withEnv(BASE_ENV, async () => {
    const access = resolveDevLoginAccess(process.env);
    assert.equal(access.allowed, true);
    if (!access.allowed) return;
    assert.equal(access.email, TEST_EMAIL);
    assert.equal(access.password, TEST_PASSWORD);
    assert.equal(access.name, "Dev Login Test");
    assert.equal(access.allowPasswordReset, false);
  });

  await withEnv({ ...BASE_ENV, VERCEL_ENV: "development" }, async () => {
    const access = resolveDevLoginAccess(process.env);
    assert.equal(access.allowed, true);
    if (access.allowed) assert.equal(access.allowPasswordReset, false);
  });

  await withEnv(
    { ...BASE_ENV, DEV_LOGIN_ALLOW_PASSWORD_RESET: "true" },
    async () => {
      const access = resolveDevLoginAccess(process.env);
      assert.equal(access.allowed, true);
      if (access.allowed) assert.equal(access.allowPasswordReset, true);
    },
  );

  for (const malformed of ["TRUE", "1", " true"]) {
    await withEnv(
      { ...BASE_ENV, DEV_LOGIN_ALLOW_PASSWORD_RESET: malformed },
      async () => {
        const access = resolveDevLoginAccess(process.env);
        assert.equal(access.allowed, true);
        if (access.allowed) assert.equal(access.allowPasswordReset, false);
      },
    );
  }
});

test("explicit reset opt-in updates an existing user and signs in", async () => {
  const calls: string[] = [];
  const dependencies: DevLoginDependencies = {
    listUsers: async () => [
      { id: "existing-user", email: "DEV-LOGIN-TEST@EXAMPLE.INVALID" },
    ],
    createUser: async () => {
      calls.push("create");
    },
    updateUser: async (id, input) => {
      calls.push(`update:${id}:${input.name}:${input.password}`);
    },
    signIn: async (input) => {
      calls.push(`sign_in:${input.email}:${input.password}`);
    },
  };

  const result = await performDevLogin(
    dependencies,
    {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      name: "Dev Login Test",
    },
    { allowPasswordReset: true },
  );

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, [
    `update:existing-user:Dev Login Test:${TEST_PASSWORD}`,
    `sign_in:${TEST_EMAIL}:${TEST_PASSWORD}`,
  ]);
});

test("existing account is never updated without reset authorization", async () => {
  let updateCalls = 0;
  let signInCalls = 0;
  const dependencies: DevLoginDependencies = {
    listUsers: async () => [{ id: "existing-user", email: TEST_EMAIL }],
    createUser: async () => {},
    updateUser: async () => {
      updateCalls++;
      throw new Error("must not mutate existing account");
    },
    signIn: async () => {
      signInCalls++;
    },
  };

  const result = await performDevLogin(dependencies, {
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    name: "Dev Login Test",
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(updateCalls, 0, "reset-disabled path must not update the account");
  assert.equal(signInCalls, 1, "reset-disabled path still attempts sign-in");
});

test("reset-disabled sign-in failure returns sign_in with zero mutations", async () => {
  let updateCalls = 0;
  let createCalls = 0;
  const dependencies: DevLoginDependencies = {
    listUsers: async () => [{ id: "existing-user", email: TEST_EMAIL }],
    createUser: async () => {
      createCalls++;
    },
    updateUser: async () => {
      updateCalls++;
    },
    signIn: async () => {
      throw new Error("invalid credentials");
    },
  };

  const result = await performDevLogin(dependencies, {
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    name: "Dev Login Test",
  });

  assert.deepEqual(result, { ok: false, stage: "sign_in" });
  assert.equal(updateCalls, 0, "failed sign-in must not have mutated the account");
  assert.equal(createCalls, 0, "existing account must not be recreated");
});

test("allowed flow creates a missing user and signs in", async () => {
  const calls: string[] = [];
  const dependencies: DevLoginDependencies = {
    listUsers: async () => [],
    createUser: async (input) => {
      calls.push(`create:${input.email}:${input.name}:${input.password}`);
    },
    updateUser: async () => {
      calls.push("update");
    },
    signIn: async (input) => {
      calls.push(`sign_in:${input.email}:${input.password}`);
    },
  };

  const result = await performDevLogin(dependencies, {
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    name: "Dev Login Test",
  });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, [
    `create:${TEST_EMAIL}:Dev Login Test:${TEST_PASSWORD}`,
    `sign_in:${TEST_EMAIL}:${TEST_PASSWORD}`,
  ]);
});

test("allowed flow failure stages are safe and stop before sign-in", async () => {
  const base = {
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    name: "Dev Login Test",
  };
  let signInCalls = 0;

  const listFailure = await performDevLogin(
    {
      listUsers: async () => {
        throw new Error("raw provider detail");
      },
      createUser: async () => {},
      updateUser: async () => {},
      signIn: async () => {
        signInCalls++;
      },
    },
    base,
  );
  assert.deepEqual(listFailure, { ok: false, stage: "list_users" });

  const createFailure = await performDevLogin(
    {
      listUsers: async () => [],
      createUser: async () => {
        throw new Error("raw provider detail");
      },
      updateUser: async () => {},
      signIn: async () => {
        signInCalls++;
      },
    },
    base,
  );
  assert.deepEqual(createFailure, { ok: false, stage: "create_user" });

  const signInFailure = await performDevLogin(
    {
      listUsers: async () => [{ id: "existing-user", email: TEST_EMAIL }],
      createUser: async () => {},
      updateUser: async () => {},
      signIn: async () => {
        throw new Error("raw provider detail");
      },
    },
    base,
  );
  assert.deepEqual(signInFailure, { ok: false, stage: "sign_in" });
  assert.equal(signInCalls, 0, "failed admin stages must not attempt sign-in");
});

test("explicit dev-login client rejects generic secret fallbacks", async () => {
  await withEnv(
    {
      ...BASE_ENV,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      SUPABASE_SECRET_KEY: "generic-secret-fallback-not-allowed",
      SECRET_KEY: "generic-secret-key-not-allowed",
    },
    async () => {
      assert.throws(() => createExplicitServiceSupabaseClient());
    },
  );

  await withEnv(BASE_ENV, async () => {
    const client = createExplicitServiceSupabaseClient();
    assert.ok(client);
  });
});

test("route source guards before clients/cookies and contains no hardcoded password", async () => {
  const source = readFileSync(ROUTE_PATH, "utf8");
  const guardIndex = source.indexOf("resolveDevLoginAccess(process.env)");
  const adminClientIndex = source.indexOf(
    "createExplicitServiceSupabaseClient()",
  );
  const cookiesIndex = source.indexOf("await cookies()");
  const flowIndex = source.indexOf("performDevLogin(");

  assert.ok(guardIndex >= 0, "guard is present");
  assert.ok(adminClientIndex > guardIndex, "admin client follows guard");
  assert.ok(cookiesIndex > guardIndex, "cookies follow guard");
  assert.ok(flowIndex > guardIndex, "privileged flow follows guard");
  assert.doesNotMatch(source, /devPassword|DevPassword|DemoPassword/);
  assert.doesNotMatch(source, /password\s*:\s*["'][^"']+["']/);
  assert.doesNotMatch(source, /(?:error|createErr|signInErr)\s+as\s+Error\)\.message/);
  assert.doesNotMatch(source, /createErr\.message|signInErr\.message/);
  assert.match(source, /Cache-Control/);
  assert.match(source, /allowPasswordReset: access\.allowPasswordReset/);

  const policy = readFileSync(POLICY_PATH, "utf8");
  assert.match(policy, /DEV_LOGIN_EMAIL/);
  assert.match(policy, /DEV_LOGIN_PASSWORD/);
  assert.match(policy, /DEV_LOGIN_ALLOW_PASSWORD_RESET/);
  assert.doesNotMatch(policy, /password\s*:\s*["'][^"']+["']/);
});

test("env example ships dev login disabled and without credential values", async () => {
  const source = readFileSync(ENV_EXAMPLE_PATH, "utf8");
  assert.match(source, /^ALLOW_DEV_LOGIN=false$/m);
  assert.match(source, /^DEV_LOGIN_EMAIL=\s*$/m);
  assert.match(source, /^DEV_LOGIN_PASSWORD=\s*$/m);
  assert.match(source, /^DEV_LOGIN_ALLOW_PASSWORD_RESET=false$/m);
});

test("login UI uses a safe message instead of raw server errors", async () => {
  const source = readFileSync(UI_PATH, "utf8");
  assert.match(source, /DEV_LOGIN_UNAVAILABLE_MESSAGE/);
  assert.match(
    source,
    /Development login is unavailable\. Check your local setup and connection/,
  );
  assert.doesNotMatch(source, /setError\(data\.error/);
  assert.doesNotMatch(source, /Network error while initializing session/);
});

test("middleware still redirects protected pages and lets APIs pass through", async () => {
  await withEnv(
    {
      NODE_ENV: "test",
      NEXT_PUBLIC_SUPABASE_URL: TEST_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLIC_KEY,
    },
    async () => {
      const spy = installFetchSpy(
        async () =>
          new Response(JSON.stringify({ message: "no session" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          }),
      );
      try {
        const protectedResponse = await updateSession(
          new NextRequest("https://app.test/dashboard"),
        );
        assert.equal(protectedResponse.status, 307);
        assert.equal(
          protectedResponse.headers.get("location"),
          "https://app.test/login",
        );

        const apiResponse = await updateSession(
          new NextRequest("https://app.test/api/health"),
        );
        assert.equal(apiResponse.status, 200);
        assert.equal(apiResponse.headers.get("location"), null);

        const landingResponse = await updateSession(
          new NextRequest("https://app.test/"),
        );
        assert.equal(landingResponse.status, 200);
      } finally {
        spy.restore();
      }
    },
  );
});

test("OAuth callback and middleware source remain intact", async () => {
  const source = readFileSync(OAUTH_CALLBACK_PATH, "utf8");
  assert.match(source, /exchangeCodeForSession/);
  const middleware = readFileSync(MIDDLEWARE_PATH, "utf8");
  assert.match(middleware, /if \(isApiRoute\)/);
  assert.match(middleware, /url\.pathname = "\/login"/);
});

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
      if (error instanceof Error) {
        console.error(`    ${error.message}`);
      }
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("Test runner failed:", error instanceof Error ? error.message : "Unknown error");
  process.exit(1);
});
