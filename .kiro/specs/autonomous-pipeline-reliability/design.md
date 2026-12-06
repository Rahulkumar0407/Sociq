# Autonomous Pipeline Reliability Bugfix Design

## Overview

This design addresses 15 critical reliability failures in the SOCIQ autonomous publishing pipeline. The issues span the complete lifecycle: credential validation, trend discovery, content generation, scheduling, publishing, error handling, and multi-tenant isolation. The fix strategy prioritizes atomic operations, explicit consent verification, proper error handling, and comprehensive testing to ensure production reliability.

**Core Fix Principles:**
1. **Fail-Safe by Default**: Missing credentials, authorization, or consent prevent automation rather than allowing it
2. **Exactly-Once Publishing**: Atomic job claiming with lease fencing prevents duplicates from race conditions
3. **Explicit Consent Gate**: No autonomous publication without user-granted automation consent
4. **Workspace Isolation**: All operations strictly scoped to workspace context with RLS enforcement
5. **Graceful Degradation**: Provider failures trigger backoff, user notification, and recovery paths

## Glossary

- **Bug_Condition (C)**: The specific condition or combination of states that triggers each of the 15 defect scenarios
- **Property (P)**: The expected correct behavior when the system handles the triggering condition
- **Preservation**: Existing functionality that must remain unchanged after fixes (manual mode, successful publications, etc.)
- **Automation Consent**: Explicit user permission required before any autonomous publication
- **Lease Fencing**: PostgreSQL `FOR UPDATE SKIP LOCKED` + claim token pattern preventing concurrent job claims
- **Idempotency Key**: Stable operation identifier preventing duplicate publications on retries
- **Reconciliation**: Conservative verification that a post exists at the provider before marking published
- **Dead Letter**: Terminal job state after exhausting configured retry attempts
- **Circuit Breaker**: Pattern to prevent cascading failures when provider is unavailable

## Bug Details

### Bug Condition Categories

The 15 defects cluster into 6 architectural categories:

#### Category A: Credential & Authorization Gaps (1.1, 1.2, 1.3, 1.14)

**Formal Specification:**
```
FUNCTION isCredentialBugCondition(input)
  INPUT: input of type { workspaceId, operation }
  OUTPUT: boolean
  
  RETURN (
    // Missing AI credentials with automation enabled
    (NOT hasValidAICredentials(input.workspaceId) AND automationEnabled(input.workspaceId))
    OR
    // Stuck state after credential failure
    (hasStuckJobs(input.workspaceId) AND hasValidAICredentials(input.workspaceId))
    OR
    // Publishing without authorization
    (input.operation = "publish" AND NOT hasValidOAuthToken(input.workspaceId, input.platform))
    OR
    // Publishing without explicit consent
    (input.operation = "autonomous_publish" AND NOT hasExplicitConsent(input.workspaceId))
  )
END FUNCTION
```

**Examples:**
- User registers without Groq/Gemini key, automation triggers, fails silently, workspace stuck
- User adds valid key after failure, stuck jobs never retry
- LinkedIn token expired, autonomous cycle publishes anyway
- User never consented to automation, system publishes autonomously

#### Category B: Race Conditions & Concurrency (1.6, 1.12)

**Formal Specification:**
```
FUNCTION isConcurrencyBugCondition(input)
  INPUT: input of type { schedulerInstance, occurrenceId, jobId }
  OUTPUT: boolean
  
  RETURN (
    // Duplicate jobs from concurrent scheduler
    (countDuplicateJobs(input.occurrenceId) > 1)
    OR
    // Duplicate topic/idea creation
    (countDuplicateEntities(input.fingerprint) > 1)
    OR
    // Lease conflict during claim
    (input.jobId.claimToken != expectedClaimToken)
  )
END FUNCTION
```

**Examples:**
- Two cron workers claim the same publication job simultaneously
- Same topic created multiple times from concurrent discovery cycles
- Job re-claimed by second worker after first worker's lease expired

#### Category C: Scheduling & Timezone Issues (1.5, 1.9, 1.10)

