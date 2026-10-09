import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  BillingScopeReader,
  BillingScopeProjectionReader,
  BillingScopeSelection,
  BillingScopeSnapshot,
} from '@/application/enterprise/ports/billing-scope-reader'
import type { BillingScopeRecord } from '@/domain/enterprise/billing-scope-comparison'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterprisePeriod,
} from '@/domain/enterprise/context'
import type { ActualRecordFields } from '@/domain/platform/billing/actual-record'
import type { PlatformDatabase } from './platform-database'
import type { RequestContext } from '@/application/platform/request-context'

/** 기존 billing에는 data_mode가 없다. projection adapter가 mode별 합성/고객 매핑의 소유권을 증명해야 한다. */
export class DrizzleBillingScopeReader implements BillingScopeReader {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly projection: BillingScopeProjectionReader,
    private readonly guardHeads = false,
  ) {}
  requiredReadReferences(selection: BillingScopeSelection) {
    return this.projection.requiredReadReferences(selection)
  }
  async read(
    selection: BillingScopeSelection,
    context?: RequestContext,
  ): Promise<BillingScopeSnapshot | null> {
    assertEnterpriseScope(selection)
    assertEnterpriseUuid(selection.serviceId)
    assertEnterpriseUuid(selection.mappingRevisionId)
    assertEnterprisePeriod(selection.period)
    const projected = await this.projection.readProjection(selection, context)
    if (!projected) return null
    // 조회의 시간대는 항상 원래 UTC다. 현지 월은 facade의 비교 보류 사유로 남긴다.
    const start = new Date(selection.period.start).toISOString().slice(0, 10)
    const end = new Date(selection.period.end).toISOString().slice(0, 10)
    if (this.guardHeads)
      await this.database.execute(
        sql`update billing_dataset_heads set current_import_id=current_import_id where organization_id=${selection.organizationId} and provider=${selection.provider} and external_account_id=${selection.externalAccountId} and record_kind='cost' and cost_kind=${selection.costKind} and range_start<${end}::date and ${start}::date<range_end`,
      )
    const heads = await this.database.execute(sql`
      select range_start::text as start, range_end::text as end, current_import_id as id, completeness
      from billing_dataset_heads where organization_id = ${selection.organizationId}
        and provider = ${selection.provider} and external_account_id = ${selection.externalAccountId}
        and record_kind = 'cost' and cost_kind = ${selection.costKind}
        and range_start < ${end}::date and ${start}::date < range_end order by range_start`)
    const ranges = heads.rows as unknown as {
      start: string
      end: string
      id: string
      completeness: string
    }[]
    let coveredUntil = start
    let complete =
      ranges.length > 0 &&
      Date.parse(selection.period.start) === Date.parse(`${start}T00:00:00.000Z`) &&
      Date.parse(selection.period.end) === Date.parse(`${end}T00:00:00.000Z`)
    for (const range of ranges) {
      if (range.start !== coveredUntil || range.end > end || range.completeness !== 'complete')
        complete = false
      coveredUntil = range.end
    }
    complete = complete && coveredUntil === end
    const result = await this.database.execute(sql`
      select r.id, r.import_id, i.file_hash, run.parser_version,
        r.record_kind, r.period_start, r.period_end, r.cost_kind, r.component,
        r.amount::text as amount, r.currency, r.quantity::text as quantity, r.unit,
        r.source_record_id, r.external_project_id, r.workspace_id, r.model_id, r.dimension,
        r.tax_included, r.credits_included, r.finalized, r.note
      from billing_dataset_heads h join billing_imports i
        on i.organization_id = h.organization_id and i.id = h.current_import_id
      join ingestion_runs run on run.id = i.run_id and run.scope_key = i.scope_key
      join billing_records r on r.organization_id = h.organization_id and r.import_id = h.current_import_id
        and r.period_start >= h.range_start::text and r.period_start < h.range_end::text
      where h.organization_id = ${selection.organizationId} and h.provider = ${selection.provider}
        and h.external_account_id = ${selection.externalAccountId} and h.record_kind = 'cost'
        and h.cost_kind = ${selection.costKind} and r.record_kind = 'cost' and r.cost_kind = ${selection.costKind}
        and i.status = 'confirmed' and i.timezone = 'UTC' and r.valid and r.included
        and r.period_start < ${end} and ${start} < r.period_end
      order by r.import_id, r.row_number`)
    const records: BillingScopeRecord[] = []
    for (const row of result.rows as unknown as Record<string, unknown>[]) {
      const original: ActualRecordFields & Record<string, unknown> = {
        recordKind: String(row.record_kind),
        periodStart: String(row.period_start),
        periodEnd: String(row.period_end),
        costKind: String(row.cost_kind),
        component: String(row.component),
        amount: String(row.amount),
        currency: String(row.currency),
        quantity: row.quantity === null ? '' : String(row.quantity),
        unit: row.unit === null ? '' : String(row.unit),
        sourceRecordId: row.source_record_id,
        externalProjectId: row.external_project_id,
        workspaceId: row.workspace_id,
        modelId: row.model_id,
        dimension: row.dimension,
        taxIncluded: row.tax_included,
        creditsIncluded: row.credits_included,
        finalized: row.finalized,
        note: row.note,
      }
      const record: BillingScopeRecord = {
        recordId: String(row.id),
        importId: String(row.import_id),
        sourceHash: String(row.file_hash),
        parserVersion: String(row.parser_version),
        original,
        mapping: null,
      }
      records.push({ ...record, mapping: await this.projection.mapRecord(selection, record) })
    }
    return {
      ...projected,
      ...(selection.join === 'cost_only' ? { outcome: null, values: [] } : {}),
      records,
      coverageComplete: complete,
      headImportIds: [...new Set(ranges.map((r) => r.id))],
    }
  }
}
