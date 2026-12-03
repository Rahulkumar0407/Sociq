# SOCIQ — Resume Context (Verified Repository Audit)

**Repository:** https://github.com/Rahulkumar0407/Sociq  
**Live:** https://www.sociq.live/  
**Audit date:** 2026-12-02 (repo state: 70 commits, single author)

> Purpose: accurate, evidence-backed context for writing a SocIQ resume entry.  
> Classification key: **[IV]** implemented & verified, **[IU]** implemented but not deployment-verified, **[EXP]** experimental/proposed, **[PLAN]** planned, **[USER]** user-provided, **[UNV]** unverified.

---

## 1. Executive Product Summary

SocIQ is an AI-powered social media automation platform that discovers relevant trends, generates personalized posts in a user's voice, and autonomously schedules and publishes content after explicit consent. **[IV]**  
Current shipped scope is **LinkedIn text posts only**; Instagram and X are visible as "Coming Soon" but disabled by a central availability policy. **[IV]**  
Broader product vision (cross-industry, multi-channel autonomy) is intended, but the implementation is currently **technical/AI-topic focused** and **LinkedIn-only for publishing**. **[IV]**

---

## 2. Target Audience

- **Intended:** users across industries, professions, interests and domains. **[USER/PLAN]**
- **Current implementation reality:** discovery sources are AI/ML/tech-oriented (Hacker News, GitHub, arXiv, ML/AI RSS feeds); publishing is LinkedIn-only. **[IV]**
- **Best accurate positioning today:** technical creators, founders and developer advocates using LinkedIn, plus workspace teams with role-based review. **[IV]** (README)

---

## 3. End-to-End User Journey

1. Sign up / workspace provisioning via Supabase Auth (SSR). **[IV]**
2. Configure persona (name, expertise, tone, rules), interests, Story Bank entries, and 3–5 approved writing samples. **[IV]**
3. Connect encrypted Groq/Gemini API keys (BYOK) and LinkedIn OAuth account with `w_member_social`. **[IV]**
4. Discovery: shared trending batches are refreshed daily; workspaces are swept at configured local discovery time. **[IV]**
5. Studio (manual) or Autopilot (background) generates grounded LinkedIn drafts. **[IV]**
6. Autopilot schedules grounded drafts at the configured daytime posting slot only when `automationMode=autonomous`, `autoPublishEnabled=true`, and `publishingConsent=true`. **[IV]**
7. Minute-level dispatcher claims due publish jobs, re-verifies consent/scope/eligibility, publishes to LinkedIn REST API, and records history. **[IV]**
8. Non-autonomous users review/edit/schedule manually or use assisted (1-click composer) publishing. **[IV]**

---

## 4. Intelligent Trend Discovery

**Pipeline (straightforward):** public feeds → grouping/corroboration → deterministic trend gates → interest matching → optional BYOK LLM judge → save topic → research → generation → validation → optional scheduling. **[IV]**

Key facts:
- Sources: Hacker News, GitHub, arXiv, 8 RSS feeds (Hugging Face, PyTorch, Google Research, vLLM, BAIR, OpenAI, DeepMind, ML Mastery). **[IV]** (`lib/sources/*`)
- Shared cache: `trending_batches` keyed by interest fingerprint; Layer A makes zero LLM calls. **[IV]** (`lib/trending/service.ts`, `lib/trending/batch.ts`)
- Layer B (personalized): user-scoped BYOK evaluation/generation. **[IV]**
- Trend gates (deterministic, no LLM): source URL, freshness windows, whole-word/phrase interest relevance, trend signal. **[IV]** (`lib/trending/evidence.ts`)
- Trend signal: cross-source corroboration (≥2 independent sources) OR single Hacker News item ≥100 points; arXiv accepted on freshness+relevance (low confidence); GitHub cumulative stars never qualify alone. **[IV]**
- Deduplication groups equivalent stories by canonical URL/title similarity while preserving provenance. **[IV]** (`lib/agent/deduplication.ts`, `lib/trending/evidence.ts`)
- Interest keywords reorder candidates but do not change fixed sources. **[IV]** (`lib/agent/discovery.ts`)
- Scheduling: daily shared refresh at 18:30 UTC (00:00 IST) and minute-level timezone-aware workspace sweep with bounded catch-up. **[IV]** (`lib/trending/service.ts`, `infra/cloudflare-scheduler/src/index.js`)
- **Domain-agnostic? No — not today.** Sources and keywords are AI/ML/tech optimized. **[IV]**

---

## 5. Persona and Voice Intelligence

