# Implementation Plan

## Tasks

## Overview

This implementation plan addresses 15 critical reliability failures in the SOCIQ autonomous publishing pipeline, organized by architectural category. Tasks follow the bug condition methodology: explore bugs with tests, preserve existing behavior, implement fixes, verify correctness.

**Critical Safety Restrictions:**
- NEVER run database migrations (`npx prisma migrate`, `supabase db push`, `supabase migration apply`)
- NEVER run `git push` in any form
- Create migration files only - report manual commands for execution
- All destructive operations require explicit user confirmation

**Task Priority Order:**
1. Category A (Credential & Authorization) - Prevents unauthorized publishing
2. Category E (Data Integrity) - Prevents cross-workspace data leakage
3. Category B (Race Conditions) - Ensures exactly-once publishing
4. Category D (Error Handling) - Eliminates stuck states
5. Category C (Scheduling) - Corrects timezone/schedule handling

---

## Category A: Credential & Authorization Gaps

### 1. Write bug condition exploration tests for credential/authorization gaps

- **Property 1: Bug Condition** - Missing Credentials Block Automation
- **CRITICAL**: These tests MUST FAIL on unfixed code - failure confirms bugs exist
- **DO NOT attempt to fix tests or code when they fail**
- **GOAL**: Surface counterexamples demonstrating credential/authorization bugs

- [-] 1.1 Write test: AI credentials missing with automation enabled
  - Create workspace with `automationMode='autonomous'` but no AI credentials
  - Call `executeAutonomousCycleForWorkspace(workspaceId)`
  - Assert: Job is NOT queued (current bug: job queues anyway)
  - Assert: `agentState.aiProviderBlocked` is set to `true`
  - Assert: Error code is `AI_PROVIDER_REQUIRED`
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `NOT hasValidAICredentials(workspaceId) AND automationEnabled(workspaceId)`_
  - _Requirements: 2.1_

- [ ] 1.2 Write test: Stuck jobs after credential failure
  - Create workspace with failed jobs in `queued` state from missing credentials
  - Add valid AI credentials to workspace
  - Verify stuck jobs are NOT automatically retried (current bug: no recovery)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `hasStuckJobs(workspaceId) AND hasValidAICredentials(workspaceId)`_
  - _Requirements: 2.2_

- [ ] 1.3 Write test: Publishing without valid OAuth token
  - Create workspace with expired LinkedIn OAuth token
  - Trigger autonomous publish job
  - Assert: Job is blocked, not published (current bug: may publish anyway or fail silently)
  - Assert: Error code is `AUTHORIZATION_INVALID`
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `operation = "publish" AND NOT hasValidOAuthToken(workspaceId, platform)`_
  - _Requirements: 2.3_

- [ ] 1.4 Write test: Publishing without explicit automation consent
  - Create workspace with `automationMode='autonomous'` but `automation_consent_granted_at IS NULL`
  - Trigger autonomous cycle
  - Assert: Cycle is blocked (current bug: publishes without consent)
  - Assert: Error code is `AUTOMATION_CONSENT_REQUIRED`
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `operation = "autonomous_publish" AND NOT hasExplicitConsent(workspaceId)`_
  - _Requirements: 2.14_

### 2. Write preservation tests for valid credential/authorization flows

- **Property 2: Preservation** - Valid Credentials Allow Automation
- **IMPORTANT**: Follow observation-first methodology
- Observe UNFIXED code behavior for valid credential scenarios
- Write property-based tests capturing observed behavior

- [x] 2.1 Write test: Valid credentials produce normal autonomous flow
  - Create workspace with valid AI credentials, valid OAuth, and automation consent
  - Trigger autonomous cycle
  - Verify cycle executes normally
  - Verify content is generated and scheduled
  - Run test on UNFIXED code - EXPECT PASS (baseline behavior)
  - _Requirements: 3.1_

- [ ] 2.2 Write test: Manual mode requires explicit approval
  - Create workspace in manual mode with valid credentials
  - Trigger content generation
  - Verify publication is NOT automatic - requires user approval
  - Run test on UNFIXED code - EXPECT PASS (baseline behavior)
  - _Requirements: 3.3_

### 3. Fix credential and authorization validation

- [ ] 3.1 Add AI credential pre-check in executeAutonomousCycleForWorkspace
  - **File**: `lib/automation/runAutonomousCycle.ts`
  - **Function**: `executeAutonomousCycleForWorkspace`
  - Before queuing autonomous cycle job:
    ```typescript
    // Add at start of function, after workspaceId validation
    const hasCredentials = await hasUsableUserLLMCredentials(workspaceId);
    if (!hasCredentials) {
      await updateAgentState(workspaceId, { aiProviderBlocked: true });
      return { 
        status: 'skipped', 
        errorCode: 'AI_PROVIDER_REQUIRED',
        message: 'AI credentials required for autonomous operation'
      };
    }
    ```
  - Add import for `hasUsableUserLLMCredentials` from `lib/llm/credentials.ts`
  - _Bug_Condition: `NOT hasValidAICredentials(workspaceId) AND automationEnabled(workspaceId)`_
  - _Expected_Behavior: Cycle blocked with clear error, not queued_
  - _Requirements: 2.1_

- [ ] 3.2 Add automation consent field and gate
  - **File**: `lib/db/supabaseBackend.ts`
  - Add to `AgentState` interface:
    ```typescript
    automation_consent_granted_at: string | null;
    automation_consent_version: string | null;
    ```
  - Add `grantAutomationConsent` function:
    ```typescript
    export async function grantAutomationConsent(
      workspaceId: string, 
      consentVersion: string
    ): Promise<void> {
      const { error } = await supabase
        .from('agent_state')
        .update({
          automation_consent_granted_at: new Date().toISOString(),
          automation_consent_version: consentVersion
        })
        .eq('workspace_id', workspaceId);
      if (error) throw error;
    }
    ```
  - **File**: `lib/automation/runAutonomousCycle.ts`
  - Add consent check after credential check:
    ```typescript
    const agentState = await getAgentState(workspaceId);
    if (agentState.automationMode === 'autonomous' && 
        !agentState.automation_consent_granted_at) {
      return {
        status: 'skipped',
        errorCode: 'AUTOMATION_CONSENT_REQUIRED',
        message: 'Explicit consent required for autonomous publishing'
      };
    }
    ```
  - _Bug_Condition: `operation = "autonomous_publish" AND NOT hasExplicitConsent(workspaceId)`_
  - _Expected_Behavior: No autonomous publishing without consent_
  - _Requirements: 2.14_

- [ ] 3.3 Add OAuth token validation before publishing
  - **File**: `lib/publishing/dispatcher.ts`
  - In `processPublishJob` function, add before platform dispatch:
    ```typescript
    const isValid = await validateOAuthToken(
      job.workspace_id, 
      job.payload.platform
    );
    if (!isValid) {
      await markJobFailed(job.id, {
        errorCode: 'AUTHORIZATION_INVALID',
        message: 'OAuth token expired or revoked'
      });
      return { status: 'failed', errorCode: 'AUTHORIZATION_INVALID' };
    }
    ```
  - Add import for `validateOAuthToken` from `lib/auth/oauth.ts`
  - _Bug_Condition: `operation = "publish" AND NOT hasValidOAuthToken(workspaceId, platform)`_
  - _Expected_Behavior: Publishing blocked when authorization invalid_
  - _Requirements: 2.3_

- [ ] 3.4 Add stuck job recovery trigger on credential update
  - **File**: `app/api/automation/status/route.ts`
  - In POST handler, when mode changes to 'autonomous':
    ```typescript
    if (mode === 'autonomous') {
      // Trigger stuck job recovery
      await triggerStuckJobRecovery(workspaceId);
      
      // Clear blocked flag if credentials now valid
      const hasCredentials = await hasUsableUserLLMCredentials(workspaceId);
      if (hasCredentials) {
        await updateAgentState(workspaceId, { aiProviderBlocked: false });
      }
    }
    ```
  - Create new function in `lib/automation/recovery.ts`:
    ```typescript
    export async function triggerStuckJobRecovery(workspaceId: string): Promise<void> {
      // Find jobs stuck in queued for > 1 hour with no processing
      const stuckJobs = await supabase
        .from('automation_jobs')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('status', 'queued')
        .lt('created_at', new Date(Date.now() - 3600000).toISOString());
      
      for (const job of stuckJobs.data || []) {
        // Reset runAt to trigger retry
        await supabase
          .from('automation_jobs')
          .update({ runAt: new Date().toISOString() })
          .eq('id', job.id);
      }
    }
    ```
  - _Bug_Condition: `hasStuckJobs(workspaceId) AND hasValidAICredentials(workspaceId)`_
  - _Expected_Behavior: Stuck jobs automatically retried when credentials added_
  - _Requirements: 2.2_

