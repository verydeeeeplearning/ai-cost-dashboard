import { sql, type SQL } from 'drizzle-orm'
import type {
  ActualConversionPolicy,
  ActualsRepository,
  PeriodMappingRecord,
  ProjectMappingRecord,
  UnmappedDimension,
} from '@/application/platform/ports/actuals'
import type { ActualComponent, ActualCostKind } from '@/domain/platform/billing/actual-record'
import type {
  ActualCostLine,
  ActualCostScope,
  ActualCoverage,
  ActualPeriod,
} from '@/domain/platform/billing/budget-actuals'
import type { MappingDimensionType } from '@/domain/platform/billing/project-mapping'
import type { PlatformDatabase } from './platform-database'

/** numeric 합계의 뒤쪽 0과 소수점을 지운다. 예를 들어 '38.500'은 '38.5'다. */
function numericText(value: unknown): string {
  const text = String(value)
  if (!text.includes('.')) return text
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '')
  return trimmed === '-0' ? '0' : trimmed
}

interface MappingRow {
  readonly id: string
  readonly organization_id: string
  readonly provider: string
  readonly external_account_id: string
  readonly dimension_type: MappingDimensionType
  readonly dimension_id: string
  readonly project_id: string
  readonly valid_from: string
  readonly valid_until: string | null
  readonly mapping_version: number
  readonly created_by: string
  readonly created_at: unknown
}

interface PeriodMappingRow {
  readonly id: string
  readonly organization_id: string
  readonly project_id: string
  readonly baseline_id: string
  readonly periods: readonly ActualPeriod[]
  readonly cost_scope: ActualCostScope
  readonly conversion_policy: ActualConversionPolicy
  readonly content_hash: string
  readonly created_by: string
  readonly created_at: unknown
  readonly request_id: string
}

const mappingOf = (row: MappingRow): ProjectMappingRecord => ({
  id: row.id,
  organizationId: row.organization_id,
  provider: row.provider,
  externalAccountId: row.external_account_id,
  dimensionType: row.dimension_type,
  dimensionId: row.dimension_id,
  projectId: row.project_id,
  validFrom: row.valid_from,
  validUntil: row.valid_until,
  version: Number(row.mapping_version),
  createdBy: row.created_by,
  createdAt: new Date(row.created_at as string | Date),
})

const periodMappingOf = (row: PeriodMappingRow): PeriodMappingRecord => ({
  id: row.id,
  organizationId: row.organization_id,
  projectId: row.project_id,
  baselineId: row.baseline_id,
  periods: row.periods,
  costScope: row.cost_scope,
  conversionPolicy: row.conversion_policy,
  contentHash: row.content_hash,
  createdBy: row.created_by,
  createdAt: new Date(row.created_at as string | Date),
  requestId: row.request_id,
})

const MAPPING_COLUMNS = sql`id, organization_id, provider, external_account_id, dimension_type,
  dimension_id, project_id, valid_from::text as valid_from, valid_until::text as valid_until,
  mapping_version, created_by, created_at`
const PERIOD_COLUMNS = sql`id, organization_id, project_id, baseline_id, periods, cost_scope,
  conversion_policy, content_hash, created_by, created_at, request_id`

/**
 * 현재 포인터가 가리키는 배치의 포함한 정상 비용 행이다. 행의 시작일이 포인터 범위 안에 있어야 하므로, 같은 배치가 다른
 * 날짜의 포인터에서 대체된 경우에도 대체된 날짜의 행을 읽지 않는다.
 */
const currentCostRows = (organizationId: string, extra: SQL) => sql`
  from billing_dataset_heads h
  join billing_records r
    on r.organization_id = h.organization_id and r.import_id = h.current_import_id
   and r.period_start >= h.range_start::text and r.period_start < h.range_end::text
  where h.organization_id = ${organizationId} and h.record_kind = 'cost'
    and r.record_kind = 'cost' and r.included and r.valid ${extra}`