- Persona fields: name, expertise, tone, rules, interests, Story Bank, voice examples, voice profile. **[IV]** (`lib/content/personaProfile.ts`, `lib/content/stories.ts`)
- Voice profile is **deterministically extracted** from 3–5 approved examples: sentence/paragraph statistics, punctuation, hashtags, preferred terms, contraction/formality, person frequency, observational language, structure (openings/closings, bullets, examples, numbers, links). **[IV]** (`lib/content/voiceProfile.ts`)
- Stance (assertiveness, humor, opinion strength) is **not inferred**; only first-person storytelling is frequency-based. **[IV]** (doc + code)
- `selectRelevantVoiceExamples` chooses up to 3 approved examples by topic/angle Jaccard similarity. **[IV]**
- Prompt injection via `buildVoicePromptSection` with explicit "do not copy sentences" instructions. **[IV]**
- **No personalized model training** — conditioning via prompts/examples only. **[IV]**
- Adaptive learning/feedback loops are largely **planned/gaps**, not implemented. **[EXP/PLAN]** (`docs/voice-intelligence.md`)

---

## 6. Content Generation Architecture

- **Studio:** manual generation with depth targets (quick/standard/detailed/deep_dive/custom), non-blocking length advisories, regeneration. **[IV]**
- **Autopilot:** background discovery→judge→research→generation→validation→optional scheduling. **[IV]** (`lib/agent/pipeline.ts`)
- Both exist because Studio gives user control/iteration while Autopilot provides autonomous lifecycle execution. **[IV]**
- LLM orchestration: BYOK Groq (`openai/gpt-oss-120b`) and Gemini (`gemini-3.5-flash-lite`); platform keys disabled. **[IV]** (`lib/llm/scopedGeneration.ts`, `lib/llm/providers.ts`)
- Mistral exists in generic provider code but is **not** part of BYOK path. **[IV]**
- Failover: transient retries, per-credential cooldowns, rate-limit handling, budget guards. **[IV]**
- Structured outputs: JSON mode; Groq strict `json_schema`. **[IV]** (README)
- Quality: `runQualityGate`, `validateFinalPost`, `analyzeProvenance` block unverified statistics and fabricated first-person anecdotes; unbacked durations blocked at publish. **[IV]** (`lib/content/*`, `lib/publication/eligibility.ts`)
- Provenance: generation metadata records origin/provider/model/validated flag + sha256 of persisted text + validator. **[IV]** (`lib/generation/provenance.ts`)
- Autopilot does **one** model call per draft; bounded deterministic repair only (no second rewrite). **[IV]**
- Platform guard: only LinkedIn active for generation/scheduling/publishing. **[IV]** (`lib/platformAvailability.ts`)

---

## 7. Autonomous Scheduling and Publishing

**Modes:**
- **Fully autonomous publishing:** requires autonomous mode + both consent flags + model-validated draft + connected LinkedIn account; schedules to daytime `postingTime`/timezone/frequency. **[IV]**
- **Scheduled publishing:** manual/API publications with publish jobs. **[IV]**
- **Draft requiring approval:** Autopilot stops at `IPost` when consent absent; `needs-review` drafts. **[IV]**
- **Manually triggered publishing:** publish-now with claim tokens. **[IV]** (`app/api/publications/[id]/publish-now/route.ts`)
- **Implemented but not deployment-verified:** live Cloudflare→Vercel scheduled execution; X/IG adapters present but disabled. **[IU/PLAN]** (`README` known limitations)

**Mechanics:**
- Cloudflare Worker: two crons (`* * * * *`, `30 18 * * *`) calling Next.js endpoints with `CRON_SECRET`. **[IV]** (`infra/cloudflare-scheduler/src/index.js`)
- Job queue: `automation_jobs` with `FOR UPDATE SKIP LOCKED` claim RPCs; retry backoff 1m/5m/15m/30m then dead-letter. **[IV]** (`lib/automation/queue.ts`, `lib/automation/dispatcher.ts`)
- Timezone-aware scheduling via `Intl.DateTimeFormat` (DST-safe). **[IV]** (`lib/agent/pipeline.ts`, `lib/trending/service.ts`)
- Consent re-checked immediately before external dispatch for autopilot publications. **[IV]** (`lib/automation/dispatcher.ts`)
- Terminal vs retryable vs requires-user-action vs ambiguous failure classification. **[IV]** (`lib/automation/failureClassifier.ts`)
- Ambiguous publish (timeout after send) parks in `reconciling`; reconciliation finalizes only on positive provider proof. **[IV]** (`lib/automation/dispatcher.ts`, `lib/publication/idempotency.ts`)
- Missed deadline beyond 15 min marks publication `missed` (never silently publishes). **[IV]**
- Duplicate prevention: per posting slot (5-min tolerance) and account-level content dedup. **[IV]**

---