**Formal Specification:**
```
FUNCTION isSchedulingBugCondition(input)
  INPUT: input of type { scheduledTime, expectedTime, timezone, schedule }
  OUTPUT: boolean
  
  RETURN (
    // Timezone offset miscalculation
    (input.scheduledTime != input.expectedTime AND input.timezone != "UTC")
    OR
    // Orphaned jobs after schedule change
    (hasJobsForRemovedSlot(input.workspaceId, input.schedule))
    OR
    // Missed slot during downtime
    (wasSlotMissed(input.slotTime, input.downtimeWindow))
  )
END FUNCTION
```

**Examples:**
- User schedules 09:00 PST, publishes at 16:30 UTC (wrong offset)
- User removes posting slot, jobs still queued for that slot
- Server down during scheduled time, publication never happens

#### Category D: Error Handling & Recovery (1.4, 1.7, 1.8, 1.11)

**Formal Specification:**
```
FUNCTION isErrorHandlingBugCondition(input)
  INPUT: input of type { operation, error, retryState }
  OUTPUT: boolean
  
  RETURN (
    // Proceeding with invalid evidence
    (input.operation = "generate" AND NOT hasValidEvidence(input.topicId))
    OR
    // Unbounded retries or permanent stuck state
    (input.retryState.attempts >= maxAttempts AND input.retryState.status != "dead_letter")
    OR
    // Provider failure without backoff
    (isProviderError(input.error) AND NOT hasBackoff(input.retryState))
    OR
    // Mode switch leaves in-flight jobs orphaned
    (input.modeSwitched AND hasInFlightJobs(input.workspaceId))
  )
END FUNCTION
```

**Examples:**
- Empty/missing trend evidence, generates generic content
- Job retries forever or stuck in `queued` after max attempts
- LinkedIn rate limit, immediate retry causes extended lockout
- Mode switched to Manual, autonomous job still publishes

#### Category E: Data Integrity (1.13, 1.15)

**Formal Specification:**
```
FUNCTION isDataIntegrityBugCondition(input)
  INPUT: input of type { workspaceId, userId, dataAccess }
  OUTPUT: boolean
  
  RETURN (
    // Wrong user preferences applied
    (input.operation = "generate" AND getUserPreferences(input.workspaceId) != input.actualPreferences)
    OR
    // Cross-workspace data access
    (input.dataAccess.workspaceId != input.requestingWorkspaceId)
  )
END FUNCTION
```

**Examples:**
- User A's writing style applied to User B's content
- Query returns publications from another workspace

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Manual mode continues to require explicit user approval before each publication
- Valid credentials and authorization produce normal autonomous publishing flow
- Character limits continue to be enforced per platform (LinkedIn 3000, X 280, Instagram 2200)
- Successful publications record correct timestamps and platform identifiers
- Calendar displays scheduled publications matching database state
- Transient failures continue to retry with appropriate backoff
- User account removal prevents publications to that account
- Schedule modifications update the job queue

**Scope:**
All inputs that do NOT trigger one of the 15 bug conditions should be completely unaffected by this fix. This includes:
- Normal autonomous operation with valid credentials, consent, and authorization
- Manual mode publishing flow
- Successful content generation with valid evidence
- Correct timezone calculations for UTC or properly offset times
- Single scheduler execution without concurrent claims
- Normal retry exhaustion handling
- Mode transitions with no in-flight jobs

## Hypothesized Root Cause

Based on codebase analysis and bug descriptions:

### Category A Root Causes:

1. **Missing Credential Pre-Check**: `executeAutonomousCycleForWorkspace` in `lib/automation/runAutonomousCycle.ts` checks automation mode but does not verify AI credentials exist before scheduling cycle jobs. The check happens inside `runAutonomousCycle` which is too late - the job is already queued.

2. **No Recovery Trigger**: When credentials are added via `/api/automation/status`, the system updates the state but does not scan for stuck jobs or trigger retry.

3. **Authorization Check Bypass**: The publisher code in `lib/publishing/linkedin.ts` checks token validity but does not prevent job execution when token is expired/missing. The dispatcher assumes authorization is valid.

4. **Missing Consent Field**: The `agent_state` table has `automationMode` but no explicit `automationConsent` field with timestamp and consent version.

### Category B Root Causes:

1. **Insufficient Job Deduplication**: `createAutomationJob` in `supabaseBackend.ts` has unique constraints for `autonomous_cycle` jobs but `publish` jobs use a weaker check that can race between concurrent scheduler invocations.

2. **Missing Advisory Lock for Scheduler**: The cron endpoint `/api/agent/run` has no distributed lock to prevent concurrent scheduler executions across multiple instances.

3. **Topic Fingerprint Race**: `isDuplicateTopic` check and `saveDiscoveredTopic` write are not atomic - concurrent discoveries can pass the check simultaneously.

### Category C Root Causes:

1. **Naive Timezone Handling**: `computeNextPostingSlot` in `lib/agent/pipeline.ts` correctly computes slots but the API endpoints that receive user input do not consistently use `normalizeScheduleTime` from `lib/publication/timezone.ts`.

2. **No Schedule-Job Reconciliation**: When schedule slots are modified/removed, there is no trigger to cancel or update existing queued jobs.

3. **No Missed Slot Detection**: System startup does not scan for scheduled times that passed during downtime.

### Category D Root Causes:

1. **Empty Evidence Pass-Through**: `assessTrendCandidate` returns assessment but callers do not enforce minimum evidence quality before proceeding to generation.

2. **Incomplete Dead Letter Handling**: Jobs reach max attempts but the dispatcher marks them `dead_letter` without user notification or escalation.

3. **Missing Circuit Breaker**: Provider errors use retry backoff but no circuit breaker prevents cascading failures when provider is persistently unavailable.

4. **Mode Switch Job Handling**: Mode change in `/api/automation/status` updates `automationMode` but does not query for or cancel in-flight autonomous jobs.

### Category E Root Causes:

1. **Scoped Credential Loading**: User preferences are loaded but may use cached/wrong workspace context in concurrent scenarios.

2. **RLS Not Enforced on All Queries**: Most queries use `workspace_id` filter but some direct Supabase client calls bypass the RLS policies.

## Correctness Properties

Property 1: Bug Condition A - Credential & Authorization Validation

_For any_ autonomous operation where AI credentials are missing, OAuth authorization is invalid, or explicit consent has not been granted, the system SHALL prevent automation from proceeding and SHALL surface a clear error to the user with recovery guidance.

**Validates: Requirements 2.1, 2.2, 2.3, 2.14**

Property 2: Bug Condition B - Race Condition Prevention

_For any_ concurrent scheduler execution or duplicate entity creation attempt, the system SHALL use atomic PostgreSQL operations with `FOR UPDATE SKIP LOCKED` and unique constraints to ensure exactly-one job processing and prevent duplicate publications.

**Validates: Requirements 2.6, 2.12**

Property 3: Bug Condition C - Timezone & Scheduling Correctness

_For any_ scheduled publication with timezone-specific times, schedule modifications, or system downtime scenarios, the system SHALL correctly calculate UTC times from user timezones, reconcile jobs with schedule changes, and detect missed slots on startup.

**Validates: Requirements 2.5, 2.9, 2.10**

Property 4: Bug Condition D - Error Handling & Recovery

_For any_ error condition including missing evidence, retry exhaustion, provider failure, or mode transitions, the system SHALL implement graceful degradation with proper backoff, dead-lettering, user notification, and in-flight job cleanup.

**Validates: Requirements 2.4, 2.7, 2.8, 2.11**

Property 5: Bug Condition E - Data Integrity

_For any_ cross-workspace data access or user preference application, the system SHALL enforce strict workspace isolation via Row Level Security and correctly scope all queries to the requesting user's workspace.

**Validates: Requirements 2.13, 2.15**

Property 6: Preservation - Normal Operation Unchanged

_For any_ input that does NOT trigger any bug condition, the fixed system SHALL produce exactly the same behavior as the original system, preserving all existing successful autonomous publishing, manual mode, calendar display, and character limit enforcement.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10**

## Fix Implementation

### Changes Required

#### 1. Credential & Consent Pre-Check (Category A)

**File**: `lib/automation/runAutonomousCycle.ts`

**Function**: `executeAutonomousCycleForWorkspace`

**Specific Changes**:

1. **Add AI Credential Pre-Check**:
   - Before queuing autonomous cycle, verify `hasUsableUserLLMCredentials(workspaceId)`
   - If missing, set `agentState.aiProviderBlocked = true` and return early with clear error
   - Do not queue job if credentials are missing