- [ ] 3.5 Verify bug condition exploration tests now pass
  - **Property 1: Expected Behavior** - Credentials Block Invalid Automation
  - Re-run tests from task 1
  - All tests should now PASS
  - _Requirements: 2.1, 2.2, 2.3, 2.14_

- [ ] 3.6 Verify preservation tests still pass
  - **Property 2: Preservation** - Valid Flows Unchanged
  - Re-run tests from task 2
  - All tests should still PASS
  - _Requirements: 3.1, 3.3_

### 4. Create database migration for consent fields

- [ ] 4.1 Create migration file for automation consent
  - **File**: `supabase/migrations/0033_automation_consent.sql`
  - **DO NOT RUN THIS MIGRATION** - create file only
  - **Manual command required**: `npx supabase migration apply`
  ```sql
  -- Add automation consent tracking to agent_state
  ALTER TABLE agent_state 
  ADD COLUMN IF NOT EXISTS automation_consent_granted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS automation_consent_version TEXT DEFAULT NULL;
  
  -- Add index for consent queries
  CREATE INDEX IF NOT EXISTS idx_agent_state_consent 
  ON agent_state(workspace_id) 
  WHERE automation_consent_granted_at IS NOT NULL;
  
  -- Add comment for documentation
  COMMENT ON COLUMN agent_state.automation_consent_granted_at IS 
  'Timestamp when user explicitly consented to autonomous publishing';
  ```
  - **Risk**: Irreversible (data migration) - requires manual execution
  - **Manual Command**: `npx supabase db push` or `npx supabase migration apply`
  - _Requirements: 2.14_

---

## Category E: Data Integrity

### 5. Write bug condition exploration tests for data integrity

- **Property 1: Bug Condition** - Cross-Workspace Data Leakage
- **CRITICAL**: These tests MUST FAIL on unfixed code

- [ ] 5.1 Write test: Cross-workspace publication access
  - Create workspace A with publications
  - Create workspace B with different owner
  - Attempt to fetch workspace A's publications from workspace B context
  - Assert: No data returned (current bug: may leak data)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `dataAccess.workspaceId != requestingWorkspaceId`_
  - _Requirements: 2.15_

- [ ] 5.2 Write test: Wrong user preferences applied
  - Create workspace A with specific writing preferences (formal tone)
  - Create workspace B with different preferences (casual tone)
  - Generate content for workspace A
  - Assert: Workspace A's preferences are used (current bug: may use wrong preferences)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `getUserPreferences(workspaceId) != actualPreferences`_
  - _Requirements: 2.13_

### 6. Write preservation tests for workspace isolation

- **Property 2: Preservation** - Same-Workspace Data Access Works
- Observe UNFIXED code behavior for same-workspace queries

- [ ] 6.1 Write test: Same-workspace data access works correctly
  - Create workspace with publications and preferences
  - Fetch data from same workspace context
  - Verify all data is accessible and correct
  - Run test on UNFIXED code - EXPECT PASS
  - _Requirements: 3.1_

### 7. Fix data integrity issues

- [ ] 7.1 Enforce workspace_id filter on all queries
  - **File**: `lib/db/supabaseBackend.ts`
  - Audit all functions for workspace_id filter usage
  - Add assertion at start of each query function:
    ```typescript
    function assertWorkspaceScope(workspaceId: string | undefined): void {
      if (!workspaceId) {
        throw new Error('workspaceId is required for all data operations');
      }
    }
    ```
  - Apply to these functions:
    - `getPublications` - ensure filter on workspace_id
    - `getAgentState` - ensure filter on workspace_id
    - `getAutomationJobs` - ensure filter on workspace_id
    - `getTopics` - ensure filter on workspace_id
    - `getUserPreferences` - ensure filter on workspace_id
  - _Bug_Condition: `dataAccess.workspaceId != requestingWorkspaceId`_
  - _Expected_Behavior: All queries scoped to workspace_
  - _Requirements: 2.15_

- [ ] 7.2 Add workspace context verification in LLM generation
  - **File**: `lib/llm/scopedGeneration.ts`
  - In `generatePost` function, add verification:
    ```typescript
    // Verify credential ownership matches workspace
    const credentials = await loadUserLLMCredentials(workspaceId);
    const workspace = await getWorkspace(workspaceId);
    
    if (credentials.userId !== workspace.owner_id) {
      console.error('Credential/workspace mismatch detected', {
        credentialUserId: credentials.userId,
        workspaceOwnerId: workspace.owner_id,
        workspaceId
      });
      throw new Error('Credential context mismatch');
    }
    ```
  - _Bug_Condition: `getUserPreferences(workspaceId) != actualPreferences`_
  - _Expected_Behavior: Only correct preferences applied_
  - _Requirements: 2.13_

- [ ] 7.3 Add RLS verification test utility
  - **File**: `lib/db/rlsVerification.ts` (NEW FILE)
  - Create test utility:
    ```typescript
    export async function verifyWorkspaceIsolation(
      workspaceId: string
    ): Promise<{ passed: boolean; violations: string[] }> {
      const violations: string[] = [];
      
      // Test each table for RLS enforcement
      const tables = ['publications', 'topics', 'automation_jobs', 'agent_state'];
      
      for (const table of tables) {
        // Attempt cross-workspace query simulation
        const { data, error } = await supabase
          .from(table)
          .select('id')
          .neq('workspace_id', workspaceId)
          .limit(1);
        
        if (data && data.length > 0) {
          violations.push(`${table}: RLS not enforced`);
        }
      }
      
      return { passed: violations.length === 0, violations };
    }
    ```
  - _Requirements: 2.15_

- [ ] 7.4 Verify bug condition exploration tests now pass
  - **Property 1: Expected Behavior** - No Cross-Workspace Leakage
  - Re-run tests from task 5
  - _Requirements: 2.13, 2.15_

- [ ] 7.5 Verify preservation tests still pass
  - **Property 2: Preservation** - Same-Workspace Access Works
  - Re-run tests from task 6
  - _Requirements: 3.1_

### 8. Create RLS audit migration

- [ ] 8.1 Create RLS enforcement migration
  - **File**: `supabase/migrations/0035_rls_audit.sql`
  - **DO NOT RUN THIS MIGRATION** - create file only
  - **Manual command required**: `npx supabase migration apply`
  ```sql
  -- Audit and enforce RLS on all workspace-scoped tables
  
  -- Ensure RLS is enabled
  ALTER TABLE publications ENABLE ROW LEVEL SECURITY;
  ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
  ALTER TABLE automation_jobs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE agent_state ENABLE ROW LEVEL SECURITY;
  
  -- Create workspace isolation policies
  CREATE OR REPLACE POLICY "Users can only access their workspace data"
  ON publications FOR ALL
  USING (workspace_id = current_setting('request.jwt.claims->workspace_id')::text)
  WITH CHECK (workspace_id = current_setting('request.jwt.claims->workspace_id')::text);
  
  CREATE OR REPLACE POLICY "Users can only access their workspace topics"
  ON topics FOR ALL
  USING (workspace_id = current_setting('request.jwt.claims->workspace_id')::text)
  WITH CHECK (workspace_id = current_setting('request.jwt.claims->workspace_id')::text);
  
  CREATE OR REPLACE POLICY "Users can only access their workspace jobs"
  ON automation_jobs FOR ALL
  USING (workspace_id = current_setting('request.jwt.claims->workspace_id')::text)
  WITH CHECK (workspace_id = current_setting('request.jwt.claims->workspace_id')::text);
  
  CREATE OR REPLACE POLICY "Users can only access their workspace agent state"
  ON agent_state FOR ALL
  USING (workspace_id = current_setting('request.jwt.claims->workspace_id')::text)
  WITH CHECK (workspace_id = current_setting('request.jwt.claims->workspace_id')::text);
  ```
  - **Risk**: Irreversible (policy changes) - requires manual execution
  - _Requirements: 2.15_

