import { sql } from 'drizzle-orm'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  RunInsert,
  RunRepository,
  StoredRun,
  CursorPage,
} from '@/application/platform/ports/project-repositories'
import type { PlatformDatabase } from './platform-database'
import { decodeTimestampIdCursor, encodePageCursor } from './page-cursor'

interface RunRow {
  id: string
  organization_id: string
  revision_id: string
  calculation_key: string | null
  status: StoredRun['status']
  completeness: StoredRun['completeness']
  result_document: unknown | null
  created_at: Date | string
  manifest: unknown
  engine_version: string
  engine_artifact_hash: string
  catalog_release_id: string
  input_hash: string | null
  result_schema_version: number | null
  result_hash: string | null
  result_summary: unknown | null
  comparison_basis: unknown | null
  result_size_bytes: number | null
  failure_code: string | null
  duration_ms: number
  requested_by: string
  request_id: string
}

function toRun(row: RunRow): StoredRun {
  return {
    id: row.id,
    organizationId: row.organization_id,
    revisionId: row.revision_id,
    calculationKey: row.calculation_key,
    status: row.status,
    completeness: row.completeness,
    resultDocument: validatedDocument(row),
    createdAt: new Date(row.created_at),
    manifest: row.manifest,
    engineVersion: row.engine_version,
    engineArtifactHash: row.engine_artifact_hash,
    catalogReleaseId: row.catalog_release_id,
    inputHash: row.input_hash,
    resultSchemaVersion: row.result_schema_version,
    resultHash: row.result_hash,
    resultSummary: row.result_summary,
    comparisonBasis: row.comparison_basis,
    resultSizeBytes: row.result_size_bytes,
    failureCode: row.failure_code,
    durationMs: row.duration_ms,
    requestedBy: row.requested_by,
    requestId: row.request_id,
  }
}

/** 결과 원문과 실행 행의 버전·엔진·계산 키를 함께 검사한다. */
function validatedDocument(row: RunRow) {
  if (row.result_document === null) return null
  const document = parseResultDocument(row.result_document)
  if (
    document.version !== row.result_schema_version ||
    document.record.engineVersion !== row.engine_version ||
    document.record.inputHash !== row.input_hash ||
    document.record.runId !== row.calculation_key
  )
    throw new PlatformError('INTEGRITY_VIOLATION', '결과 문서와 실행 기록이 다르다.')
  return document
}

export class DrizzleRunRepository implements RunRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async insert(run: RunInsert): Promise<void> {
    await this.database.execute(sql`
      insert into calculation_runs
        (id, organization_id, revision_id, calculation_key, calculation_kind, status, completeness,
         manifest, engine_version, engine_artifact_hash, catalog_release_id, input_hash,
         result_document, result_schema_version, result_hash, result_summary, comparison_basis,
         result_size_bytes, failure_code, duration_ms, requested_by, created_at, request_id)
      values (${run.id}, ${run.organizationId}, ${run.revisionId}, ${run.calculationKey}, 'report',
              ${run.status}, ${run.completeness}, ${JSON.stringify(run.manifest)}::jsonb,
              ${run.engineVersion}, ${run.engineArtifactHash}, ${run.catalogReleaseId}, ${run.inputHash},
              ${run.resultDocument === null ? null : JSON.stringify(run.resultDocument)}::jsonb,
              ${run.resultSchemaVersion}, ${run.resultHash},
              ${run.resultSummary === null ? null : JSON.stringify(run.resultSummary)}::jsonb,
              ${run.comparisonBasis === null ? null : JSON.stringify(run.comparisonBasis)}::jsonb,
              ${run.resultSizeBytes}, ${run.failureCode}, ${run.durationMs}, ${run.requestedBy},
              ${run.createdAt}, ${run.requestId})
    `)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredRun | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select * from calculation_runs where id = ${id}
        and organization_id in ${sql`(${sql.join(
          organizationIds.map((value) => sql`${value}`),
          sql`, `,
        )})`}
    `)
    const row = result.rows[0] as RunRow | undefined
    return row === undefined ? null : toRun(row)
  }

  async findCompletedByKey(
    organizationId: string,
    revisionId: string,
    calculationKey: string,
  ): Promise<StoredRun | null> {
    const result = await this.database.execute(sql`
      select * from calculation_runs
       where organization_id = ${organizationId} and revision_id = ${revisionId}
         and calculation_key = ${calculationKey} and status = 'completed'
       order by created_at desc, id desc limit 1
    `)
    const row = result.rows[0] as RunRow | undefined
    return row === undefined ? null : toRun(row)
  }

  async listByRevision(organizationId: string, revisionId: string): Promise<readonly StoredRun[]> {
    const result = await this.database.execute(
      sql`select * from calculation_runs where organization_id = ${organizationId} and revision_id = ${revisionId} order by created_at desc, id desc`,
    )
    return (result.rows as unknown as RunRow[]).map(toRun)
  }

  async listFailures(
    organizationId: string,
    limit: number,
    cursor: string | null = null,
  ): Promise<CursorPage<StoredRun>> {
    const [time, id] = cursor === null ? [null, null] : decodeTimestampIdCursor(cursor)
    const result = await this.database.execute(sql`
      select *, created_at::text as cursor_time from calculation_runs
      where organization_id = ${organizationId} and status = 'failed'
      ${time === null ? sql`` : sql`and (created_at, id) < (${time}::timestamptz, ${id}::uuid)`}
      order by created_at desc, id desc limit ${limit + 1}
    `)
    const rows = result.rows as unknown as (RunRow & { cursor_time: string })[]
    const last = rows[Math.min(limit, rows.length) - 1]
    return {
      items: rows.slice(0, limit).map(toRun),
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodePageCursor([last.cursor_time, last.id])
          : null,
    }
  }
}
