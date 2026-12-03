const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CronWorkspaceScopeResult =
  | { ok: true; workspaceId: string | undefined; controlledMode: boolean }
  | { ok: false; status: 400 | 403; error: string };

/**
 * Enforces explicit workspace scoping for cron and worker endpoints.
 * When `CONTROLLED_ACCEPTANCE_WORKSPACE_ID` is configured, all cron/worker
 * triggers fail closed unless the caller explicitly targets that exact UUID.
 */
export function resolveControlledCronWorkspaceScope(
  requestedWorkspaceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): CronWorkspaceScopeResult {
  const trimmedReq = requestedWorkspaceId?.trim() || undefined;
  if (trimmedReq && !UUID_RE.test(trimmedReq)) {
    return { ok: false, status: 400, error: "Invalid workspaceId format (expected UUID)." };
  }

  const allowed = env.CONTROLLED_ACCEPTANCE_WORKSPACE_ID?.trim();
  if (!allowed) {
    return { ok: true, workspaceId: trimmedReq, controlledMode: false };
  }

  if (!UUID_RE.test(allowed)) {
    return {
      ok: false,
      status: 403,
      error: "CONTROLLED_ACCEPTANCE_WORKSPACE_ID is misconfigured; failing closed.",
    };
  }

  if (!trimmedReq) {
    return {
      ok: false,
      status: 403,
      error: "Controlled acceptance mode requires an explicit workspaceId matching CONTROLLED_ACCEPTANCE_WORKSPACE_ID.",
    };
  }

  if (trimmedReq.toLowerCase() !== allowed.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error: "Requested workspaceId is not authorized in controlled acceptance mode.",
    };
  }

  return { ok: true, workspaceId: allowed, controlledMode: true };
}