---

## Category B: Race Conditions & Concurrency

### 9. Write bug condition exploration tests for race conditions

- **Property 1: Bug Condition** - Duplicate Job Creation
- **CRITICAL**: These tests MUST FAIL on unfixed code

- [ ] 9.1 Write test: Concurrent scheduler creates duplicate jobs
  - Create workspace with scheduled publication occurrence
  - Simulate 5 concurrent scheduler invocations for same workspace/occurrence
  - Assert: Exactly ONE job created (current bug: multiple jobs)
  - Assert: All invocations return same job ID
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `countDuplicateJobs(occurrenceId) > 1`_
  - _Requirements: 2.6_

- [ ] 9.2 Write test: Duplicate topic creation race
  - Create workspace with topic discovery enabled
  - Simulate concurrent topic discovery for same fingerprint
  - Assert: Exactly ONE topic created (current bug: duplicates)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `countDuplicateEntities(fingerprint) > 1`_
  - _Requirements: 2.12_

### 10. Write preservation tests for single scheduler

- **Property 2: Preservation** - Single Scheduler Works Correctly
- Observe UNFIXED code behavior for non-concurrent scenarios

- [ ] 10.1 Write test: Single scheduler creates correct jobs
  - Create workspace with scheduled occurrence
  - Run single scheduler invocation
  - Verify exactly one job created
  - Run test on UNFIXED code - EXPECT PASS
  - _Requirements: 3.2_

### 11. Fix race condition issues

- [ ] 11.1 Strengthen publish job deduplication
  - **File**: `lib/db/supabaseBackend.ts`
  - **Function**: `createAutomationJob`
  - Modify to use upsert with conflict handling:
    ```typescript
    export async function createAutomationJob(params: {
      workspaceId: string;
      jobType: 'autonomous_cycle' | 'publish' | 'discovery';
      publicationId?: string;
      payload?: Record<string, any>;
      runAt?: Date;
    }): Promise<AutomationJob> {
      const { data, error } = await supabase
        .from('automation_jobs')
        .upsert(
          {
            workspace_id: params.workspaceId,
            job_type: params.jobType,
            publication_id: params.publicationId,
            payload: params.payload,
            run_at: params.runAt?.toISOString() || new Date().toISOString(),
            status: 'queued',
            claim_token: crypto.randomUUID()
          },
          {
            onConflict: 'workspace_id,job_type,publication_id,payload->occurrenceId',
            ignoreDuplicates: true
          }
        )
        .select()
        .single();
      
      if (error && error.code !== '23505') { // Ignore unique violation
        throw error;
      }
      
      return data;
    }
    ```
  - _Bug_Condition: `countDuplicateJobs(occurrenceId) > 1`_
  - _Expected_Behavior: Exactly one job per occurrence_
  - _Requirements: 2.6_

- [ ] 11.2 Add topic deduplication with UPSERT
  - **File**: `lib/agent/memory.ts`
  - **Function**: `saveDiscoveredTopic`
  - Modify to use fingerprint-based upsert:
    ```typescript
    export async function saveDiscoveredTopic(params: {
      workspaceId: string;
      title: string;
      source: string;
      evidence: Evidence[];
    }): Promise<Topic> {
      // Generate stable fingerprint
      const fingerprint = createStableFingerprint(params.title, params.source);
      
      const { data, error } = await supabase
        .from('topics')
        .upsert(
          {
            workspace_id: params.workspaceId,
            title: params.title,
            source: params.source,
            evidence: params.evidence,
            fingerprint,
            discovered_at: new Date().toISOString()
          },
          {
            onConflict: 'workspace_id,fingerprint',
            update: ['evidence', 'discovered_at'] // Update if exists
          }
        )
        .select()
        .single();
      
      if (error) throw error;
      return data;
    }
    
    function createStableFingerprint(title: string, source: string): string {
      // Normalize and hash for stable fingerprint
      const normalized = `${title.toLowerCase().trim()}:${source}`;
      return crypto.createHash('sha256').update(normalized).digest('hex');
    }
    ```
  - _Bug_Condition: `countDuplicateEntities(fingerprint) > 1`_
  - _Expected_Behavior: No duplicate topics_
  - _Requirements: 2.12_

- [ ] 11.3 Add scheduler advisory lock
  - **File**: `app/api/agent/run/route.ts`
  - Add distributed lock acquisition:
    ```typescript
    import { acquireSchedulerLock, releaseSchedulerLock } from '@/lib/db/advisoryLock';
    
    export async function POST(request: Request) {
      const workspaceId = await getWorkspaceId(request);
      
      // Try to acquire lock for this workspace
      const lockAcquired = await acquireSchedulerLock(workspaceId);
      if (!lockAcquired) {
        return Response.json({ 
          status: 'skipped', 
          reason: 'another_scheduler_active' 
        });
      }
      
      try {
        await executeAutonomousCycleForWorkspace(workspaceId);
        return Response.json({ status: 'success' });
      } finally {
        await releaseSchedulerLock(workspaceId);
      }
    }
    ```
  - Create new file `lib/db/advisoryLock.ts`:
    ```typescript
    import { supabase } from './supabaseClient';
    
    export async function acquireSchedulerLock(workspaceId: string): Promise<boolean> {
      const { data, error } = await supabase.rpc('acquire_scheduler_lock', {
        p_workspace_id: workspaceId
      });
      
      if (error) {
        console.error('Failed to acquire scheduler lock:', error);
        return false;
      }
      
      return data === true;
    }
    
    export async function releaseSchedulerLock(workspaceId: string): Promise<void> {
      // Lock automatically released on transaction commit
      // This is explicit for clarity
      await supabase.rpc('release_scheduler_lock', {
        p_workspace_id: workspaceId
      });
    }
    ```
  - _Bug_Condition: Concurrent scheduler executions for same workspace_
  - _Expected_Behavior: Only one scheduler processes at a time_
  - _Requirements: 2.6_

- [ ] 11.4 Verify bug condition exploration tests now pass
  - **Property 1: Expected Behavior** - No Duplicate Jobs
  - Re-run tests from task 9
  - _Requirements: 2.6, 2.12_

- [ ] 11.5 Verify preservation tests still pass
  - **Property 2: Preservation** - Single Scheduler Works
  - Re-run tests from task 10
  - _Requirements: 3.2_

### 12. Create deduplication index migration

- [ ] 12.1 Create publish job deduplication index migration
  - **File**: `supabase/migrations/0034_publish_job_dedup_idx.sql`
  - **DO NOT RUN THIS MIGRATION** - create file only
  ```sql
  -- Add unique constraint for publish job deduplication
  CREATE UNIQUE INDEX IF NOT EXISTS automation_jobs_publish_dedup_idx
  ON automation_jobs(workspace_id, job_type, publication_id, payload->>'occurrenceId')
  WHERE status IN ('queued', 'processing');
  
  -- Add fingerprint index for topics
  CREATE UNIQUE INDEX IF NOT EXISTS topics_fingerprint_idx
  ON topics(workspace_id, fingerprint);
  ```
  - **Risk**: Irreversible (index creation) - requires manual execution
  - _Requirements: 2.6, 2.12_

- [ ] 12.2 Create scheduler advisory lock migration
  - **File**: `supabase/migrations/0036_scheduler_advisory_lock.sql`
  - **DO NOT RUN THIS MIGRATION** - create file only
  ```sql
  -- Create scheduler lock functions
  CREATE OR REPLACE FUNCTION acquire_scheduler_lock(p_workspace_id TEXT)
  RETURNS BOOLEAN AS $$
  BEGIN
    -- Use pg_advisory_xact_lock for transaction-scoped lock
    -- Returns true if lock acquired, false if already locked
    PERFORM pg_advisory_xact_lock(hashtext(p_workspace_id));
    RETURN true;
  EXCEPTION WHEN OTHERS THEN
    RETURN false;
  END;
  $$ LANGUAGE plpgsql;
  
  CREATE OR REPLACE FUNCTION release_scheduler_lock(p_workspace_id TEXT)
  RETURNS VOID AS $$
  BEGIN
    -- Lock automatically released on transaction commit
    -- This function is for explicit documentation
    PERFORM pg_advisory_xact_unlock(hashtext(p_workspace_id));
  END;
  $$ LANGUAGE plpgsql;
  ```
  - **Risk**: Irreversible (function creation) - requires manual execution
  - _Requirements: 2.6_