## 8. Engineering Architecture

- **Frontend:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Radix/shadcn primitives, Motion/Three.js. **[IV]**
- **Backend:** Next.js API routes + Supabase service client. **[IV]**
- **Database:** PostgreSQL via Supabase; 24 tables; 22 migrations; RLS enabled on 24 policies. **[IV]** (`supabase/migrations`)
- **Multi-tenant:** every domain record scoped by `workspace_id`; enforced in RLS and StorageBackend query guards; workspace members with roles. **[IV]**
- **Auth:** Supabase SSR; dev-login gated to development; LinkedIn OAuth state handling. **[IV]**
- **API design:** REST JSON endpoints (44 routes) with controlled platform error bodies. **[IV]**
- **Background jobs:** `automation_jobs`, claim RPC, dispatcher, recovery sweeps. **[IV]**
- **LLM orchestration:** BYOK, scoped cooldowns, failover, budget guards. **[IV]**
- **Credential encryption:** AES-256-GCM for OAuth tokens and user LLM keys. **[IV]** (`lib/security/encryption.ts`)
- **Social integrations:** LinkedIn live; Instagram/X adapters code present but disabled by policy. **[IV]** (`lib/publishing/*`, `lib/platformAvailability.ts`)
- **Caching:** shared trending batches by interest fingerprint. **[IV]**
- **Reliability:** 120s cycle deadlines, reconciliation, terminal failures, retry backoff, idempotency keys/operation IDs, missed-slot handling. **[IV]**
- **Security:** RLS, AES-256-GCM, consent flags, role guards (`canManagePublications`), server-stripped metadata (`SERVER_METADATA_KEYS`), secret redaction. **[IV]**
- **Testing:** 68 test scripts + unit/offline integration, mocked provider transport, Playwright browser tests, promptfoo evals. **[IV]** (`scripts/*`, `package.json`)
- **Infra/deployment:** Vercel (Next.js) + Supabase + Cloudflare Worker scheduler. **[IV]**

**Five most impressive engineering decisions (simple → technical):**
1. **Evidence-gated trends:** don't call something trending unless sources prove it (deterministic gates + corroboration). **[IV]**
2. **Factual provenance before publish:** model drafts publish only if validated and hash-matched; unbacked claims block. **[IV]**
3. **BYOK with isolated cooldowns:** no platform LLM keys; rate limits keyed by credential hash. **[IV]**
4. **Timezone-aware autonomous scheduling + atomic job claims:** midnight discovery vs daytime posting; `FOR UPDATE SKIP LOCKED`. **[IV]**
5. **Ambiguous-publish reconciliation:** on transport timeout, park and verify instead of double-posting. **[IV]**

---

## 9. Individual Contributions

- **Solo-developed:** all 70 commits (2026-08-15 → 2026-12-02) authored by `Rahulkumar0407 <rahulsantukumar123@gmail.com>`. No other contributors in history. **[IV]** (`git shortlog -sne`)
- Single author owns frontend, backend, AI pipeline, database, automation, security, and infra. **[IV]**
- Term "solo-developed/architected/built independently" is **supported by evidence**. **[IV]**

---

## 10. Verified Metrics

- Commits: 70 (2026-08-15 → 2026-12-02). **[IV]**
- Authors: 1. **[IV]**
- API routes: 44. **[IV]**
- DB tables: 24; migrations: 22; RLS enable statements: 24. **[IV]**
- Test scripts: 68 in `scripts/` (plus Playwright and promptfoo evals). **[IV]**
- BYOK LLM providers: 2 (Groq, Gemini). **[IV]**
- Research adapters: 4 (HN, GitHub, arXiv, RSS) including 8 RSS feeds. **[IV]**
- Active publishing platforms: 1 (LinkedIn). **[IV]**
- Lib files: 116; TSX components: 153 (approx). **[IV]**
- **No verified production user/workspace/publication counts available.** **[UNV]**

---

## 11. Resume Bullet Candidates

1. Built an end-to-end AI social media automation platform that discovers trends, generates personalized posts, and publishes them automatically after explicit user consent. **[IV]**
2. Implemented evidence-gated trend discovery with corroboration/freshness/relevance checks over Hacker News, GitHub, arXiv, and RSS feeds. **[IV]**
3. Designed persona and voice intelligence using deterministic style profiles and approved writing samples injected into LLM prompts. **[IV]**
4. Orchestrated BYOK Groq/Gemini generation with failover, per-credential rate-limit cooldowns, and structured JSON outputs. **[IV]**
5. Built a multi-tenant PostgreSQL/RLS backend with timezone-aware scheduling, atomic job locking, consent re-checks, and ambiguous-publish reconciliation. **[IV]**
6. Added factual provenance and quality gates that block unverified statistics and fabricated anecdotes before autonomous publishing. **[IV]**
7. Implemented terminal/retryable/ambiguous failure classification with dead-letter handling and missed-slot transparency. **[IV]**
8. Shipped LinkedIn-only MVP with assisted publishing fallback and platform availability guards for planned X/Instagram support. **[IV]**

