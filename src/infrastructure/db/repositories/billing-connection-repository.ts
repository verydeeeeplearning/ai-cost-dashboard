import { sql, type SQL } from 'drizzle-orm'
import type {
  BillingApiProvider,
  BillingConnectionRecord,
  BillingConnectionRepository,
} from '@/application/platform/ports/billing-connections'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (organizationId: string) => 'org:' + organizationId.toLowerCase()
/** 비용 API는 최근 7일을 매일 다시 수집하므로, 신선도 기준은 하루(24시간)다. */
const API_FRESHNESS_HOURS = 24

interface ConnectionRow {
  readonly id: string
  readonly organization_id: string
  readonly source_id: string
  readonly provider: BillingApiProvider
  readonly alias: string
  readonly external_account_id: string
  readonly allowed_dimensions: readonly string[]
  readonly enabled: boolean
  readonly version: number
  readonly last_checked_at: unknown
  readonly last_success_at: unknown
  readonly last_error_code: string | null
  readonly created_by: string
  readonly created_at: unknown
}

const timeOf = (value: unknown) => (value === null ? null : new Date(value as string | Date))

function connectionOf(row: ConnectionRow): BillingConnectionRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    sourceId: row.source_id,
    provider: row.provider,
    alias: row.alias,
    externalAccountId: row.external_account_id,
    allowedDimensions: row.allowed_dimensions,
    enabled: row.enabled,
    version: Number(row.version),
    lastCheckedAt: timeOf(row.last_checked_at),
    lastSuccessAt: timeOf(row.last_success_at),
    lastErrorCode: row.last_error_code,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at as string | Date),
  }
}

/**
 * 청구 연결의 DB 저장소다(2C 7-5). 연결마다 조직 범위의 청구 API 출처(billing_api)를 만들고, 키 참조(credential_ref)는
 * 저장하지 않는다. 연결의 조직·출처·계정·alias는 0016 트리거가 바꾸지 못하게 한다.
 */
export class DrizzleBillingConnectionRepository implements BillingConnectionRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async insertApiSource(input: {
    readonly id: string
    readonly organizationId: string
    readonly provider: BillingApiProvider
  }): Promise<void> {
    await this.database.execute(sql`insert into catalog_sources
        (id, kind, scope_key, organization_id, connector_type, parser_version, enabled, freshness_hours)
      values (${input.id}, 'billing_api', ${scopeKeyOf(input.organizationId)}, ${input.organizationId},
        ${`${input.provider}-billing`}, ${`${input.provider}-billing/1`}, true, ${API_FRESHNESS_HOURS})`)
  }

  async insertConnection(record: BillingConnectionRecord): Promise<void> {
    await this.database.execute(sql`insert into billing_connections
        (id, organization_id, scope_key, source_id, provider, alias, external_account_id,
         allowed_dimensions, enabled, version, created_by, created_at, updated_at)
      values (${record.id}, ${record.organizationId}, ${scopeKeyOf(record.organizationId)},
        ${record.sourceId}, ${record.provider}, ${record.alias}, ${record.externalAccountId},
        ${JSON.stringify(record.allowedDimensions)}::jsonb, ${record.enabled}, ${record.version},
        ${record.createdBy}, ${record.createdAt}, ${record.createdAt})`)
  }

  async findConnectionOrganization(id: string): Promise<string | null> {
    const result = await this.database.execute(
      sql`select organization_id from billing_connections where id=${id}`,
    )
    return (result.rows[0] as { organization_id: string } | undefined)?.organization_id ?? null
  }

  findConnection(organizationId: string, id: string): Promise<BillingConnectionRecord | null> {
    return this.one(sql`organization_id=${organizationId} and id=${id}`, false)
  }

  lockConnection(organizationId: string, id: string): Promise<BillingConnectionRecord | null> {
    return this.one(sql`organization_id=${organizationId} and id=${id}`, true)
  }

  findConnectionByAlias(alias: string): Promise<BillingConnectionRecord | null> {
    return this.one(sql`alias=${alias}`, false)
  }

  async listConnections(organizationId: string): Promise<readonly BillingConnectionRecord[]> {
    const result = await this.database.execute(sql`select * from billing_connections
      where organization_id=${organizationId} order by created_at, id`)
    return (result.rows as unknown as ConnectionRow[]).map(connectionOf)
  }

  async countConnections(organizationId: string | null): Promise<number> {
    const condition = organizationId === null ? sql`` : sql`where organization_id=${organizationId}`
    const result = await this.database.execute(
      sql`select count(*)::int as count from billing_connections ${condition}`,
    )
    return Number((result.rows[0] as { count: number }).count)
  }

  async updateConnection(
    id: string,
    input: {
      readonly enabled: boolean
      readonly allowedDimensions: readonly string[]
      readonly version: number
      readonly at: Date
    },
  ): Promise<void> {
    await this.database.execute(sql`update billing_connections
      set enabled=${input.enabled}, allowed_dimensions=${JSON.stringify(input.allowedDimensions)}::jsonb,
        version=${input.version}, updated_at=${input.at}
      where id=${id}`)
  }

  async recordCheck(
    id: string,
    input: { readonly at: Date; readonly success: boolean; readonly errorCode: string | null },
  ): Promise<void> {
    await this.database.execute(sql`update billing_connections
      set last_checked_at=${input.at},
        last_success_at=${input.success ? sql`${input.at}` : sql`last_success_at`},
        last_error_code=${input.errorCode}
      where id=${id}`)
  }

  private async one(condition: SQL, lock: boolean): Promise<BillingConnectionRecord | null> {
    const result = await this.database.execute(sql`select * from billing_connections
      where ${condition} ${lock ? sql`for update` : sql``}`)
    const row = result.rows[0] as ConnectionRow | undefined
    return row === undefined ? null : connectionOf(row)
  }
}