---

## Category D: Error Handling & Recovery

### 13. Write bug condition exploration tests for error handling

- **Property 1: Bug Condition** - Missing Evidence Causes Bad Content
- **CRITICAL**: These tests MUST FAIL on unfixed code

- [ ] 13.1 Write test: Missing evidence allows generation
  - Create topic with empty or missing evidence array
  - Trigger content generation
  - Assert: Generation is blocked (current bug: proceeds with bad content)
  - Assert: Error code is `INSUFFICIENT_EVIDENCE`
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `operation = "generate" AND NOT hasValidEvidence(topicId)`_
  - _Requirements: 2.4_

- [ ] 13.2 Write test: Job retry exhaustion creates stuck state
  - Create job with attempts >= maxAttempts (5)
  - Assert: Job status is `dead_letter` (current bug: stuck in queued)
  - Assert: User notification created
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `retryState.attempts >= maxAttempts AND status != "dead_letter"`_
  - _Requirements: 2.7_

- [ ] 13.3 Write test: Provider failure without backoff
  - Mock LinkedIn API returning rate limit (429)
  - Trigger publish job
  - Assert: Backoff is applied (current bug: immediate retry)
  - Assert: Circuit breaker activated after 3 failures
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `isProviderError(error) AND NOT hasBackoff(retryState)`_
  - _Requirements: 2.8_

- [ ] 13.4 Write test: Mode switch leaves orphaned jobs
  - Create autonomous job in-flight
  - Switch mode to 'manual'
  - Assert: Job is cancelled (current bug: continues)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `modeSwitched AND hasInFlightJobs(workspaceId)`_
  - _Requirements: 2.11_

### 14. Write preservation tests for normal error handling

- **Property 2: Preservation** - Normal Retry Works Correctly
- Observe UNFIXED code behavior for transient failures

- [ ] 14.1 Write test: Transient failure retries correctly
  - Create job that fails once then succeeds
  - Verify job retries and eventually succeeds
  - Run test on UNFIXED code - EXPECT PASS
  - _Requirements: 3.7_

### 15. Fix error handling issues

- [ ] 15.1 Add evidence quality gate before generation
  - **File**: `lib/agent/pipeline.ts`
  - **Function**: `runAutonomousCycle`
  - Add evidence validation before calling `generatePost`:
    ```typescript
    // After assessTrendCandidate returns assessment
    const MIN_EVIDENCE_QUALITY = 0.5;
    const MIN_EVIDENCE_COUNT = 1;
    
    if (!assessment.evidence || 
        assessment.evidence.length < MIN_EVIDENCE_COUNT ||
        assessment.qualityScore < MIN_EVIDENCE_QUALITY) {
      console.warn('Insufficient evidence for topic', {
        topicId: topic.id,
        evidenceCount: assessment.evidence?.length || 0,
        qualityScore: assessment.qualityScore
      });
      
      await markTopicRejected(topic.id, 'INSUFFICIENT_EVIDENCE');
      continue; // Skip to next topic
    }
    
    // Proceed to generation with valid evidence
    const content = await generatePost(topic, assessment.evidence, preferences);
    ```
  - _Bug_Condition: `operation = "generate" AND NOT hasValidEvidence(topicId)`_
  - _Expected_Behavior: No generation without valid evidence_
  - _Requirements: 2.4_

- [ ] 15.2 Add dead letter handling with user notification
  - **File**: `lib/automation/dispatcher.ts`
  - **Function**: `processAutomationBatch`
  - Add dead letter transition with notification:
    ```typescript
    const MAX_ATTEMPTS = 5;
    
    if (job.attempts >= MAX_ATTEMPTS && job.status !== 'dead_letter') {
      await supabase
        .from('automation_jobs')
        .update({ 
          status: 'dead_letter',
          completed_at: new Date().toISOString()
        })
        .eq('id', job.id);
      
      // Create user notification
      await createNotification({
        workspaceId: job.workspace_id,
        type: 'job_exhausted',
        title: 'Publication job exhausted',
        message: `A publication job failed after ${MAX_ATTEMPTS} attempts`,
        metadata: {
          jobId: job.id,
          error: job.last_error
        }
      });
      
      continue;
    }
    ```
  - _Bug_Condition: `retryState.attempts >= maxAttempts AND status != "dead_letter"`_
  - _Expected_Behavior: Jobs properly dead-lettered with notification_
  - _Requirements: 2.7_

- [ ] 15.3 Implement circuit breaker for provider failures
  - **File**: `lib/automation/circuitBreaker.ts` (NEW FILE)
  ```typescript
  type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  
  interface CircuitBreakerConfig {
    failureThreshold: number;
    recoveryTimeoutMs: number;
  }
  
  const platformCircuits = new Map<string, {
    state: CircuitState;
    failures: number;
    lastFailureTime: number;
  }>();
  
  const DEFAULT_CONFIG: CircuitBreakerConfig = {
    failureThreshold: 3,
    recoveryTimeoutMs: 300000 // 5 minutes
  };
  
  export function shouldAllowRequest(platform: string): boolean {
    const circuit = platformCircuits.get(platform);
    if (!circuit) return true;
    
    if (circuit.state === 'CLOSED') return true;
    
    if (circuit.state === 'OPEN') {
      const elapsed = Date.now() - circuit.lastFailureTime;
      if (elapsed > DEFAULT_CONFIG.recoveryTimeoutMs) {
        // Transition to half-open for testing
        circuit.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    
    // HALF_OPEN - allow one request to test
    return true;
  }
  
  export function recordSuccess(platform: string): void {
    const circuit = platformCircuits.get(platform);
    if (circuit) {
      circuit.failures = 0;
      circuit.state = 'CLOSED';
    }
  }
  
  export function recordFailure(platform: string): void {
    let circuit = platformCircuits.get(platform);
    if (!circuit) {
      circuit = { state: 'CLOSED', failures: 0, lastFailureTime: 0 };
      platformCircuits.set(platform, circuit);
    }
    
    circuit.failures++;
    circuit.lastFailureTime = Date.now();
    
    if (circuit.failures >= DEFAULT_CONFIG.failureThreshold) {
      circuit.state = 'OPEN';
      console.warn(`Circuit breaker OPEN for ${platform}`, {
        failures: circuit.failures
      });
    }
  }
  ```
  - _Bug_Condition: `isProviderError(error) AND NOT hasBackoff(retryState)`_
  - _Expected_Behavior: Circuit breaker prevents cascading failures_
  - _Requirements: 2.8_

- [ ] 15.4 Add circuit breaker integration to dispatcher
  - **File**: `lib/automation/dispatcher.ts`
  - Add circuit breaker check before platform dispatch:
    ```typescript
    import { shouldAllowRequest, recordSuccess, recordFailure } from './circuitBreaker';
    
    async function processPublishJob(job: AutomationJob): Promise<void> {
      const platform = job.payload.platform;
      
      // Check circuit breaker
      if (!shouldAllowRequest(platform)) {
        // Reschedule with extended delay
        const extendedRunAt = new Date(Date.now() + 300000); // 5 minutes
        await supabase
          .from('automation_jobs')
          .update({ run_at: extendedRunAt.toISOString() })
          .eq('id', job.id);
        return;
      }
      
      try {
        const result = await publishToPlatform(job);
        recordSuccess(platform);
        await markJobComplete(job.id, result);
      } catch (error) {
        recordFailure(platform);
        await handleJobError(job.id, error);
      }
    }
    ```
  - _Requirements: 2.8_

