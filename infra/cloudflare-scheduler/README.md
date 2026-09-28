# SOCIQ scheduler trigger — Cloudflare Worker (free tier)

Rings the bell for SOCIQ's scheduler once a minute. Contains **no application
logic**: it performs one authenticated HTTPS GET against the Vercel-hosted
scheduler endpoint and logs the result.

## Why this exists

`vercel.json` previously declared two crons (`/api/cron/publish` every minute,
`/api/publications/reminders/process` every 5 minutes). On the **Hobby** plan
Vercel allows cron jobs **at most once per day**, and a more frequent expression
**fails the deployment** with:

> Hobby accounts are limited to daily cron jobs. This cron expression would run
> more than once per day.

So the declarations were removed from `vercel.json` (see that file — it now holds
only `$schema`). The trigger moved here, where the free tier allows per-minute
schedules. The routes themselves are unchanged and remain normal, authenticated
HTTP endpoints; the application still knows nothing about which scheduler calls it.

Supabase `pg_cron` / `pg_net` are deliberately **not** used: the trigger stays
outside the Postgres layer.

## Flow

```
Cloudflare Cron (UTC, every minute)
  → GET $SCHEDULER_URL  (x-cron-secret: $CRON_SECRET)   → /api/cron/publish
        2xx → log and stop. The fallback is NOT called.     → processAutomationBatch()
        non-2xx / network failure
  → GET $REMINDER_URL   (same header, exactly once)     → /api/publications/reminders/process
                                                             → processScheduledReminders()
```

The reminder endpoint is a **failure-only fallback inside this Worker**, not a
second scheduled trigger. There is no recursion and no retry loop: at most one
primary call plus one fallback call per invocation.

## What the Worker knows — and does not know

| Known | Not known |
|---|---|
| `SCHEDULER_URL`, `REMINDER_URL`, `CRON_SECRET` | Supabase URL, anon key, service-role key, database credentials, RLS, any DB token |

It reaches the database only indirectly, through the application endpoint. Nothing
about Supabase belongs in `wrangler.toml` or in Cloudflare secrets.

## Files

| Path | Purpose |
|---|---|
| `src/index.js` | the `scheduled()` handler |
| `wrangler.toml` | worker config + the single `* * * * *` cron trigger + non-secret vars |
| `test/index.test.js` | offline behavioural tests (fetch stubbed; never touches production) |
| `package.json` | `npm test` plus convenience deploy scripts |

## Behaviour and safety details

- **Methods:** `GET`, which the routes support (`GET` delegates to `POST` on the
  reminder route; `/api/cron/publish` exports both).
- **Auth header:** `x-cron-secret`. Both routes accept `Authorization: Bearer` or
  this header, and **fail closed** — `503` when `CRON_SECRET` is unset in Vercel,
  `401` when it does not match.
- **Success:** any HTTP 2xx. An idle-but-healthy tick returns `200` with
  `claimed:0, recovered:0` — that is a pass, not a failure.
- **Timeouts:** 55 s primary (kept under the route's `maxDuration = 60` so a slow
  but successful tick is not misread as a failure), 30 s fallback.
- **Logging:** one JSON line per invocation with the cron expression, timestamp,
  primary status, and fallback status/error when used. The secret is never
  logged — only failure *classes* (`err.name`) are.
- **Missing config:** logs `config_missing` and performs **zero** fetches, so a
  bad deploy cannot spam the endpoints.

## Local test (offline)

```bash
cd infra/cloudflare-scheduler
npm test        # node --test; 6 cases
```

Cases: primary 200 → fallback not called · primary 500 → fallback exactly once ·
primary 401 → fallback once and no secret in logs · primary fetch throws → fallback
once · fallback also fails → both statuses logged, no retry loop · missing config →
no fetches.

`wrangler` is not a dependency; the commands below use `npx`.

## Deploy

Edit `wrangler.toml` first: replace `<vercel-production-domain>` in both `SCHEDULER_URL`
and `REMINDER_URL` with the production hostname Vercel serves `/api` on.

```bash
cd infra/cloudflare-scheduler
npx wrangler@latest secret put CRON_SECRET      # paste the SAME value as Vercel's
npx wrangler@latest deploy                      # creates the worker + the cron trigger
npx wrangler@latest deployments list
```

Cron trigger config propagates for up to **15 minutes**. Observe live runs with:

```bash
npx wrangler@latest tail
```

One trigger only — do not add a second entry to `[triggers] crons`; the fallback
lives in the handler.

## Rollback

```bash
cd infra/cloudflare-scheduler
npx wrangler@latest cron delete "*/1 * * * *"    # or delete the trigger in dash.cloudflare.com
npx wrangler@latest delete sociq-scheduler        # optional: remove the worker entirely
```

Then unset `CRON_SECRET` in Vercel and both endpoints become inert (fail closed).
Application code is unaffected by any of this. Restoring Vercel's own cron
declarations is a separate, explicit edit to `vercel.json` — and only viable on a
plan that permits sub-daily schedules.
