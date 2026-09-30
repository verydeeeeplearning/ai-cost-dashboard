import { sql, type SQL } from 'drizzle-orm'
import type {
  BillingDatasetHead,
  BillingDatasetKey,
  BillingImportPage,
  BillingImportRecord,
  BillingRecordPage,
  BillingRecordRow,
  BillingRepository,
  BillingValidation,
  NewBillingImport,
} from '@/application/platform/ports/billing'
import type {
  ActualComponent,
  ActualCostKind,
  ActualGrain,
  ActualRecordKind,
} from '@/domain/platform/billing/actual-record'
import type { PlatformDatabase } from './platform-database'

const CSV_CONNECTOR = 'billing-csv'
const CSV_PARSER = 'billing-csv/1'
/** 청구 CSV는 사용자가 올릴 때만 갱신하므로, 신선도 기준은 달력 한 달(744시간)이다. */
const CSV_FRESHNESS_HOURS = 744

const scopeKeyOf = (organizationId: string) => 'org:' + organizationId.toLowerCase()
const dateText = (value: unknown) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value)
const timeOf = (value: unknown) => (value === null ? null : new Date(value as string | Date))
const numberText = (value: unknown) => (value === null ? null : normalizeNumeric(String(value)))

/** numeric 값의 뒤쪽 0과 소수점을 지운다. 예를 들어 '10.500'은 '10.5', '10.000'은 '10'이다. */
function normalizeNumeric(text: string): string {
  if (!text.includes('.')) return text
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '')
  return trimmed === '-0' ? '0' : trimmed
}

interface ImportRow {
  readonly id: string
  readonly organization_id: string
  readonly source_id: string
  readonly run_id: string
  readonly evidence_id: string | null
  readonly connection_id: string | null
  readonly provider: string
  readonly external_account_id: string
  readonly source_kind: 'csv' | 'api'
  readonly record_kind: ActualRecordKind
  readonly cost_kind: ActualCostKind | null
  readonly grain: ActualGrain
  readonly period_start: unknown
  readonly period_end: unknown
  readonly file_hash: string
  readonly file_name: string | null
  readonly status: BillingImportRecord['status']
  readonly completeness: BillingImportRecord['completeness']
  readonly row_count: number
  readonly error_count: number
  readonly validation: BillingValidation
  readonly confirmed_by: string | null
  readonly confirmed_at: unknown
  readonly rejected_by: string | null
  readonly rejected_at: unknown
  readonly reject_reason: string | null
  readonly created_by: string
  readonly created_at: unknown
}

function importOf(row: ImportRow): BillingImportRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    sourceId: row.source_id,
    runId: row.run_id,
    evidenceId: row.evidence_id,
    connectionId: row.connection_id,
    provider: row.provider,
    externalAccountId: row.external_account_id,
    sourceKind: row.source_kind,
    recordKind: row.record_kind,
    costKind: row.cost_kind,
    grain: row.grain,
    periodStart: dateText(row.period_start),
    periodEnd: dateText(row.period_end),
    fileHash: row.file_hash,
    fileName: row.file_name,
    status: row.status,
    completeness: row.completeness,
    rowCount: Number(row.row_count),
    errorCount: Number(row.error_count),
    validation: row.validation,
    confirmedBy: row.confirmed_by,
    confirmedAt: timeOf(row.confirmed_at),
    rejectedBy: row.rejected_by,
    rejectedAt: timeOf(row.rejected_at),
    rejectReason: row.reject_reason,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at as string | Date),
  }
}

interface RecordRow {
  readonly id: string
  readonly import_id: string
  readonly organization_id: string
  readonly row_number: number
  readonly record_key: string
  readonly record_kind: ActualRecordKind | null
  readonly cost_kind: ActualCostKind | null
  readonly component: ActualComponent | null
  readonly source_record_id: string
  readonly period_start: string
  readonly period_end: string
  readonly external_project_id: string | null
  readonly workspace_id: string | null
  readonly model_id: string | null
  readonly dimension: string | null
  readonly amount: unknown
  readonly currency: string | null
  readonly quantity: unknown
  readonly unit: string | null
  readonly tax_included: boolean | null
  readonly credits_included: boolean | null
  readonly finalized: boolean | null
  readonly note: string | null
  readonly issues: BillingRecordRow['issues']
  readonly valid: boolean
  readonly included: boolean
}