- [ ] 15.5 Add mode transition job cleanup
  - **File**: `app/api/automation/status/route.ts`
  - Add job cleanup on mode change:
    ```typescript
    if (newMode !== previousMode) {
      if (newMode === 'manual') {
        // Cancel all queued autonomous_cycle jobs
        await supabase
          .from('automation_jobs')
          .update({ status: 'cancelled', completed_at: new Date().toISOString() })
          .eq('workspace_id', workspaceId)
          .eq('job_type', 'autonomous_cycle')
          .in('status', ['queued', 'processing']);
      }
      
      if (newMode === 'autonomous') {
        // Trigger fresh discovery cycle
        await createAutomationJob({
          workspaceId,
          jobType: 'discovery',
          runAt: new Date()
        });
      }
    }
    ```
  - _Bug_Condition: `modeSwitched AND hasInFlightJobs(workspaceId)`_
  - _Expected_Behavior: Jobs cleaned up on mode transitions_
  - _Requirements: 2.11_

- [ ] 15.6 Verify bug condition exploration tests now pass
  - **Property 1: Expected Behavior** - Proper Error Handling
  - Re-run tests from task 13
  - _Requirements: 2.4, 2.7, 2.8, 2.11_

- [ ] 15.7 Verify preservation tests still pass
  - **Property 2: Preservation** - Normal Retry Works
  - Re-run tests from task 14
  - _Requirements: 3.7_

---

## Category C: Scheduling & Timezone Issues

### 16. Write bug condition exploration tests for scheduling

- **Property 1: Bug Condition** - Timezone Miscalculation
- **CRITICAL**: These tests MUST FAIL on unfixed code

- [ ] 16.1 Write test: Timezone offset miscalculation
  - Create schedule for 09:00 PST (America/Los_Angeles)
  - Calculate expected UTC time (17:00 UTC in standard, 16:00 in DST)
  - Assert: Scheduled time matches expected UTC (current bug: wrong offset)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `scheduledTime != expectedTime AND timezone != "UTC"`_
  - _Requirements: 2.5_

- [ ] 16.2 Write test: Orphaned jobs after schedule change
  - Create schedule with slots at 09:00 and 15:00
  - Create publications for both slots
  - Remove 15:00 slot from schedule
  - Assert: 15:00 job is cancelled (current bug: orphaned)
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `hasJobsForRemovedSlot(workspaceId, schedule)`_
  - _Requirements: 2.9_

- [ ] 16.3 Write test: Missed slot during downtime
  - Create schedule with slot at 09:00
  - Simulate downtime from 08:55 to 09:05
  - Assert: Missed slot detected (current bug: silent miss)
  - Assert: User notification or catch-up triggered
  - Run test on UNFIXED code - EXPECT FAILURE
  - _Bug_Condition: `wasSlotMissed(slotTime, downtimeWindow)`_
  - _Requirements: 2.10_

### 17. Write preservation tests for correct scheduling

- **Property 2: Preservation** - UTC Schedules Work Correctly
- Observe UNFIXED code behavior for UTC and correctly handled schedules

- [ ] 17.1 Write test: UTC schedule calculates correctly
  - Create schedule with UTC timezone
  - Verify scheduled time equals input time
  - Run test on UNFIXED code - EXPECT PASS
  - _Requirements: 3.10_

### 18. Fix scheduling issues

- [ ] 18.1 Apply timezone normalization to API endpoints
  - **File**: `app/api/publications/route.ts`
  - Add timezone normalization to POST handler:
    ```typescript
    import { normalizeScheduleTime } from '@/lib/publication/timezone';
    
    export async function POST(request: Request) {
      const body = await request.json();
      
      // Require timezone if no explicit offset
      if (!body.timezone && !body.scheduledAt.includes('T')) {
        return Response.json(
          { error: 'Timezone required for schedule times without offset' },
          { status: 400 }
        );
      }
      
      // Normalize to UTC
      const normalizedTime = normalizeScheduleTime(
        body.scheduledAt,
        body.timezone || 'UTC'
      );
      
      const publication = await createPublication({
        ...body,
        scheduledAt: normalizedTime,
        metadata: {
          ...body.metadata,
          userTimezone: body.timezone
        }
      });
      
      return Response.json(publication);
    }
    ```
  - _Bug_Condition: `scheduledTime != expectedTime AND timezone != "UTC"`_
  - _Expected_Behavior: Correct UTC calculation from any timezone_
  - _Requirements: 2.5_

- [ ] 18.2 Create schedule reconciliation service
  - **File**: `lib/automation/scheduleReconciliation.ts` (NEW FILE)
  ```typescript
  import { supabase } from '@/lib/db/supabaseClient';
  import { getAgentState } from '@/lib/db/supabaseBackend';
  
  export async function reconcileJobsWithSchedule(workspaceId: string): Promise<{
    cancelled: number;
    updated: number;
  }> {
    const agentState = await getAgentState(workspaceId);
    const schedule = agentState.postingSchedule || [];
    
    // Get scheduled times in minutes from midnight for comparison
    const validSlots = new Set(
      schedule.map(slot => slot.time) // e.g., "09:00", "15:00"
    );
    
    // Find queued jobs
    const { data: queuedJobs } = await supabase
      .from('automation_jobs')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('job_type', 'publish')
      .in('status', ['queued', 'processing']);
    
    let cancelled = 0;
    let updated = 0;
    
    for (const job of queuedJobs || []) {
      const jobSlot = job.payload?.scheduledSlot;
      
      if (!validSlots.has(jobSlot)) {
        // Cancel job for removed slot
        await supabase
          .from('automation_jobs')
          .update({ 
            status: 'cancelled', 
            completed_at: new Date().toISOString(),
            metadata: { cancellation_reason: 'slot_removed' }
          })
          .eq('id', job.id);
        cancelled++;
      }
    }
    
    return { cancelled, updated };
  }
  ```
  - _Bug_Condition: `hasJobsForRemovedSlot(workspaceId, schedule)`_
  - _Expected_Behavior: Orphaned jobs cancelled on schedule change_
  - _Requirements: 2.9_

- [ ] 18.3 Create startup recovery for missed slots
  - **File**: `lib/automation/startupRecovery.ts` (NEW FILE)
  ```typescript
  import { supabase } from '@/lib/db/supabaseClient';
  
  const CATCHUP_WINDOW_MINUTES = 30;
  
  export async function detectMissedSlots(workspaceId: string): Promise<{
    recovered: number;
    missed: number;
  }> {
    const now = new Date();
    const windowStart = new Date(now.getTime() - CATCHUP_WINDOW_MINUTES * 60000);
    
    // Find publications that should have been published during downtime
    const { data: missedPubs } = await supabase
      .from('publications')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'scheduled')
      .lt('scheduled_at', now.toISOString())
      .gte('scheduled_at', windowStart.toISOString());
    
    let recovered = 0;
    let missed = 0;
    
    for (const pub of missedPubs || []) {
      // Check if still in schedule
      const agentState = await getAgentState(workspaceId);
      const schedule = agentState.postingSchedule || [];
      const pubTime = new Date(pub.scheduled_at);
      const slotTime = `${pubTime.getUTCHours().toString().padStart(2, '0')}:${pubTime.getUTCMinutes().toString().padStart(2, '0')}`;
      
      if (schedule.some(s => s.time === slotTime)) {
        // Trigger immediate publication
        await createAutomationJob({
          workspaceId,
          jobType: 'publish',
          publicationId: pub.id,
          runAt: new Date()
        });
        recovered++;
      } else {
        // Mark as missed and notify
        await supabase
          .from('publications')
          .update({ 
            status: 'missed',
            metadata: { miss_reason: 'downtime' }
          })
          .eq('id', pub.id);
        
        await createNotification({
          workspaceId,
          type: 'missed_publication',
          title: 'Missed publication',
          message: `A scheduled publication for ${slotTime} was missed during system downtime`
        });
        missed++;
      }
    }
    
    return { recovered, missed };
  }
  ```
  - _Bug_Condition: `wasSlotMissed(slotTime, downtimeWindow)`_
  - _Expected_Behavior: Missed slots detected and handled_
  - _Requirements: 2.10_