/** 프로젝트 배분·기간 대응·예산 대비 실적의 Drizzle 저장소다(2C 7-8). */
export class DrizzleActualsRepository implements ActualsRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async useReadSnapshot(): Promise<void> {
    await this.database.execute(sql`set transaction isolation level repeatable read, read only`)
  }

  async listMappings(organizationId: string): Promise<readonly ProjectMappingRecord[]> {
    const result = await this.database.execute(sql`select ${MAPPING_COLUMNS}
      from billing_project_mappings where organization_id = ${organizationId}
      order by mapping_version desc`)
    return (result.rows as unknown as MappingRow[]).map(mappingOf)
  }

  async mappingVersion(organizationId: string): Promise<number> {
    const result = await this.database.execute(sql`select coalesce(max(mapping_version), 0)::int
      as version from billing_project_mappings where organization_id = ${organizationId}`)
    return Number((result.rows[0] as { version: number }).version)
  }

  async insertMapping(record: ProjectMappingRecord): Promise<void> {
    await this.database.execute(sql`insert into billing_project_mappings
        (id, organization_id, provider, external_account_id, dimension_type, dimension_id, project_id,
         valid_from, valid_until, mapping_version, created_by, created_at)
      values (${record.id}, ${record.organizationId}, ${record.provider}, ${record.externalAccountId},
        ${record.dimensionType}, ${record.dimensionId}, ${record.projectId}, ${record.validFrom}::date,
        ${record.validUntil}::date, ${record.version}, ${record.createdBy}, ${record.createdAt})`)
  }

  async closeMapping(organizationId: string, id: string, validUntil: string): Promise<void> {
    await this.database
      .execute(sql`update billing_project_mappings set valid_until = ${validUntil}::date
      where organization_id = ${organizationId} and id = ${id} and valid_until is null`)
  }

  async listUnmappedDimensions(
    organizationId: string,
    limit: number,
  ): Promise<readonly UnmappedDimension[]> {
    // 외부 프로젝트가 있는 행은 프로젝트 차원으로, 없는 행만 workspace 차원으로 묶는다. 배분도 프로젝트 차원이 우선이다.
    const result = await this.database.execute(sql`with dims as (
        select h.provider, h.external_account_id, h.cost_kind,
          case when coalesce(r.external_project_id, '') <> '' then 'project' else 'workspace' end
            as dimension_type,
          case when coalesce(r.external_project_id, '') <> '' then r.external_project_id
            else r.workspace_id end as dimension_id,
          r.currency, r.amount
        ${currentCostRows(organizationId, sql``)}
      )
      select provider, external_account_id, dimension_type, dimension_id, cost_kind, currency,
        sum(amount)::text as amount
      from dims d
      where coalesce(dimension_id, '') <> '' and not exists (
        select 1 from billing_project_mappings m
        where m.organization_id = ${organizationId} and m.provider = d.provider
          and m.external_account_id = d.external_account_id and m.dimension_type = d.dimension_type
          and m.dimension_id = d.dimension_id)
      group by provider, external_account_id, dimension_type, dimension_id, cost_kind, currency
      order by provider, external_account_id, dimension_type, dimension_id, cost_kind, currency`)
    const dimensions = new Map<
      string,
      UnmappedDimension & { costs: UnmappedDimension['costs'][number][] }
    >()
    for (const row of result.rows as unknown as {
      provider: string
      external_account_id: string
      dimension_type: MappingDimensionType
      dimension_id: string
      cost_kind: ActualCostKind
      currency: string
      amount: string
    }[]) {
      const key = [
        row.provider,
        row.external_account_id,
        row.dimension_type,
        row.dimension_id,
      ].join('|')
      const dimension = dimensions.get(key) ?? {
        provider: row.provider,
        externalAccountId: row.external_account_id,
        dimensionType: row.dimension_type,
        dimensionId: row.dimension_id,
        costs: [],
      }
      dimension.costs.push({
        costKind: row.cost_kind,
        currency: row.currency,
        amount: numericText(row.amount),
      })
      dimensions.set(key, dimension)
    }
    return [...dimensions.values()].slice(0, limit)
  }

  async insertPeriodMapping(record: PeriodMappingRecord): Promise<void> {
    await this.database.execute(sql`insert into actual_period_mappings
        (id, organization_id, project_id, baseline_id, periods, cost_scope, conversion_policy,
         content_hash, created_by, created_at, request_id)
      values (${record.id}, ${record.organizationId}, ${record.projectId}, ${record.baselineId},
        ${JSON.stringify(record.periods)}::jsonb, ${JSON.stringify(record.costScope)}::jsonb,
        ${JSON.stringify(record.conversionPolicy)}::jsonb, ${record.contentHash}, ${record.createdBy},
        ${record.createdAt}, ${record.requestId})`)
  }

  async findPeriodMapping(
    organizationId: string,
    projectId: string,
    id: string,
  ): Promise<PeriodMappingRecord | null> {
    const result = await this.database
      .execute(sql`select ${PERIOD_COLUMNS} from actual_period_mappings
      where organization_id = ${organizationId} and project_id = ${projectId} and id = ${id}`)
    const row = result.rows[0] as PeriodMappingRow | undefined
    return row === undefined ? null : periodMappingOf(row)
  }

  async listPeriodMappings(
    organizationId: string,
    projectId: string,
    baselineId: string | null,
  ): Promise<readonly PeriodMappingRecord[]> {
    const result = await this.database
      .execute(sql`select ${PERIOD_COLUMNS} from actual_period_mappings
      where organization_id = ${organizationId} and project_id = ${projectId}
        ${baselineId === null ? sql`` : sql`and baseline_id = ${baselineId}`}
      order by created_at desc, id desc`)
    return (result.rows as unknown as PeriodMappingRow[]).map(periodMappingOf)
  }

  async listCostCoverage(
    organizationId: string,
    costKind: ActualCostKind,
    start: string,
    end: string,
  ): Promise<readonly ActualCoverage[]> {
    const result = await this.database.execute(sql`select provider, external_account_id,
        range_start::text as range_start, range_end::text as range_end, current_import_id, completeness
      from billing_dataset_heads
      where organization_id = ${organizationId} and record_kind = 'cost' and cost_kind = ${costKind}
        and range_start < ${end}::date and ${start}::date < range_end
      order by provider, external_account_id, range_start`)
    return (
      result.rows as unknown as {
        provider: string
        external_account_id: string
        range_start: string
        range_end: string
        current_import_id: string
        completeness: 'complete' | 'partial'
      }[]
    ).map((row) => ({
      provider: row.provider,
      externalAccountId: row.external_account_id,
      rangeStart: row.range_start,
      rangeEnd: row.range_end,
      importId: row.current_import_id,
      completeness: row.completeness,
    }))
  }

  async listCostLines(
    organizationId: string,
    costKind: ActualCostKind,
    start: string,
    end: string,
  ): Promise<readonly ActualCostLine[]> {
    const result = await this.database.execute(sql`select h.provider, h.external_account_id,
        r.period_start, r.period_end, r.external_project_id, r.workspace_id, r.component, r.currency,
        sum(r.amount)::text as amount
      ${currentCostRows(
        organizationId,
        sql`and h.cost_kind = ${costKind} and h.range_start < ${end}::date
          and ${start}::date < h.range_end and r.period_start < ${end} and ${start} < r.period_end`,
      )}
      group by h.provider, h.external_account_id, r.period_start, r.period_end, r.external_project_id,
        r.workspace_id, r.component, r.currency
      order by h.provider, h.external_account_id, r.period_start, r.component, r.currency`)
    return (
      result.rows as unknown as {
        provider: string
        external_account_id: string
        period_start: string
        period_end: string
        external_project_id: string | null
        workspace_id: string | null
        component: ActualComponent
        currency: string
        amount: string
      }[]
    ).map((row) => ({
      provider: row.provider,
      externalAccountId: row.external_account_id,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      externalProjectId: row.external_project_id,
      workspaceId: row.workspace_id,
      component: row.component,
      currency: row.currency,
      amount: numericText(row.amount),
    }))
  }
}
