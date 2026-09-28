import { sql } from 'drizzle-orm'
import type {
  BudgetBaselineRepository,
  StoredBudgetBaseline,
} from '@/application/platform/ports/budget-baselines'
import type { PlatformDatabase } from './platform-database'

interface BaselineRow {
  id: string
  organization_id: string
  project_id: string
  scenario_id: string
  revision_id: string
  run_id: string
  status: StoredBudgetBaseline['status']
  snapshot: StoredBudgetBaseline['snapshot']
  previous_baseline_id: string | null
  approved_by: string
  approved_at: string | Date
  approval_reason: string
  superseded_by: string | null
  superseded_at: string | Date | null
  withdrawn_by: string | null
  withdrawn_at: string | Date | null
  withdrawal_reason: string | null
  request_id: string
}
function baselineOf(row: BaselineRow): StoredBudgetBaseline {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    scenarioId: row.scenario_id,
    revisionId: row.revision_id,
    runId: row.run_id,
    status: row.status,
    snapshot: row.snapshot,
    previousBaselineId: row.previous_baseline_id,
    approvedBy: row.approved_by,
    approvedAt: new Date(row.approved_at),
    approvalReason: row.approval_reason,
    supersededBy: row.superseded_by,
    supersededAt: row.superseded_at === null ? null : new Date(row.superseded_at),
    withdrawnBy: row.withdrawn_by,
    withdrawnAt: row.withdrawn_at === null ? null : new Date(row.withdrawn_at),
    withdrawalReason: row.withdrawal_reason,
    requestId: row.request_id,
  }
}
export class DrizzleBudgetBaselineRepository implements BudgetBaselineRepository {
  constructor(private readonly database: PlatformDatabase) {}
  async insert(b: StoredBudgetBaseline): Promise<void> {
    await this.database.execute(sql`insert into budget_baselines
      (id,organization_id,project_id,scenario_id,revision_id,run_id,status,snapshot,previous_baseline_id,
       approved_by,approved_at,approval_reason,superseded_by,superseded_at,withdrawn_by,withdrawn_at,withdrawal_reason,request_id)
      values (${b.id},${b.organizationId},${b.projectId},${b.scenarioId},${b.revisionId},${b.runId},${b.status},
        ${JSON.stringify(b.snapshot)}::jsonb,${b.previousBaselineId},${b.approvedBy},${b.approvedAt},${b.approvalReason},
        ${b.supersededBy},${b.supersededAt},${b.withdrawnBy},${b.withdrawnAt},${b.withdrawalReason},${b.requestId})`)
  }
  async updateTransition(b: StoredBudgetBaseline): Promise<boolean> {
    const result = await this.database.execute(sql`update budget_baselines set status=${b.status},
      superseded_by=${b.supersededBy}, superseded_at=${b.supersededAt}, withdrawn_by=${b.withdrawnBy},
      withdrawn_at=${b.withdrawnAt}, withdrawal_reason=${b.withdrawalReason}
      where id=${b.id} and organization_id=${b.organizationId} and status='approved' returning id`)
    return result.rows.length === 1
  }
  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredBudgetBaseline | null> {
    if (!organizationIds.length) return null
    const result = await this.database.execute(sql`select * from budget_baselines where id=${id}
      and organization_id in (${sql.join(
        organizationIds.map((value) => sql`${value}`),
        sql`, `,
      )})`)
    const row = result.rows[0] as BaselineRow | undefined
    return row ? baselineOf(row) : null
  }
  async findCurrent(
    organizationId: string,
    projectId: string,
  ): Promise<StoredBudgetBaseline | null> {
    const result = await this.database.execute(sql`select * from budget_baselines
      where organization_id=${organizationId} and project_id=${projectId} and status='approved'`)
    const row = result.rows[0] as BaselineRow | undefined
    return row ? baselineOf(row) : null
  }
  async listByProject(
    organizationId: string,
    projectId: string,
    limit = 200,
  ): Promise<readonly StoredBudgetBaseline[]> {
    const result = await this.database
      .execute(sql`select * from budget_baselines where organization_id=${organizationId}
      and project_id=${projectId} order by approved_at desc, id desc limit ${Math.min(200, limit)}`)
    return (result.rows as unknown as BaselineRow[]).map(baselineOf)
  }
}