- [ ] 18.4 Integrate schedule reconciliation with mode transitions
  - **File**: `app/api/automation/status/route.ts`
  - Add reconciliation call after schedule update:
    ```typescript
    import { reconcileJobsWithSchedule } from '@/lib/automation/scheduleReconciliation';
    
    // After updating schedule
    if (scheduleUpdated) {
      const result = await reconcileJobsWithSchedule(workspaceId);
      console.log('Schedule reconciliation:', result);
    }
    ```
  - _Requirements: 2.9_

- [ ] 18.5 Verify bug condition exploration tests now pass
  - **Property 1: Expected Behavior** - Correct Scheduling
  - Re-run tests from task 16
  - _Requirements: 2.5, 2.9, 2.10_

- [ ] 18.6 Verify preservation tests still pass
  - **Property 2: Preservation** - UTC Schedules Work
  - Re-run tests from task 17
  - _Requirements: 3.10_

---

## Integration Tests

### 19. Complete autonomous pipeline lifecycle integration test

- [ ] 19.1 Create integration test script
  - **File**: `scripts/test-autonomous-pipeline-reliability.ts`
  - **This test validates all 15 bugfix scenarios in a single comprehensive test**
  - **Test covers**: Multiple workspaces, multi-day simulation, all defect categories
  
  ```typescript
  /**
   * Integration Test: Autonomous Pipeline Reliability
   * 
   * Tests all 15 defect scenarios across the complete lifecycle:
   * 1. Credential setup flow
   * 2. Concurrent scheduler simulation
   * 3. Multi-timezone scheduling
   * 4. Provider failure recovery
   * 5. Mode transition safety
   * 6. Workspace isolation audit
   * 
   * Safety: Creates test data, does NOT modify production
   */
  
  import { createClient } from '@supabase/supabase-js';
  
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  
  interface TestResult {
    scenario: string;
    passed: boolean;
    error?: string;
  }
  
  const results: TestResult[] = [];
  
  // ===== TEST UTILITIES =====
  
  async function createTestWorkspace(suffix: string): Promise<string> {
    const { data, error } = await supabase
      .from('workspaces')
      .insert({ name: `test-workspace-${suffix}-${Date.now()}` })
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  }
  
  async function cleanupTestWorkspace(workspaceId: string): Promise<void> {
    await supabase.from('workspaces').delete().eq('id', workspaceId);
  }
  
  async function advanceTime(days: number): Promise<void> {
    // For testing time-dependent scenarios
    // In real tests, use time-mocking library
    console.log(`[TIME] Advanced ${days} days`);
  }
  
  // ===== SCENARIO 1: CREDENTIAL SETUP FLOW =====
  // Tests bugs 1.1, 1.2, 1.14
  
  async function testCredentialSetupFlow(): Promise<TestResult> {
    console.log('\\n=== Testing Credential Setup Flow ===');
    
    const workspaceId = await createTestWorkspace('cred');
    
    try {
      // 1.1: Missing credentials blocks automation
      console.log('[1.1] Testing missing credentials blocks automation...');
      await supabase
        .from('agent_state')
        .update({ automation_mode: 'autonomous' })
        .eq('workspace_id', workspaceId);
      
      const cycleResult = await executeAutonomousCycle(workspaceId);
      
      if (cycleResult.status !== 'skipped' || 
          cycleResult.errorCode !== 'AI_PROVIDER_REQUIRED') {
        throw new Error('Automation should be blocked without credentials');
      }
      console.log('[1.1] ✓ PASS: Automation blocked without credentials');
      
      // 1.14: Missing consent blocks automation
      console.log('[1.14] Testing missing consent blocks automation...');
      await setMockCredentials(workspaceId, 'groq', 'test-key');
      
      const consentResult = await executeAutonomousCycle(workspaceId);
      
      if (consentResult.status !== 'skipped' ||
          consentResult.errorCode !== 'AUTOMATION_CONSENT_REQUIRED') {
        throw new Error('Automation should be blocked without consent');
      }
      console.log('[1.14] ✓ PASS: Automation blocked without consent');
      
      // Grant consent
      await grantAutomationConsent(workspaceId, '2025-01-15');
      
      // 1.2: Stuck job recovery after credentials added
      console.log('[1.2] Testing stuck job recovery...');
      const jobsBefore = await getQueuedJobs(workspaceId);
      
      // Simulate adding valid credentials after failure
      await updateAgentState(workspaceId, { aiProviderBlocked: false });
      await triggerStuckJobRecovery(workspaceId);
      
      const jobsAfter = await getQueuedJobs(workspaceId);
      
      if (jobsAfter.length < jobsBefore.length) {
        console.log('[1.2] ✓ PASS: Stuck jobs recovered');
      }
      
      return { scenario: 'Credential Setup Flow', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Credential Setup Flow', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceId);
    }
  }
  
  // ===== SCENARIO 2: CONCURRENT SCHEDULER SIMULATION =====
  // Tests bugs 1.6, 1.12
  
  async function testConcurrentScheduler(): Promise<TestResult> {
    console.log('\\n=== Testing Concurrent Scheduler ===');
    
    const workspaceId = await createTestWorkspace('concurrent');
    
    try {
      await setupValidWorkspace(workspaceId);
      
      // 1.6: Exactly-one job creation
      console.log('[1.6] Testing exactly-one job creation...');
      const occurrenceId = crypto.randomUUID();
      
      // Simulate 5 concurrent scheduler invocations
      const schedulerPromises = Array(5).fill(0).map(() =>
        createAutomationJob({
          workspaceId,
          jobType: 'publish',
          payload: { occurrenceId }
        })
      );
      
      const results = await Promise.allSettled(schedulerPromises);
      const successfulJobs = results
        .filter(r => r.status === 'fulfilled')
        .map(r => (r as PromiseFulfilledResult<any>).value.id);
      
      const uniqueJobIds = new Set(successfulJobs);
      
      if (uniqueJobIds.size !== 1) {
        throw new Error(`Expected 1 unique job, got ${uniqueJobIds.size}`);
      }
      console.log('[1.6] ✓ PASS: Exactly one job created from concurrent schedulers');
      
      // 1.12: No duplicate topics
      console.log('[1.12] Testing no duplicate topics...');
      const topicPromises = Array(3).fill(0).map(() =>
        saveDiscoveredTopic({
          workspaceId,
          title: 'AI Trends 2025',
          source: 'reddit',
          evidence: []
        })
      );
      
      const topicResults = await Promise.allSettled(topicPromises);
      const topicIds = topicResults
        .filter(r => r.status === 'fulfilled')
        .map(r => (r as PromiseFulfilledResult<any>).value.id);
      
      const uniqueTopicIds = new Set(topicIds);
      
      if (uniqueTopicIds.size !== 1) {
        throw new Error(`Expected 1 unique topic, got ${uniqueTopicIds.size}`);
      }
      console.log('[1.12] ✓ PASS: No duplicate topics created');
      
      return { scenario: 'Concurrent Scheduler', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Concurrent Scheduler', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceId);
    }
  }
  
  // ===== SCENARIO 3: MULTI-TIMEZONE SCHEDULING =====
  // Tests bugs 1.5, 1.9, 1.10
  
  async function testMultiTimezoneScheduling(): Promise<TestResult> {
    console.log('\\n=== Testing Multi-Timezone Scheduling ===');
    
    const workspaceId = await createTestWorkspace('timezone');
    
    try {
      await setupValidWorkspace(workspaceId);
      
      // 1.5: Timezone offset calculation
      console.log('[1.5] Testing timezone offset calculation...');
      
      const timezones = [
        { tz: 'America/Los_Angeles', local: '09:00', expectedUTC: '17:00' },
        { tz: 'America/New_York', local: '09:00', expectedUTC: '14:00' },
        { tz: 'Asia/Kolkata', local: '09:00', expectedUTC: '03:30' },
        { tz: 'UTC', local: '09:00', expectedUTC: '09:00' }
      ];
      
      for (const { tz, local, expectedUTC } of timezones) {
        const pub = await createPublication({
          workspaceId,
          scheduledAt: `2025-01-15T${local}:00`,
          timezone: tz
        });
        
        const actualUTC = new Date(pub.scheduled_at)
          .toISOString()
          .split('T')[1]
          .substring(0, 5);
        
        if (actualUTC !== expectedUTC) {
          throw new Error(`Timezone ${tz}: expected ${expectedUTC} UTC, got ${actualUTC}`);
        }
        console.log(`[1.5] ✓ ${tz}: ${local} → ${actualUTC} UTC`);
      }
      console.log('[1.5] ✓ PASS: All timezone offsets calculated correctly');
      
      // 1.9: Schedule change reconciliation
      console.log('[1.9] Testing schedule change reconciliation...');
      await setSchedule(workspaceId, ['09:00', '15:00']);
      
      const job1 = await createAutomationJob({
        workspaceId,
        jobType: 'publish',
        payload: { scheduledSlot: '09:00' }
      });
      const job2 = await createAutomationJob({
        workspaceId,
        jobType: 'publish',
        payload: { scheduledSlot: '15:00' }
      });
      
      // Remove 15:00 slot
      await setSchedule(workspaceId, ['09:00']);
      await reconcileJobsWithSchedule(workspaceId);
      
      const job1Status = await getJobStatus(job1.id);
      const job2Status = await getJobStatus(job2.id);
      
      if (job1Status !== 'queued' || job2Status !== 'cancelled') {
        throw new Error('Schedule reconciliation failed');
      }
      console.log('[1.9] ✓ PASS: Orphaned job cancelled on schedule change');
      
      // 1.10: Missed slot detection
      console.log('[1.10] Testing missed slot detection...');
      // Simulate missed slot by creating past publication
      const pastPub = await createPublication({
        workspaceId,
        scheduledAt: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
        status: 'scheduled'
      });
      
      const { recovered, missed } = await detectMissedSlots(workspaceId);
      
      if (missed < 1) {
        throw new Error('Missed slot not detected');
      }
      console.log('[1.10] ✓ PASS: Missed slot detected and handled');
      
      return { scenario: 'Multi-Timezone Scheduling', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Multi-Timezone Scheduling', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceId);
    }
  }
  
  // ===== SCENARIO 4: PROVIDER FAILURE RECOVERY =====
  // Tests bugs 1.4, 1.7, 1.8
  
  async function testProviderFailureRecovery(): Promise<TestResult> {
    console.log('\\n=== Testing Provider Failure Recovery ===');
    
    const workspaceId = await createTestWorkspace('provider');
    
    try {
      await setupValidWorkspace(workspaceId);
      
      // 1.4: Evidence quality gate
      console.log('[1.4] Testing evidence quality gate...');
      const topicWithNoEvidence = await saveDiscoveredTopic({
        workspaceId,
        title: 'Test Topic',
        source: 'test',
        evidence: [] // Empty evidence
      });
      
      const genResult = await generateContentForTopic(topicWithNoEvidence.id);
      
      if (genResult.status !== 'failed' || 
          genResult.errorCode !== 'INSUFFICIENT_EVIDENCE') {
        throw new Error('Generation should fail without evidence');
      }
      console.log('[1.4] ✓ PASS: Evidence quality gate enforced');
      
      // 1.7: Dead letter handling
      console.log('[1.7] Testing dead letter handling...');
      const job = await createAutomationJob({
        workspaceId,
        jobType: 'publish',
        attempts: 5
      });
      
      await processAutomationBatch();
      
      const jobStatus = await getJobStatus(job.id);
      if (jobStatus !== 'dead_letter') {
        throw new Error('Job should be dead-lettered after max attempts');
      }
      
      const notifications = await getNotifications(workspaceId);
      if (!notifications.some(n => n.type === 'job_exhausted')) {
        throw new Error('No notification for exhausted job');
      }
      console.log('[1.7] ✓ PASS: Dead letter handling with notification');
      
      // 1.8: Circuit breaker
      console.log('[1.8] Testing circuit breaker...');
      
      // Simulate 3 consecutive failures
      for (let i = 0; i < 3; i++) {
        recordFailure('linkedin');
      }
      
      if (shouldAllowRequest('linkedin')) {
        throw new Error('Circuit breaker should be open after 3 failures');
      }
      console.log('[1.8] ✓ PASS: Circuit breaker prevents cascading failures');
      
      return { scenario: 'Provider Failure Recovery', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Provider Failure Recovery', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceId);
    }
  }
  
  // ===== SCENARIO 5: MODE TRANSITION SAFETY =====
  // Tests bug 1.11
  
  async function testModeTransitionSafety(): Promise<TestResult> {
    console.log('\\n=== Testing Mode Transition Safety ===');
    
    const workspaceId = await createTestWorkspace('mode');
    
    try {
      await setupValidWorkspace(workspaceId);
      await setAutomationMode(workspaceId, 'autonomous');
      
      // Create in-flight job
      const job = await createAutomationJob({
        workspaceId,
        jobType: 'autonomous_cycle',
        status: 'processing'
      });
      
      // Switch to manual
      await setAutomationMode(workspaceId, 'manual');
      
      const jobStatus = await getJobStatus(job.id);
      
      if (jobStatus !== 'cancelled') {
        throw new Error('Autonomous job should be cancelled on mode switch');
      }
      console.log('[1.11] ✓ PASS: Autonomous jobs cancelled on manual switch');
      
      // Verify manual mode requires approval
      const manualJob = await createPublication({
        workspaceId,
        status: 'draft'
      });
      
      const canAutoPublish = await canPublishAutomatically(manualJob.id);
      
      if (canAutoPublish) {
        throw new Error('Manual mode should require approval');
      }
      console.log('[1.11] ✓ PASS: Manual mode requires explicit approval');
      
      return { scenario: 'Mode Transition Safety', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Mode Transition Safety', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceId);
    }
  }
  
  // ===== SCENARIO 6: WORKSPACE ISOLATION AUDIT =====
  // Tests bugs 1.13, 1.15
  
  async function testWorkspaceIsolation(): Promise<TestResult> {
    console.log('\\n=== Testing Workspace Isolation ===');
    
    const workspaceA = await createTestWorkspace('iso-a');
    const workspaceB = await createTestWorkspace('iso-b');
    
    try {
      await setupValidWorkspace(workspaceA);
      await setupValidWorkspace(workspaceB);
      
      // Create data in workspace A
      const pubA = await createPublication({
        workspaceId: workspaceA,
        content: 'Workspace A content'
      });
      
      // 1.15: Cross-workspace data isolation
      console.log('[1.15] Testing cross-workspace data isolation...');
      
      // Attempt to fetch A's data from B's context
      const pubsFromB = await getPublications(workspaceB);
      
      if (pubsFromB.some(p => p.id === pubA.id)) {
        throw new Error('Cross-workspace data leakage detected');
      }
      console.log('[1.15] ✓ PASS: No cross-workspace data leakage');
      
      // 1.13: User preferences isolation
      console.log('[1.13] Testing user preferences isolation...');
      
      await setPreferences(workspaceA, { tone: 'formal' });
      await setPreferences(workspaceB, { tone: 'casual' });
      
      const contentA = await generateContent(workspaceA);
      const contentB = await generateContent(workspaceB);
      
      // Verify each workspace uses its own preferences
      if (!contentA.includes('formal') || !contentB.includes('casual')) {
        throw new Error('Wrong preferences applied');
      }
      console.log('[1.13] ✓ PASS: User preferences correctly isolated');
      
      return { scenario: 'Workspace Isolation', passed: true };
      
    } catch (error) {
      return { 
        scenario: 'Workspace Isolation', 
        passed: false, 
        error: error instanceof Error ? error.message : String(error)
      };
    } finally {
      await cleanupTestWorkspace(workspaceA);
      await cleanupTestWorkspace(workspaceB);
    }
  }
  
  // ===== MAIN TEST RUNNER =====
  
  async function runAllTests(): Promise<void> {
    console.log('\\n' + '='.repeat(60));
    console.log('AUTONOMOUS PIPELINE RELIABILITY INTEGRATION TEST');
    console.log('Testing all 15 defect scenarios');
    console.log('='.repeat(60));
    
    // Run all scenarios
    results.push(await testCredentialSetupFlow());
    results.push(await testConcurrentScheduler());
    results.push(await testMultiTimezoneScheduling());
    results.push(await testProviderFailureRecovery());
    results.push(await testModeTransitionSafety());
    results.push(await testWorkspaceIsolation());
    
    // Summary
    console.log('\\n' + '='.repeat(60));
    console.log('TEST SUMMARY');
    console.log('='.repeat(60));
    
    const passed = results.filter(r => r.passed).length;
    const failed = results.filter(r => !r.passed).length;
    
    for (const result of results) {
      const status = result.passed ? '✓ PASS' : '✗ FAIL';
      console.log(`${status}: ${result.scenario}`);
      if (result.error) {
        console.log(`  Error: ${result.error}`);
      }
    }
    
    console.log('\\n' + '-'.repeat(60));
    console.log(`Total: ${passed} passed, ${failed} failed`);
    console.log('='.repeat(60));
    
    if (failed > 0) {
      process.exit(1);
    }
  }
  
  // Execute tests
  runAllTests();
  ```
  - _Requirements: All 15 bug scenarios_