function recordOf(row: RecordRow): BillingRecordRow {
  return {
    id: row.id,
    importId: row.import_id,
    organizationId: row.organization_id,
    rowNumber: Number(row.row_number),
    recordKey: row.record_key,
    recordKind: row.record_kind,
    costKind: row.cost_kind,
    component: row.component,
    sourceRecordId: row.source_record_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    externalProjectId: row.external_project_id,
    workspaceId: row.workspace_id,
    modelId: row.model_id,
    dimension: row.dimension,
    amount: numberText(row.amount),
    currency: row.currency,
    quantity: numberText(row.quantity),
    unit: row.unit,
    taxIncluded: row.tax_included,
    creditsIncluded: row.credits_included,
    finalized: row.finalized,
    note: row.note,
    issues: row.issues,
    valid: row.valid,
    included: row.included,
  }
}

interface HeadRow {
  readonly organization_id: string
  readonly provider: string
  readonly external_account_id: string
  readonly record_kind: ActualRecordKind
  readonly cost_kind: string
  readonly range_start: unknown
  readonly range_end: unknown
  readonly grain: ActualGrain
  readonly current_import_id: string
  readonly completeness: BillingDatasetHead['completeness']
  readonly generation: number
}

function headOf(row: HeadRow): BillingDatasetHead {
  return {
    organizationId: row.organization_id,
    provider: row.provider,
    externalAccountId: row.external_account_id,
    recordKind: row.record_kind,
    costKind: row.cost_kind,
    rangeStart: dateText(row.range_start),
    rangeEnd: dateText(row.range_end),
    grain: row.grain,
    currentImportId: row.current_import_id,
    completeness: row.completeness,
    generation: Number(row.generation),
  }
}

const keyCondition = (key: BillingDatasetKey) => sql`organization_id=${key.organizationId}
  and provider=${key.provider} and external_account_id=${key.externalAccountId}
  and record_kind=${key.recordKind} and cost_kind=${key.costKind}`

const IMPORT_COLUMNS = sql`id, organization_id, source_id, run_id, evidence_id, connection_id, provider,
  external_account_id, source_kind, record_kind, cost_kind, grain, period_start::text as period_start,
  period_end::text as period_end, file_hash, file_name, status, completeness, row_count, error_count,
  validation, confirmed_by, confirmed_at, rejected_by, rejected_at, reject_reason, created_by, created_at`

/**
 * 조직 실적의 DB 저장소다(2C 7-2). 모든 조회는 조직 ID를 조건에 넣어 다른 조직의 배치를 읽지 않는다. 배치·행의 불변과
 * 상태 전이, 포인터의 대상 검사는 0016 트리거가 수행하므로, 저장소는 허용한 열만 바꾸는 메서드를 제공한다.
 */
