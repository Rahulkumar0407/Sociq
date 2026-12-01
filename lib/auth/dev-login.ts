/**
 * Development-login policy and flow.
 *
 * This module is deliberately pure: the route resolves access from the
 * environment before constructing any privileged Supabase client. Nothing here
 * reads env, performs I/O, or logs credentials.
 */

export type DevLoginEnv = Record<string, string | undefined>;

export type DevLoginAccess =
  | {
      allowed: true;
      email: string;
      password: string;
      name: string;
      allowPasswordReset: boolean;
    }
  | {
      allowed: false;
      status: 404 | 503;
      message: string;
    };

export type DevLoginStage =
  | "list_users"
  | "create_user"
  | "update_user"
  | "sign_in";

export type DevLoginResult =
  | { ok: true }
  | { ok: false; stage: DevLoginStage };

export interface DevLoginUser {
  id: string;
  email?: string | null;
}

export interface DevLoginDependencies {
  listUsers: () => Promise<DevLoginUser[]>;
  createUser: (input: {
    email: string;
    password: string;
    name: string;
  }) => Promise<void>;
  updateUser: (
    id: string,
    input: { password: string; name: string },
  ) => Promise<void>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
}

const DISABLED_STATUS = 404 as const;
const UNCONFIGURED_STATUS = 503 as const;
const DISABLED_MESSAGE = "Not found";
const UNCONFIGURED_MESSAGE = "Development login is not configured.";

function nonEmpty(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Access requires all of:
 *   - NODE_ENV exactly "development"
 *   - no hosted preview/production marker (VERCEL_ENV)
 *   - ALLOW_DEV_LOGIN exactly "true"
 *   - explicit demo credentials, explicit service-role key, and Supabase
 *     public configuration
 *
 * Resetting an existing account's password is separately opt-in
 * (DEV_LOGIN_ALLOW_PASSWORD_RESET === "true") and defaults to disabled.
 *
 * Anything absent or malformed fails closed. The returned object never
 * contains the service-role key or Supabase URL.
 */
export function resolveDevLoginAccess(
  env: DevLoginEnv = process.env,
): DevLoginAccess {
  const hostedEnvironment = nonEmpty(env.VERCEL_ENV);
  const isLocalDevelopment =
    env.NODE_ENV === "development" &&
    (!hostedEnvironment || hostedEnvironment === "development");

  if (!isLocalDevelopment || env.ALLOW_DEV_LOGIN !== "true") {
    return {
      allowed: false,
      status: DISABLED_STATUS,
      message: DISABLED_MESSAGE,
    };
  }

  const email = nonEmpty(env.DEV_LOGIN_EMAIL);
  const password =
    typeof env.DEV_LOGIN_PASSWORD === "string" &&
    env.DEV_LOGIN_PASSWORD.length > 0
      ? env.DEV_LOGIN_PASSWORD
      : null;
  const name = nonEmpty(env.DEV_LOGIN_NAME) ?? "SOCIQ Developer";
  const explicitServiceKey = nonEmpty(env.SUPABASE_SERVICE_ROLE_KEY);
  const supabaseUrl = nonEmpty(env.NEXT_PUBLIC_SUPABASE_URL);
  const publishableKey =
    nonEmpty(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ??
    nonEmpty(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (
    !email ||
    !password ||
    !explicitServiceKey ||
    !supabaseUrl ||
    !publishableKey
  ) {
    return {
      allowed: false,
      status: UNCONFIGURED_STATUS,
      message: UNCONFIGURED_MESSAGE,
    };
  }

  return {
    allowed: true,
    email,
    password,
    name,
    allowPasswordReset: env.DEV_LOGIN_ALLOW_PASSWORD_RESET === "true",
  };
}

/**
 * Provision/refresh the local demo user and establish a Supabase session.
 *
 * Supabase calls are injected so the branch behavior can be tested without
 * network access. Errors are collapsed to a stage; raw provider messages are
 * never returned or logged here.
 */
export async function performDevLogin(
  dependencies: DevLoginDependencies,
  credentials: { email: string; password: string; name: string },
  options: { allowPasswordReset: boolean } = { allowPasswordReset: false },
): Promise<DevLoginResult> {
  let users: DevLoginUser[];

  try {
    users = await dependencies.listUsers();
  } catch {
    return { ok: false, stage: "list_users" };
  }

  const target = users.find(
    (user) =>
      typeof user.email === "string" &&
      user.email.trim().toLowerCase() === credentials.email.toLowerCase(),
  );

  if (!target) {
    try {
      await dependencies.createUser({
        email: credentials.email,
        password: credentials.password,
        name: credentials.name,
      });
    } catch {
      return { ok: false, stage: "create_user" };
    }
  } else if (options.allowPasswordReset === true) {
    try {
      await dependencies.updateUser(target.id, {
        password: credentials.password,
        name: credentials.name,
      });
    } catch {
      return { ok: false, stage: "update_user" };
    }
  }
  // Otherwise leave the existing account untouched and attempt sign-in with
  // the configured credentials. A disabled reset must never mutate the user.

  try {
    await dependencies.signIn({
      email: credentials.email,
      password: credentials.password,
    });
  } catch {
    return { ok: false, stage: "sign_in" };
  }

  return { ok: true };
}