- [ ] 19.2 Add assertions for exactly-once publishing
  - In test scenario 2, verify:
    ```typescript
    // After concurrent scheduler simulation
    const publications = await getPublications(workspaceId);
    const uniquePublicationIds = new Set(publications.map(p => p.id));
    
    // Assert exactly one publication per occurrence
    assert(uniquePublicationIds.size === 1, 'Exactly one publication per occurrence');
    ```
  - _Requirements: 2.6_

- [ ] 19.3 Add assertions for no unauthorized publishing
  - In test scenario 1, verify:
    ```typescript
    // After attempting automation without consent/credentials
    const publications = await getPublications(workspaceId);
    assert(publications.length === 0, 'No publications without authorization');
    
    // Verify no jobs queued
    const jobs = await getAutomationJobs(workspaceId);
    const queuedJobs = jobs.filter(j => j.status === 'queued');
    assert(queuedJobs.length === 0, 'No jobs queued without authorization');
    ```
  - _Requirements: 2.1, 2.3, 2.14_

- [ ] 19.4 Add assertions for no cross-workspace leakage
  - In test scenario 6, verify:
    ```typescript
    // Create data in all tables for workspace A
    await createPublication({ workspaceId: workspaceA });
    await createTopic({ workspaceId: workspaceA });
    await createJob({ workspaceId: workspaceA });
    
    // Verify none accessible from workspace B
    const pubsB = await getPublications(workspaceB);
    const topicsB = await getTopics(workspaceB);
    const jobsB = await getAutomationJobs(workspaceB);
    
    assert(pubsB.length === 0, 'No publications leaked');
    assert(topicsB.length === 0, 'No topics leaked');
    assert(jobsB.length === 0, 'No jobs leaked');
    ```
  - _Requirements: 2.15_