2. **Add Automation Consent Gate**:
   - New field: `agent_state.automation_consent_granted_at` (timestamp, nullable)
   - New field: `agent_state.automation_consent_version` (string, e.g., "2025-01-15")
   - Check: `automationMode === 'autonomous' AND automation_consent_granted_at IS NOT NULL`
   - If consent missing, return early with `"AUTOMATION_CONSENT_REQUIRED"` error code

3. **Add Recovery Trigger**:
   - In `/api/automation/status` when mode changes to `'autonomous'`:
     - Call `triggerStuckJobRecovery(workspaceId)` to retry eligible failed jobs
     - Clear `aiProviderBlocked` flag if credentials now valid

**File**: `lib/db/supabaseBackend.ts`

**Function**: `getAgentState`, `updateAgentState`

**Specific Changes**:
- Map new `automation_consent_granted_at` and `automation_consent_version` fields
- Add `grantAutomationConsent(workspaceId, version)` method

**File**: `app/api/automation/status/route.ts`

**Specific Changes**:
- Add `consentVersion` body parameter
- When `mode === 'autonomous'` and consent version provided, call `grantAutomationConsent`
- Add stuck job recovery trigger

#### 2. Race Condition Prevention (Category B)

**File**: `lib/db/supabaseBackend.ts`

**Function**: `createAutomationJob`

**Specific Changes**:

1. **Strengthen Publish Job Deduplication**:
   - Add unique constraint: `automation_jobs_publish_occurrence_idx` on `(workspace_id, job_type, publication_id, payload->>'occurrenceId') WHERE status IN ('queued', 'processing')`
   - Modify upsert logic to include occurrenceId in conflict detection
   - Return existing job on conflict instead of creating duplicate

2. **Add Scheduler Advisory Lock**:
   - New RPC function: `acquire_scheduler_lock(workspace_id, lock_version)` returning boolean
   - Uses `pg_advisory_xact_lock` for session-scoped lock
   - Called at start of `/api/agent/run` and dashboard run endpoint

**File**: `lib/agent/memory.ts`

**Function**: `saveDiscoveredTopic`

**Specific Changes**:
- Use `UPSERT` with `ON CONFLICT (workspace_id, fingerprint) DO UPDATE` pattern
- Calculate stable fingerprint from topic title + source identity
- Return existing topic if fingerprint match found

**File**: `app/api/agent/run/route.ts`

**Specific Changes**:
- Call `acquire_scheduler_lock` before processing workspace cycle
- Skip workspace if lock not acquired (another instance processing)
- Release lock via transaction commit

#### 3. Timezone & Scheduling Fixes (Category C)

**File**: `lib/publication/timezone.ts`

**Function**: `normalizeScheduleTime`

**Specific Changes**:
- Already implements correct timezone handling
- Add export for use in API endpoints

**File**: `app/api/publications/route.ts`

**Function**: `POST` handler

**Specific Changes**:
- Apply `normalizeScheduleTime` to all incoming schedule times
- Require `timezone` field when input lacks explicit offset
- Store original timezone in `metadata.userTimezone`

**File**: `lib/automation/scheduleReconciliation.ts` (NEW FILE)

**Specific Changes**:
- New function: `reconcileJobsWithSchedule(workspaceId)`:
  - Fetch current schedule slots from `agent_state.postingSchedule`
  - Fetch all queued `publish` jobs for workspace
  - Cancel jobs whose slot no longer exists in schedule
  - Update job times for modified slots
- Call from schedule update endpoints and mode transitions

**File**: `lib/automation/startupRecovery.ts` (NEW FILE)

**Specific Changes**:
- New function: `detectMissedSlots(workspaceId, now)`:
  - Find publications with `scheduledAt < now` and status `scheduled`
  - For each, check if slot is still in schedule and within catch-up window
  - Either trigger immediate publication or mark as missed with user notification
- Call from worker startup and first cycle after deployment

#### 4. Error Handling & Recovery (Category D)

**File**: `lib/agent/pipeline.ts`

**Function**: `runAutonomousCycle`

**Specific Changes**:

1. **Enforce Evidence Quality Gate**:
   - Before calling `generatePost`, verify `assessTrendCandidate` returns valid evidence
   - If evidence score below threshold or empty, reject topic with `"INSUFFICIENT_EVIDENCE"` code
   - Do not proceed to generation without valid evidence

2. **User Notification on Dead Letter**:
   - When job marked `dead_letter`, create notification record
   - Include error context and suggested recovery action
   - Surface in dashboard "Needs Attention" section

**File**: `lib/automation/dispatcher.ts`

**Function**: `processAutomationBatch`

**Specific Changes**:

1. **Circuit Breaker for Provider Failures**:
   - Track consecutive failures per platform in memory (with Redis for multi-instance)
   - After 3 consecutive failures, open circuit for 5 minutes
   - During circuit open, mark jobs as `queued` with extended `runAt` instead of immediate retry
   - Log circuit state for observability

2. **Mode Transition Job Cleanup**:
   - Detect when `automationMode` changed from previous cycle
   - If switched to `manual`:
     - Cancel all queued `autonomous_cycle` jobs
     - Leave `publish` jobs intact (user may want them)
   - If switched to `autonomous`:
     - Trigger fresh cycle to discover and schedule

**File**: `lib/automation/circuitBreaker.ts` (NEW FILE)

**Specific Changes**:
- `CircuitBreaker` class with states: `CLOSED`, `OPEN`, `HALF_OPEN`
- `recordSuccess(platform)`, `recordFailure(platform)` methods
- `shouldAllowRequest(platform)` → boolean
- Configurable thresholds and recovery timeout

#### 5. Data Integrity Fixes (Category E)

**File**: `lib/db/supabaseBackend.ts`

**Function**: All query methods

**Specific Changes**:

1. **Enforce Workspace Scope on All Queries**:
   - Audit all methods for `workspace_id` filter usage
   - Add `requireWorkspaceId` assertion at start of each method
   - Never use `client.from(table).select()` without workspace filter

2. **RLS Verification Query**:
   - Add `verifyWorkspaceIsolation(workspaceId)` method for testing
   - Attempt cross-workspace query and assert null result
   - Call in integration tests

**File**: `lib/llm/scopedGeneration.ts`

**Function**: `generatePost`

**Specific Changes**:
- Verify `credentials.userId` matches `workspace.owner_id` before use
- Add assertion that preferences loaded match workspace context
- Log warning if credential/user mismatch detected

**File**: `lib/db/migrations/0035_rls_audit.sql` (NEW FILE)

**Specific Changes**:
- Audit all tables for RLS policy existence
- Add `WITH CHECK (workspace_id = current_setting('request.jwt.claims->workspace_id'))` where missing
- Add tests for cross-workspace query blocking

### Migration Summary

| Migration | Purpose |
|-----------|---------|
| `0033_automation_consent.sql` | Add `automation_consent_granted_at`, `automation_consent_version` to `agent_state` |
| `0034_publish_job_dedup_idx.sql` | Add unique index for publish job occurrence deduplication |
| `0035_rls_audit.sql` | Audit and enforce RLS policies on all workspace-scoped tables |
| `0036_scheduler_advisory_lock.sql` | Add `acquire_scheduler_lock` RPC function |

## Testing Strategy

### Validation Approach

The testing strategy follows a three-phase approach:
1. **Exploratory Bug Condition Checking**: Surface counterexamples that demonstrate each bug on unfixed code
2. **Fix Checking**: Verify all inputs where bug conditions hold produce expected correct behavior
3. **Preservation Checking**: Verify all non-buggy inputs produce identical results to original

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate bugs BEFORE implementing fixes. Confirm or refute root cause analysis.

**Test Plan**: Write property-based tests that generate inputs triggering each bug condition. Run on UNFIXED code to observe failures.

**Test Cases**:

1. **Credential Missing Test**: Generate workspace with `automationMode='autonomous'` but no AI credentials, verify job queued anyway (will fail on unfixed code)

2. **Concurrent Scheduler Test**: Simulate two scheduler invocations for same workspace at same instant, verify duplicate jobs created (will fail on unfixed code)

3. **Timezone Offset Test**: Generate schedules with various timezones and verify UTC calculation differs from expected (will fail on unfixed code)