export class DrizzleBillingRepository implements BillingRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async ensureCsvSource(organizationId: string, newId: string): Promise<string> {
    const scopeKey = scopeKeyOf(organizationId)
    const found = await this.database.execute(sql`select id from catalog_sources
      where scope_key=${scopeKey} and kind='billing_csv' order by id limit 1`)
    const existing = found.rows[0] as { id: string } | undefined
    if (existing !== undefined) return existing.id
    await this.database.execute(sql`insert into catalog_sources
        (id, kind, scope_key, organization_id, connector_type, parser_version, enabled, freshness_hours)
      values (${newId}, 'billing_csv', ${scopeKey}, ${organizationId}, ${CSV_CONNECTOR}, ${CSV_PARSER},
        true, ${CSV_FRESHNESS_HOURS})`)
    return newId
  }

  async insertImport(record: NewBillingImport): Promise<void> {
    await this.database.execute(sql`insert into billing_imports
        (id, organization_id, scope_key, source_id, run_id, evidence_id, connection_id, provider,
         external_account_id, source_kind, record_kind, cost_kind, grain, period_start, period_end,
         file_hash, file_name, completeness, row_count, error_count, validation, created_by, created_at,
         request_id)
      values (${record.id}, ${record.organizationId}, ${scopeKeyOf(record.organizationId)},
        ${record.sourceId}, ${record.runId}, ${record.evidenceId}, ${record.connectionId},
        ${record.provider}, ${record.externalAccountId}, ${record.sourceKind}, ${record.recordKind},
        ${record.costKind}, ${record.grain}, ${record.periodStart}, ${record.periodEnd},
        ${record.fileHash}, ${record.fileName}, ${record.completeness}, ${record.rowCount},
        ${record.errorCount}, ${JSON.stringify(record.validation)}::jsonb, ${record.createdBy},
        ${record.createdAt}, ${record.requestId})`)
  }

  async insertRecords(rows: readonly BillingRecordRow[]): Promise<void> {
    // 한 문장의 매개변수 수를 제한하기 위해 200행씩 저장한다.
    for (let index = 0; index < rows.length; index += 200) {
      const values = rows.slice(index, index + 200).map(
        (row) => sql`(${row.id}, ${row.importId}, ${row.organizationId}, ${row.rowNumber},
          ${row.recordKey}, ${row.recordKind}, ${row.costKind}, ${row.component}, ${row.sourceRecordId},
          ${row.periodStart}, ${row.periodEnd}, ${row.externalProjectId}, ${row.workspaceId},
          ${row.modelId}, ${row.dimension}, ${row.amount}::numeric, ${row.currency},
          ${row.quantity}::numeric, ${row.unit}, ${row.taxIncluded}, ${row.creditsIncluded},
          ${row.finalized}, ${row.note}, ${JSON.stringify(row.issues)}::jsonb, ${row.valid},
          ${row.included})`,
      )
      await this.database.execute(sql`insert into billing_records
          (id, import_id, organization_id, row_number, record_key, record_kind, cost_kind, component,
           source_record_id, period_start, period_end, external_project_id, workspace_id, model_id,
           dimension, amount, currency, quantity, unit, tax_included, credits_included, finalized, note,
           issues, valid, included)
        values ${sql.join(values, sql`, `)}`)
    }
  }

  async findImport(organizationId: string, id: string): Promise<BillingImportRecord | null> {
    return this.oneImport(sql`organization_id=${organizationId} and id=${id}`, false)
  }

  async findImportOrganization(id: string): Promise<string | null> {
    const result = await this.database.execute(
      sql`select organization_id from billing_imports where id=${id}`,
    )
    return (result.rows[0] as { organization_id: string } | undefined)?.organization_id ?? null
  }

  async findImportByRun(
    organizationId: string,
    runId: string,
  ): Promise<BillingImportRecord | null> {
    return this.oneImport(sql`organization_id=${organizationId} and run_id=${runId}`, false)
  }

  async lockImport(organizationId: string, id: string): Promise<BillingImportRecord | null> {
    return this.oneImport(sql`organization_id=${organizationId} and id=${id}`, true)
  }

  async listImports(
    organizationId: string,
    query: { readonly limit: number; readonly cursor: string | null },
  ): Promise<BillingImportPage> {
    const cursor = decodeCursor(query.cursor)
    const after =
      cursor === null
        ? sql``
        : sql`and (created_at, id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
    const result = await this.database.execute(sql`select ${IMPORT_COLUMNS} from billing_imports
      where organization_id=${organizationId} ${after}
      order by created_at desc, id desc limit ${query.limit + 1}`)
    const rows = (result.rows as unknown as ImportRow[]).map(importOf)
    const items = rows.slice(0, query.limit)
    const last = items.at(-1)
    return {
      items,
      nextCursor:
        rows.length > query.limit && last !== undefined
          ? encodeCursor(last.createdAt, last.id)
          : null,
    }
  }

  async listRecords(
    organizationId: string,
    importId: string,
    query: { readonly afterRow: number | null; readonly limit: number },
  ): Promise<BillingRecordPage> {
    const result = await this.database.execute(sql`select * from billing_records
      where organization_id=${organizationId} and import_id=${importId}
        and row_number > ${query.afterRow ?? 0}
      order by row_number limit ${query.limit + 1}`)
    const rows = (result.rows as unknown as RecordRow[]).map(recordOf)
    const items = rows.slice(0, query.limit)
    return {
      items,
      nextCursor: rows.length > query.limit ? (items.at(-1)?.rowNumber ?? null) : null,
    }
  }

  async listAllRecords(
    organizationId: string,
    importId: string,
  ): Promise<readonly BillingRecordRow[]> {
    const result = await this.database.execute(sql`select * from billing_records
      where organization_id=${organizationId} and import_id=${importId} order by row_number`)
    return (result.rows as unknown as RecordRow[]).map(recordOf)
  }

  async setIncluded(importId: string, rowNumbers: readonly number[]): Promise<void> {
    const selected =
      rowNumbers.length === 0
        ? sql`'{}'::integer[]`
        : sql`array[${sql.join(
            rowNumbers.map((row) => sql`${row}`),
            sql`, `,
          )}]::integer[]`
    await this.database.execute(sql`update billing_records
      set included = (row_number = any(${selected}))
      where import_id=${importId} and included <> (row_number = any(${selected}))`)
  }

  async markConfirmed(
    id: string,
    input: {
      readonly completeness: BillingImportRecord['completeness']
      readonly by: string
      readonly at: Date
    },
  ): Promise<void> {
    await this.database.execute(sql`update billing_imports
      set status='confirmed', completeness=${input.completeness}, confirmed_by=${input.by},
        confirmed_at=${input.at}
      where id=${id}`)
  }

  async markRejected(
    id: string,
    input: { readonly reason: string; readonly by: string; readonly at: Date },
  ): Promise<void> {
    await this.database.execute(sql`update billing_imports
      set status='rejected', reject_reason=${input.reason}, rejected_by=${input.by},
        rejected_at=${input.at}
      where id=${id}`)
  }

  lockOverlappingHeads(
    key: BillingDatasetKey,
    start: string,
    end: string,
  ): Promise<readonly BillingDatasetHead[]> {
    return this.heads(key, start, end, true)
  }

  findOverlappingHeads(
    key: BillingDatasetKey,
    start: string,
    end: string,
  ): Promise<readonly BillingDatasetHead[]> {
    return this.heads(key, start, end, false)
  }

  async deleteHeads(key: BillingDatasetKey, rangeStarts: readonly string[]): Promise<void> {
    if (rangeStarts.length === 0) return
    await this.database.execute(sql`delete from billing_dataset_heads
      where ${keyCondition(key)} and range_start in (${sql.join(
        rangeStarts.map((start) => sql`${start}::date`),
        sql`, `,
      )})`)
  }

  async insertHeads(heads: readonly BillingDatasetHead[]): Promise<void> {
    if (heads.length === 0) return
    await this.database.execute(sql`insert into billing_dataset_heads
        (organization_id, provider, external_account_id, record_kind, cost_kind, range_start, range_end,
         grain, current_import_id, completeness, generation)
      values ${sql.join(
        heads.map(
          (head) => sql`(${head.organizationId}, ${head.provider}, ${head.externalAccountId},
            ${head.recordKind}, ${head.costKind}, ${head.rangeStart}, ${head.rangeEnd}, ${head.grain},
            ${head.currentImportId}, ${head.completeness}, ${head.generation})`,
        ),
        sql`, `,
      )}`)
  }

  async countRecords(organizationId: string): Promise<number> {
    const result = await this.database.execute(
      sql`select count(*)::int as count from billing_records where organization_id=${organizationId}`,
    )
    return Number((result.rows[0] as { count: number }).count)
  }

  private async oneImport(condition: SQL, lock: boolean): Promise<BillingImportRecord | null> {
    const result = await this.database.execute(sql`select ${IMPORT_COLUMNS} from billing_imports
      where ${condition} ${lock ? sql`for update` : sql``}`)
    const row = result.rows[0] as ImportRow | undefined
    return row === undefined ? null : importOf(row)
  }

  private async heads(
    key: BillingDatasetKey,
    start: string,
    end: string,
    lock: boolean,
  ): Promise<readonly BillingDatasetHead[]> {
    const result = await this.database.execute(sql`select organization_id, provider,
        external_account_id, record_kind, cost_kind, range_start::text as range_start,
        range_end::text as range_end, grain, current_import_id, completeness, generation
      from billing_dataset_heads
      where ${keyCondition(key)} and range_start < ${end}::date and ${start}::date < range_end
      order by range_start ${lock ? sql`for update` : sql``}`)
    return (result.rows as unknown as HeadRow[]).map(headOf)
  }
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify([createdAt.toISOString(), id])).toString('base64url')
}

function decodeCursor(cursor: string | null): { createdAt: string; id: string } | null {
  if (cursor === null) return null
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as [
      string,
      string,
    ]
    if (Number.isNaN(Date.parse(createdAt)) || !/^[0-9a-f-]{36}$/i.test(id)) return null
    return { createdAt, id }
  } catch {
    return null
  }
}