- [ ] 19.5 Add assertions for no stuck states
  - In test scenario 4, verify:
    ```typescript
    // After retry exhaustion
    const stuckJobs = await supabase
      .from('automation_jobs')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'queued')
      .gte('attempts', 5);
    
    assert(stuckJobs.data?.length === 0, 'No jobs stuck in queued after max attempts');
    
    // Verify dead-lettered
    const deadJobs = await supabase
      .from('automation_jobs')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'dead_letter');
    
    assert(deadJobs.data?.length > 0, 'Jobs properly dead-lettered');
    ```
  - _Requirements: 2.7_

- [ ] 19.6 Add assertions for calendar consistency
  - In test scenario 3, verify:
    ```typescript
    // After scheduling publications
    const calendar = await getCalendar(workspaceId);
    const dbPubs = await getPublications(workspaceId, { status: 'scheduled' });
    
    // Every calendar entry matches a database publication
    for (const calEntry of calendar) {
      const match = dbPubs.find(p => p.id === calEntry.publicationId);
      assert(match, 'Calendar entry matches database publication');
    }
    
    // Every scheduled publication appears in calendar
    for (const pub of dbPubs) {
      const match = calendar.find(c => c.publicationId === pub.id);
      assert(match, 'Database publication appears in calendar');
    }
    ```
  - _Requirements: 3.6_

---

## Verification & Build

### 20. Final verification

- [ ] 20.1 Run TypeScript type check
  ```bash
  npx tsc --noEmit
  ```
  - Assert: 0 errors
  - _Risk: Reversible (no code changes)_

- [ ] 20.2 Run unit tests
  ```bash
  npm test -- --run __tests__/lib/automation
  npm test -- --run __tests__/lib/db
  npm test -- --run __tests__/lib/publication
  ```
  - Assert: All tests pass
  - _Risk: Reversible (no code changes)_

- [ ] 20.3 Run property-based tests
  ```bash
  npm test -- --run __tests__/properties/autonomous-pipeline.pbt.ts
  ```
  - Assert: All properties hold
  - _Risk: Reversible (no code changes)_

- [ ] 20.4 Run integration test
  ```bash
  npx tsx scripts/test-autonomous-pipeline-reliability.ts
  ```
  - Assert: All 6 scenarios pass
  - _Risk: Reversible (test creates and cleans up data)_

- [ ] 20.5 Run production build
  ```bash
  npm run build
  ```
  - Assert: Build succeeds with no errors
  - _Risk: Reversible (no deployment)_

- [ ] 20.6 Run linting
  ```bash
  npm run lint
  ```
  - Assert: No blocking errors
  - _Risk: Reversible (no code changes)_

---

## Manual Steps Required

The following migrations must be applied manually by the user:

```bash
# Apply all new migrations (AFTER reviewing each file)
npx supabase db push

# OR apply individually
npx supabase migration apply --file 0033_automation_consent.sql
npx supabase migration apply --file 0034_publish_job_dedup_idx.sql
npx supabase migration apply --file 0035_rls_audit.sql
npx supabase migration apply --file 0036_scheduler_advisory_lock.sql
```

**IMPORTANT**: Do NOT run these commands autonomously. Review migration files and execute manually after verifying the changes are correct for your environment.

---

## Task Summary

| Category | Tasks | Risk Level |
|----------|-------|------------|
| A: Credential & Authorization | 1-4 | Medium (auth changes) |
| E: Data Integrity | 5-8 | High (RLS policies) |
| B: Race Conditions | 9-12 | Medium (concurrency) |
| D: Error Handling | 13-15 | Low (additive) |
| C: Scheduling | 16-18 | Medium (time logic) |
| Integration Tests | 19 | Low (test only) |
| Verification | 20 | Low (read-only) |

**Total Tasks**: 20
**Migration Files**: 4 (all require manual execution)
**Estimated Implementation Time**: 2-3 days

---

## Notes

### Migration Application Order

Apply migrations in this order after verifying code changes work in development:

1. `0033_automation_consent.sql` - Required for consent gate feature
2. `0034_publish_job_dedup_idx.sql` - Required for race condition fixes
3. `0035_rls_audit.sql` - Required for workspace isolation
4. `0036_scheduler_advisory_lock.sql` - Required for distributed locking

### Testing Strategy

Follow the bug condition methodology:
1. Run exploration tests on unfixed code to confirm bugs exist
2. Run preservation tests to capture baseline behavior
3. Implement fixes
4. Verify exploration tests now pass (bugs fixed)
5. Verify preservation tests still pass (no regressions)

### Property-Based Test Execution

The property-based tests use `fast-check`. Run with:

```bash
npm test -- --run __tests__/properties/autonomous-pipeline.pbt.ts
```

Each property tests a universal guarantee:
- Property 1: Exactly-once publishing
- Property 2: No unauthorized publishing
- Property 3: No cross-workspace leakage
- Property 4: No stuck states
- Property 5: Calendar consistency

### Rollback Plan

If issues arise in production:

1. **Credential checks**: Remove pre-check code, revert to on-demand validation
2. **Circuit breaker**: Disable by setting `failureThreshold: Infinity`
3. **Deduplication**: Drop the unique index (migration down script)
4. **RLS policies**: Use `DROP POLICY` to temporarily disable

### Monitoring

After deployment, monitor these metrics:

- `automation_jobs.status=dead_letter` count (should increase initially)
- `automation_jobs` with `attempts >= 5` but `status=queued` (should be 0)
- Publications without matching `automation_consent_granted_at` (should be 0)
- Cross-workspace query attempts blocked by RLS (audit logs)
- Circuit breaker state changes (should correlate with provider issues)
