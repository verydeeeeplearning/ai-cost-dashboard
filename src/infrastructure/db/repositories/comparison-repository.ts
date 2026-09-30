import { sql } from 'drizzle-orm'
import type {
  ComparisonListQuery,
  ComparisonRepository,
  ComparisonSummaryRow,
  StoredComparison,
  StoredComparisonRun,
} from '@/application/platform/ports/comparisons'
import type { CursorPage } from '@/application/platform/ports/project-repositories'
import type { StoredComparisonKind } from '@/domain/platform/comparisons/comparison'
import { decodeTimestampIdCursor, encodePageCursor } from './page-cursor'
import type { PlatformDatabase } from './platform-database'

interface ComparisonRow {
  id: string
  organization_id: string
  project_id: string
  kind: StoredComparisonKind
  title: string | null
  baseline_run_id: string
  run_ids: readonly string[]
  reference_fingerprints: unknown
  result: unknown
  result_hash: string
  created_by: string
  created_at: string | Date
  request_id: string
}

interface ComparisonRunRow {
  comparison_id: string
  organization_id: string
  project_id: string
  scenario_id: string
  revision_id: string
  run_id: string
  position: number
  is_baseline: boolean
}

function comparisonOf(row: ComparisonRow): StoredComparison {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    kind: row.kind,
    title: row.title,
    baselineRunId: row.baseline_run_id,
    runIds: row.run_ids,
    referenceFingerprints: row.reference_fingerprints,
    result: row.result,
    resultHash: row.result_hash,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    requestId: row.request_id,
  }
}

function runOf(row: ComparisonRunRow): StoredComparisonRun {
  return {
    comparisonId: row.comparison_id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    scenarioId: row.scenario_id,
    revisionId: row.revision_id,
    runId: row.run_id,
    position: row.position,
    isBaseline: row.is_baseline,
  }
}

/** 저장 비교 저장소다. 비교 행의 커밋 시점 트리거가 실행 개수와 기준 실행을 다시 확인한다. */
export class DrizzleComparisonRepository implements ComparisonRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async insert(comparison: StoredComparison, runs: readonly StoredComparisonRun[]): Promise<void> {
    await this.database.execute(sql`
      insert into comparisons
        (id, organization_id, project_id, kind, title, baseline_run_id, run_ids,
         reference_fingerprints, result, result_hash, created_by, created_at, request_id)
      values (${comparison.id}, ${comparison.organizationId}, ${comparison.projectId},
        ${comparison.kind}, ${comparison.title}, ${comparison.baselineRunId},
        ${JSON.stringify(comparison.runIds)}::jsonb,
        ${JSON.stringify(comparison.referenceFingerprints)}::jsonb,
        ${JSON.stringify(comparison.result)}::jsonb, ${comparison.resultHash},
        ${comparison.createdBy}, ${comparison.createdAt.toISOString()}, ${comparison.requestId})
    `)
    for (const run of runs)
      await this.database.execute(sql`
        insert into comparison_runs
          (comparison_id, organization_id, project_id, scenario_id, revision_id, run_id, position, is_baseline)
        values (${run.comparisonId}, ${run.organizationId}, ${run.projectId}, ${run.scenarioId},
          ${run.revisionId}, ${run.runId}, ${run.position}, ${run.isBaseline})
      `)
  }

  async findInOrganizations(id: string, organizationIds: readonly string[]) {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select * from comparisons
       where id = ${id} and organization_id in (${sql.join(
         organizationIds.map((organizationId) => sql`${organizationId}`),
         sql`, `,
       )})
    `)
    const row = result.rows[0] as ComparisonRow | undefined
    if (row === undefined) return null
    const runs = await this.database.execute(sql`
      select * from comparison_runs
       where comparison_id = ${row.id} and organization_id = ${row.organization_id}
       order by position
    `)
    return {
      comparison: comparisonOf(row),
      runs: (runs.rows as unknown as ComparisonRunRow[]).map(runOf),
    }
  }

  async listByProject(
    organizationId: string,
    projectId: string,
    query: ComparisonListQuery,
  ): Promise<CursorPage<ComparisonSummaryRow>> {
    const [date, id] =
      query.cursor === undefined || query.cursor === null
        ? [null, null]
        : decodeTimestampIdCursor(query.cursor)
    const result = await this.database.execute(sql`
      select c.*, c.created_at::text as cursor_time,
             (select count(*)::int from comparison_runs r where r.comparison_id = c.id) as run_count
        from comparisons c
       where c.organization_id = ${organizationId} and c.project_id = ${projectId}
         ${query.kind === undefined ? sql`` : sql`and c.kind = ${query.kind}`}
         ${date === null ? sql`` : sql`and (c.created_at, c.id) < (${date}::timestamptz, ${id}::uuid)`}
       order by c.created_at desc, c.id desc limit ${query.limit + 1}
    `)
    const rows = result.rows as unknown as (ComparisonRow & {
      cursor_time: string
      run_count: number
    })[]
    const last = rows[Math.min(query.limit, rows.length) - 1]
    return {
      items: rows
        .slice(0, query.limit)
        .map((row) => ({ ...comparisonOf(row), runCount: row.run_count })),
      nextCursor:
        rows.length > query.limit && last !== undefined
          ? encodePageCursor([last.cursor_time, last.id])
          : null,
    }
  }
}
