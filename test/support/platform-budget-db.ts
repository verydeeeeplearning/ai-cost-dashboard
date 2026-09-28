import type { StoredBudgetBaseline } from '@/application/platform/ports/budget-baselines'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { budgetBaseline, snapshotInput } from './budget-domain'
import type { TestDatabase } from './db'
import {
  ORG_ID,
  PROJECT_ID,
  SCENARIO_ID,
  REVISION_ID,
  RUN_ID,
  USER_ID,
  seedProjectFoundation,
  insertRevision,
  insertRun,
} from './platform-project-db'

export const BASELINE_ID = '00000000-0000-4000-8000-000000000801'
export const NEXT_BASELINE_ID = '00000000-0000-4000-8000-000000000802'
export function storedBaseline(
  overrides: Partial<StoredBudgetBaseline> = {},
): StoredBudgetBaseline {
  return {
    ...budgetBaseline(createBaselineSnapshot(snapshotInput)),
    id: BASELINE_ID,
    organizationId: ORG_ID,
    projectId: PROJECT_ID,
    scenarioId: SCENARIO_ID,
    revisionId: REVISION_ID,
    runId: RUN_ID,
    approvedBy: USER_ID,
    requestId: 'request-budget',
    ...overrides,
  }
}
export async function seedBudgetFoundation(database: TestDatabase): Promise<void> {
  await seedProjectFoundation(database)
  await insertRevision(database)
  await insertRun(database, RUN_ID, 'completed')
}
export async function insertBaseline(
  database: TestDatabase,
  overrides: Partial<StoredBudgetBaseline> = {},
): Promise<void> {
  const b = storedBaseline(overrides)
  await database.client.query(
    `insert into budget_baselines
    (id, organization_id, project_id, scenario_id, revision_id, run_id, status, snapshot,
     previous_baseline_id, approved_by, approved_at, approval_reason, superseded_by, superseded_at,
     withdrawn_by, withdrawn_at, withdrawal_reason, request_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [
      b.id,
      b.organizationId,
      b.projectId,
      b.scenarioId,
      b.revisionId,
      b.runId,
      b.status,
      JSON.stringify(b.snapshot),
      b.previousBaselineId,
      b.approvedBy,
      b.approvedAt.toISOString(),
      b.approvalReason,
      b.supersededBy,
      b.supersededAt?.toISOString() ?? null,
      b.withdrawnBy,
      b.withdrawnAt?.toISOString() ?? null,
      b.withdrawalReason,
      b.requestId,
    ],
  )
}
