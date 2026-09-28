import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { BaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { users } from './identity'
import { projects, scenarios, scenarioRevisions, calculationRuns } from './projects'

/** 대체 참조의 지연 외래키와 불변 상태 전이 트리거는 0005 SQL에서 선언한다. */
export const budgetBaselines = pgTable(
  'budget_baselines',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    runId: uuid('run_id').notNull(),
    status: text('status').notNull().default('approved'),
    snapshot: jsonb('snapshot').$type<BaselineSnapshot>().notNull(),
    previousBaselineId: uuid('previous_baseline_id'),
    approvedBy: uuid('approved_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull(),
    approvalReason: text('approval_reason').notNull(),
    supersededBy: uuid('superseded_by'),
    supersededAt: timestamp('superseded_at', { withTimezone: true }),
    withdrawnBy: uuid('withdrawn_by').references(() => users.id, { onDelete: 'restrict' }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    withdrawalReason: text('withdrawal_reason'),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    uniqueIndex('ux_budget_baselines_project_id').on(table.projectId, table.id),
    uniqueIndex('ux_budget_baselines_approved')
      .on(table.projectId)
      .where(sql`${table.status} = 'approved'`),
    index('ix_budget_baselines_project').on(
      table.projectId,
      table.approvedAt.desc(),
      table.id.desc(),
    ),
    foreignKey({
      name: 'fk_budget_baselines_org_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_budget_baselines_project_scenario',
      columns: [table.projectId, table.scenarioId],
      foreignColumns: [scenarios.projectId, scenarios.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_budget_baselines_scenario_revision',
      columns: [table.scenarioId, table.revisionId],
      foreignColumns: [scenarioRevisions.scenarioId, scenarioRevisions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_budget_baselines_revision_run',
      columns: [table.revisionId, table.runId],
      foreignColumns: [calculationRuns.revisionId, calculationRuns.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_budget_baselines_previous',
      columns: [table.projectId, table.previousBaselineId],
      foreignColumns: [table.projectId, table.id],
    }).onDelete('restrict'),
    check(
      'ck_budget_baselines_status',
      sql`${table.status} in ('approved', 'superseded', 'withdrawn')`,
    ),
    check(
      'ck_budget_baselines_approval_reason',
      sql`char_length(btrim(${table.approvalReason})) between 1 and 500`,
    ),
    check(
      'ck_budget_baselines_withdrawal_reason',
      sql`${table.withdrawalReason} is null or char_length(btrim(${table.withdrawalReason})) between 1 and 500`,
    ),
    check(
      'ck_budget_baselines_superseded',
      sql`(${table.status} = 'superseded' and ${table.supersededBy} is not null and ${table.supersededAt} is not null) or (${table.status} <> 'superseded' and ${table.supersededBy} is null and ${table.supersededAt} is null)`,
    ),
    check(
      'ck_budget_baselines_withdrawn',
      sql`(${table.status} = 'withdrawn' and ${table.withdrawnBy} is not null and ${table.withdrawnAt} is not null and ${table.withdrawalReason} is not null) or (${table.status} <> 'withdrawn' and ${table.withdrawnBy} is null and ${table.withdrawnAt} is null and ${table.withdrawalReason} is null)`,
    ),
  ],
)