4. **Evidence Missing Test**: Generate topic with empty evidence array, verify generation proceeds anyway (will fail on unfixed code)

5. **Cross-Workspace Test**: Create publications in workspace A, attempt to fetch from workspace B context, verify data returned (will fail on unfixed code)

6. **Mode Switch Test**: Switch mode to manual while autonomous job in-flight, verify job still publishes (will fail on unfixed code)

**Expected Counterexamples**:
- Jobs queued without credential check
- Duplicate publications from race conditions
- Wrong publication times from timezone mishandling
- Generic content from missing evidence
- Cross-workspace data leakage
- Unauthorized publications after mode switch

### Fix Checking

**Goal**: Verify that for all inputs where bug conditions hold, fixed function produces expected behavior.

**Pseudocode:**
```
FOR ALL input WHERE isCredentialBugCondition(input) DO
  result := executeAutonomousCycle_fixed(input)
  ASSERT result.status IN ['skipped', 'failed']
  ASSERT result.errorCode IN ['AI_PROVIDER_REQUIRED', 'AUTOMATION_CONSENT_REQUIRED', 'AUTHORIZATION_INVALID']
END FOR

FOR ALL input WHERE isConcurrencyBugCondition(input) DO
  jobs := createAutomationJob_fixed(input)
  ASSERT count(jobs) = 1
  ASSERT jobs[0].claimToken IS NOT NULL
END FOR

FOR ALL input WHERE isSchedulingBugCondition(input) DO
  result := schedulePublication_fixed(input)
  ASSERT result.scheduledAt = expectedUTC(input.localTime, input.timezone)
END FOR

FOR ALL input WHERE isErrorHandlingBugCondition(input) DO
  result := handleProviderError_fixed(input)
  ASSERT result.hasBackoff = true
  ASSERT result.userNotified = true
END FOR

FOR ALL input WHERE isDataIntegrityBugCondition(input) DO
  result := queryWorkspaceData_fixed(input)
  ASSERT result.workspaceId = input.requestingWorkspaceId
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where bug conditions do NOT hold, fixed function produces same result as original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  result_original := executeAutonomousCycle_original(input)
  result_fixed := executeAutonomousCycle_fixed(input)
  ASSERT result_original = result_fixed
END FOR
```

**Testing Approach**: Property-based testing generates many test cases automatically across the input domain, catching edge cases and providing strong guarantees.

**Test Cases**:

1. **Normal Autonomous Operation**: Workspace with valid credentials, consent, and authorization publishes normally after fix

2. **Manual Mode Preservation**: Manual mode still requires explicit approval after fix

3. **Successful Publication Flow**: Publications with valid evidence and timezone succeed identically

4. **Calendar Consistency**: Calendar still displays publications matching database state

5. **Character Limits**: Platform character limits still enforced correctly

### Unit Tests

**File**: `__tests__/lib/automation/credential-check.test.ts`
- Test credential pre-check blocks cycle when missing
- Test credential pre-check allows cycle when valid
- Test consent gate blocks without explicit grant
- Test recovery triggers on credential addition

**File**: `__tests__/lib/automation/race-prevention.test.ts`
- Test concurrent job creation returns single job
- Test topic deduplication on simultaneous discovery
- Test scheduler lock prevents concurrent workspace processing

**File**: `__tests__/lib/publication/timezone-scheduling.test.ts`
- Test timezone normalization for various IANA zones
- Test DST transition handling
- Test schedule reconciliation cancels orphaned jobs
- Test missed slot detection on startup

**File**: `__tests__/lib/automation/error-handling.test.ts`
- Test evidence quality gate rejection
- Test dead letter notification creation
- Test circuit breaker opens after consecutive failures
- Test mode transition job cleanup

**File**: `__tests__/lib/db/workspace-isolation.test.ts`
- Test cross-workspace query returns null
- Test user preferences correctly scoped
- Test RLS enforcement on direct Supabase client calls

### Property-Based Tests

**File**: `__tests__/properties/autonomous-pipeline.pbt.ts`

Using `fast-check` for property-based testing:

```typescript
// Property 1: Exactly-once publishing guarantee
fc.assert(
  fc.property(
    fc.record({
      workspaceId: fc.uuid(),
      occurrenceId: fc.uuid(),
      concurrentSchedulers: fc.integer({ min: 2, max: 5 })
    }),
    async (input) => {
      // Simulate concurrent scheduler invocations
      const results = await Promise.all(
        Array(input.concurrentSchedulers).fill(0).map(() =>
          createAutomationJob({
            workspaceId: input.workspaceId,
            jobType: 'publish',
            publicationId: `pub_${input.occurrenceId}`,
            payload: { occurrenceId: input.occurrenceId }
          })
        )
      );
      // All results should return the same job ID
      const jobIds = new Set(results.map(r => r._id));
      return jobIds.size === 1;
    }
  )
);

// Property 2: No unauthorized publishing
fc.assert(
  fc.property(
    fc.record({
      workspaceId: fc.uuid(),
      hasConsent: fc.boolean(),
      hasCredentials: fc.boolean(),
      hasAuthorization: fc.boolean()
    }),
    async (input) => {
      setupWorkspace(input);
      const result = await executeAutonomousCycle(input.workspaceId);
      if (!input.hasConsent || !input.hasCredentials || !input.hasAuthorization) {
        return result.status === 'skipped' && result.errorCode?.includes('REQUIRED');
      }
      return true;
    }
  )
);

// Property 3: No cross-workspace data leakage
fc.assert(
  fc.property(
    fc.record({
      workspaceA: fc.uuid(),
      workspaceB: fc.uuid(),
      publicationData: fc.anything()
    }),
    async (input) => {
      await createPublication(input.workspaceA, input.publicationData);
      const result = await getPublications(input.workspaceB);
      return result.length === 0;
    }
  )
);

// Property 4: No permanent stuck states
fc.assert(
  fc.property(
    fc.record({
      workspaceId: fc.uuid(),
      failedAttempts: fc.integer({ min: 0, max: 10 })
    }),
    async (input) => {
      const job = await createJobWithAttempts(input.workspaceId, input.failedAttempts);
      const maxAttempts = 5;
      if (input.failedAttempts >= maxAttempts) {
        return job.status === 'dead_letter';
      }
      return job.status === 'queued';
    }
  )
);

// Property 5: Calendar consistency with database
fc.assert(
  fc.property(
    fc.record({
      workspaceId: fc.uuid(),
      publications: fc.array(fc.record({
        scheduledAt: fc.date(),
        status: fc.constant('scheduled')
      }))
    }),
    async (input) => {
      await createPublications(input.workspaceId, input.publications);
      const calendar = await getCalendar(input.workspaceId);
      const dbPubs = await listPublications(input.workspaceId, { status: 'scheduled' });
      return calendar.length === dbPubs.length;
    }
  )
);
```

### Integration Tests

**File**: `scripts/test-autonomous-pipeline-reliability.ts`

Full pipeline integration test covering:

1. **Credential Setup Flow**:
   - User registers without credentials
   - Attempt autonomous cycle → blocked with clear error
   - User adds credentials
   - Stuck job recovery triggered automatically
   - Cycle succeeds on retry

2. **Concurrent Scheduler Simulation**:
   - Start 5 parallel scheduler invocations
   - All return same job (deduplication)
   - Exactly one publication appears

3. **Multi-Timezone Schedule**:
   - Create schedules for PST, EST, IST, UTC
   - Verify each calculates correct UTC instant
   - Verify DST transition handled correctly

4. **Provider Failure Recovery**:
   - Mock LinkedIn returning rate limit errors
   - Verify backoff applied
   - Verify circuit breaker opens after threshold
   - Verify user notification created

5. **Mode Transition Safety**:
   - Schedule autonomous publication
   - Switch to manual mode
   - Verify autonomous jobs cancelled
   - Verify manual flow still works

6. **Workspace Isolation Audit**:
   - Create data in workspace A
   - Attempt all operations from workspace B context
   - Verify no data returned

### Validation Commands

```bash
# Type check
npx tsc --noEmit

# Unit tests
npm test -- --run __tests__/lib/automation

# Property-based tests
npm test -- --run __tests__/properties

# Integration test
npx tsx scripts/test-autonomous-pipeline-reliability.ts

# Build
npm run build
```
