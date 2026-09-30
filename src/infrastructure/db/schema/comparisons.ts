import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import { calculationRuns, projects, scenarioRevisions, scenarios } from './projects'

/**
 * 저장 비교다(UC21). 결과와 참조 fingerprint는 저장할 때 고정하며, 현재 가격 버전을 읽어 다시 계산하지 않는다.
 * 불변 트리거와 실행 개수·기준 실행을 확인하는 커밋 시점 트리거는 0011 SQL에서 선언한다.
 */
export const comparisons = pgTable(
  'comparisons',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title'),
    baselineRunId: uuid('baseline_run_id').notNull(),
    runIds: jsonb('run_ids').notNull(),
    referenceFingerprints: jsonb('reference_fingerprints').notNull(),
    result: jsonb('result').notNull(),
    resultHash: text('result_hash').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'fk_comparisons_org_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_comparisons_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_comparisons_project_id').on(table.projectId, table.id),
    index('ix_comparisons_project').on(table.projectId, table.createdAt.desc(), table.id.desc()),
    check(
      'ck_comparisons_kind',
      sql`${table.kind} in ('deployment_options', 'price_refresh', 'assumption_change', 'engine_change', 'mixed_change')`,
    ),
    check(
      'ck_comparisons_title',
      sql`${table.title} is null or char_length(${table.title}) between 1 and 120`,
    ),
    check('ck_comparisons_result_hash', sql`${table.resultHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'ck_comparisons_run_ids',
      sql`jsonb_typeof(${table.runIds}) = 'array' and jsonb_array_length(${table.runIds}) between 2 and 10`,
    ),
  ],
)

/** 비교에 연결한 실행이다. 조직·프로젝트·시나리오·개정본·실행의 복합 외래키로 같은 프로젝트의 실행만 연결한다. */
export const comparisonRuns = pgTable(
  'comparison_runs',
  {
    comparisonId: uuid('comparison_id').notNull(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    runId: uuid('run_id').notNull(),
    position: integer('position').notNull(),
    isBaseline: boolean('is_baseline').notNull(),
  },
  (table) => [
    primaryKey({ name: 'pk_comparison_runs', columns: [table.comparisonId, table.runId] }),
    uniqueIndex('ux_comparison_runs_position').on(table.comparisonId, table.position),
    uniqueIndex('ux_comparison_runs_baseline')
      .on(table.comparisonId)
      .where(sql`${table.isBaseline}`),
    index('ix_comparison_runs_run').on(table.runId),
    foreignKey({
      name: 'fk_comparison_runs_comparison',
      columns: [table.projectId, table.comparisonId],
      foreignColumns: [comparisons.projectId, comparisons.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_comparison_runs_org_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_comparison_runs_project_scenario',
      columns: [table.projectId, table.scenarioId],
      foreignColumns: [scenarios.projectId, scenarios.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_comparison_runs_scenario_revision',
      columns: [table.scenarioId, table.revisionId],
      foreignColumns: [scenarioRevisions.scenarioId, scenarioRevisions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_comparison_runs_revision_run',
      columns: [table.revisionId, table.runId],
      foreignColumns: [calculationRuns.revisionId, calculationRuns.id],
    }).onDelete('restrict'),
    check('ck_comparison_runs_position', sql`${table.position} between 0 and 9`),
  ],
)