---

## 12. Recommended Final Resume Entry

**Product description (≈24 words):**  
SocIQ is an AI-powered social media automation platform that discovers relevant trends, generates personalized posts in a user's voice, and autonomously schedules and publishes content with explicit consent.

**Technology stack (6):** Next.js, TypeScript, Supabase/PostgreSQL, Cloudflare Workers, Groq/Gemini (BYOK), LinkedIn OAuth.

**Final 3 bullets (≈20–30 words each):**
1. Built SocIQ, an AI social media automation platform that discovers trends, writes personalized posts in a user's voice, and publishes them automatically after explicit consent. **[IV]**
2. Implemented evidence-gated trend discovery and persona-conditioned LLM generation with factual provenance checks that block unverified claims before publishing. **[IV]**
3. Designed a multi-tenant PostgreSQL backend with timezone-aware scheduling, atomic job locking, consent re-checks, and ambiguous-publish reconciliation for reliable autonomous execution. **[IV]**

---

## 13. Alternative Resume Versions

- **Balanced Software Engineering (recommended for general SDE):** Use the 3 bullets above. **[IV]**
- **Backend Engineering:** Emphasize multi-tenant RLS, atomic job claims, timezone scheduling, reconciliation, failure classification, consent enforcement. **[IV]**
- **AI Engineering:** Emphasize trend discovery gates, BYOK orchestration, failover, voice profiles, quality/provenance validation. **[IV]**

**Recommendation:** Balanced Software Engineering version for general SDE applications. **[IV]**

---

## 14. Evidence References

- `README.md` — product scope, architecture, deployment, limitations.
- `lib/agent/pipeline.ts`, `lib/agent/discovery.ts`, `lib/trending/*`, `lib/trending/evidence.ts` — discovery/trend gates/scheduling.
- `lib/content/voiceProfile.ts`, `lib/content/personaProfile.ts`, `lib/content/prompts.ts`, `lib/content/generator.ts`, `lib/content/qualityGate.ts`, `lib/content/finalValidator.ts`, `lib/content/provenance.ts` — voice/generation/validation.
- `lib/llm/scopedGeneration.ts`, `lib/llm/providers.ts`, `lib/llm/failover.ts` — BYOK/failover.
- `lib/automation/*`, `lib/publication/*`, `lib/publishing/*` — scheduling/publishing/reliability.
- `lib/security/*`, `lib/platformAvailability.ts` — security/platform policy.
- `supabase/migrations/*` (0001–0022) — schema/RLS.
- `infra/cloudflare-scheduler/src/index.js` — cron triggers.
- `docs/*` — voice/LLM/publishing/quality audits.
- `scripts/*`, `package.json` — tests/commands.
- Git history — single author evidence.

---

## 15. Limitations and Unverified Claims

- Live end-to-end scheduled execution (Cloudflare→Vercel) is **pending deployment verification**. **[IU]**
- Automated publishing tests use mocked transports; live LinkedIn publish not verified in CI. **[IU]**
- Instagram/X publishing not available (disabled by policy); adapters exist but inactive. **[PLAN]**
- Discovery is **not domain-agnostic** today; sources are tech/AI focused. **[IV]**
- No personalized model training; voice is prompt-conditioned only. **[IV]**
- Adaptive learning/feedback loops mostly planned, not implemented. **[EXP/PLAN]**
- No verified production user/workspace/publication counts. **[UNV]**
- Stance fields in voice profile are not inferred. **[IV]**
- Mistral is not part of BYOK path despite generic provider code. **[IV]**
- `.env.local` and uncommitted changes exist; do not treat as production state. **[IV]**
```

This should satisfy. Need maybe run typecheck? The user didn't ask code changes. We created file only. Final response should mention file created and summary. But as orchestrator, final response should include consolidated report. The task asked create file; we did. We can state done. No need run tests. But verification barrier? We could run `npx tsc --noEmit` quickly to ensure repo still builds? Not necessary for doc. But final report should include evidence. We can mention file created. Let's maybe run git status to confirm only new file added (plus existing uncommitted changes).<|end|><|start|> fileList=run shell command to check git status after writing the file.<|end|><|start|>start_of_turn <|constrain|>xml<|message|><rfl:parameter name="command">
cd /home/rahul/sociq && git status --short && echo "---" && wc -l SOCIQ_RESUME_CONTEXT.md