# SOCIQ scheduler trigger — Cloudflare Worker (free tier)

Rings the bell for SOCIQ's scheduler. Contains **no application logic**: it
performs authenticated HTTPS GETs against the Vercel-hosted scheduler endpoints
and logs the result.

It drives **two schedules from one Worker** — this is one scheduler extended,
not two schedulers:

| Cron (UTC) | Meaning | Endpoint |
|---|---|---|
| `* * * * *` | per-minute publish + notification sweep | `$SCHEDULER_URL`, `$NOTIFICATIONS_URL` |
| `30 18 * * *` | **daily 00:00 Asia/Kolkata** trending cache refresh | `$TRENDING_URL` |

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

## Timezone: why `30 18 * * *` is midnight IST

Cloudflare Cron Trigger expressions are evaluated in **UTC**. Asia/Kolkata is a
fixed **+05:30** offset with no daylight saving, so:

```
00:00 IST on day N  ==  18:30 UTC on day N-1  ==  cron "30 18 * * *"
```

This was verified against Cloudflare's Cron Trigger documentation rather than
assumed, and the constant is asserted by the test suite and cross-checked
against this repo's `wrangler.toml`.

The batch date is computed in the **application**, from the IST calendar at
invocation time (`lib/trending/canonical.ts` → `istDateKey`). A delayed or
retried trigger therefore still files its batch under the correct IST day —
deriving the date from the UTC clock would file it a day early.

## Flow

```
Cloudflare Cron (UTC, every minute)
  → GET $SCHEDULER_URL  (x-cron-secret: $CRON_SECRET)   → /api/cron/publish
        2xx → log and stop. The fallback is NOT called.     → processAutomationBatch()
        non-2xx / network failure
  → GET $REMINDER_URL   (same header, exactly once)     → /api/publications/reminders/process
                                                             → processScheduledReminders()

Cloudflare Cron (UTC, 18:30 daily == 00:00 IST)
  → GET $TRENDING_URL   (same header, exactly once)     → /api/cron/trending
                                                             → refreshTrendingBatchesForDate()
```

The reminder endpoint is a **failure-only fallback inside this Worker**, not a
second scheduled trigger. There is no recursion and no retry loop: at most one
primary call plus one fallback call per invocation.

A failed trending refresh is reported but **never escalates to the reminder
fallback** — that fallback is about publishing, not discovery. Re-running the
daily trigger is safe: batches already `ready` for the IST date are served from
cache and are never regenerated.

## What the Worker knows — and does not know

| Known | Not known |
|---|---|
| `SCHEDULER_URL`, `REMINDER_URL`, `NOTIFICATIONS_URL`, `TRENDING_URL`, `CRON_SECRET` | Supabase URL, anon key, service-role key, database credentials, RLS, any DB token |

It reaches the database only indirectly, through the application endpoint. Nothing
about Supabase belongs in `wrangler.toml` or in Cloudflare secrets.

## Files

| Path | Purpose |
|---|---|
| `src/index.js` | the `scheduled()` handler, routing by `controller.cron` |
| `wrangler.toml` | worker config + both cron triggers + non-secret vars |
| `test/index.test.js` | offline behavioural tests (fetch stubbed; never touches production) |
| `package.json` | `npm test` plus convenience deploy scripts |

## Behaviour and safety details

- **Routing:** `controller.cron` selects the endpoint. The per-minute tick never
  calls the trending endpoint, so refreshes cannot fire N times a day by
  accident, and the daily tick never publishes.
- **Methods:** `GET`, which the routes support (`GET` delegates to `POST` on the
  reminder route; `/api/cron/publish` and `/api/cron/trending` export both).
- **Auth header:** `x-cron-secret`. Both routes accept `Authorization: Bearer` or
  this header, and **fail closed** — `503` when `CRON_SECRET` is unset in Vercel,
  `401` when it does not match.
- **Success:** any HTTP 2xx. An idle-but-healthy tick returns `200` with
  `claimed:0, recovered:0` — that is a pass, not a failure.
- **Timeouts:** 55 s primary (kept under the route's `maxDuration = 60` so a slow
  but successful tick is not misread as a failure), 30 s fallback, 290 s trending
  (that route allows `maxDuration = 300`, as it walks every combination).
- **Logging:** one JSON line per invocation with the cron expression, timestamp,
  primary status, and fallback status/error when used. The secret is never
  logged — only failure *classes* (`err.name`) are.
- **Missing config:** logs `config_missing` and performs **zero** fetches, so a
  bad deploy cannot spam the endpoints.

## Local test (offline)

```bash
cd infra/cloudflare-scheduler
npm test        # node --test; 11 cases
```

Cases A–G (unchanged): primary 200 → fallback not called · primary 500 → fallback
exactly once · primary 401 → fallback once and no secret in logs · primary fetch
throws → fallback once · fallback also fails → both statuses logged, no retry loop
· missing config → no fetches · notifications endpoint invoked.

Cases H–K (trending schedule): daily cron routes to trending only and never
publishes · per-minute cron never calls trending · daily cron with trending
misconfigured performs no fetches and leaks no secret · a trending failure is
reported without escalating to the publish fallback.

`wrangler` is not a dependency; the commands below use `npx`.

## Deploy

Edit `wrangler.toml` first: replace `<vercel-production-domain>` in
`SCHEDULER_URL`, `REMINDER_URL`, `NOTIFICATIONS_URL` and `TRENDING_URL` with the
production hostname Vercel serves `/api` on.

```bash
cd infra/cloudflare-scheduler
npx wrangler@latest secret put CRON_SECRET      # paste the SAME value as Vercel's
npx wrangler@latest deploy                      # creates the worker + both cron triggers
npx wrangler@latest deployments list
```

Cron trigger config propagates for up to **15 minutes**. Observe live runs with:

```bash
npx wrangler@latest tail
```

Both schedules live in the single `[triggers] crons` array of this one Worker.
Adding a *third* schedule means adding one more entry there and one more branch in
`scheduled()` — not deploying another scheduler.

## Rollback

```bash
cd infra/cloudflare-scheduler
npx wrangler@latest cron delete "*/1 * * * *"    # stop the per-minute publish sweep
npx wrangler@latest cron delete "30 18 * * *"    # stop the daily trending refresh
npx wrangler@latest delete sociq-scheduler        # optional: remove the worker entirely
```

Unset `CRON_SECRET` in Vercel and every endpoint becomes inert (fail closed).
With the trending cron deleted, `/api/cron/trending` simply stops being called —
the autonomous cycle still works, falling back to per-workspace discovery.
Application code is unaffected by any of this. Restoring Vercel's own cron
declarations is a separate, explicit edit to `vercel.json` — and only viable on a
plan that permits sub-daily schedules.
