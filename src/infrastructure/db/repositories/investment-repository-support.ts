import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import {
  computeInvestmentRevisionHash,
  investmentJson,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import type { PlatformDatabase } from './platform-database'

/** 허용한 자료군의 공통 identity·개정 metadata만 처리합니다. 참조와 금액 규칙은 각 저장소에서 검사합니다. */
export type InvestmentIdentityTable =
  | 'enterprise_resource_pools'
  | 'enterprise_resource_usage_identities'
  | 'enterprise_resource_allocations'
  | 'enterprise_commercial_contracts'
  | 'enterprise_portfolios'
  | 'enterprise_baseline_mappings'
  | 'enterprise_capital_plans'
  | 'enterprise_contract_consumptions'
export type InvestmentRow = Record<string, unknown>
export const investmentIso = (value: unknown) => new Date(String(value)).toISOString()
export const sameInvestmentId = (left: unknown, right: unknown) =>
  left === null || right === null
    ? left === right
    : String(left).toLowerCase() === String(right).toLowerCase()
export const investmentDigest = (value: unknown) =>
  createHash('sha256')
    .update(canonicalJson(investmentJson(value)))
    .digest('hex')
export function requireInvestmentWrite(enabled: boolean) {
  if (!enabled)
    throw new PlatformError('INTEGRITY_VIOLATION', '같은 업무 트랜잭션의 저장 포트가 필요합니다.')
}
export async function insertInvestmentIdentity(
  database: PlatformDatabase,
  table: InvestmentIdentityTable,
  value: BusinessService,
) {
  const identity = businessServiceSchema.parse(value)
  if (
    identity.currentRevisionId !== null ||
    identity.generation !== 0 ||
    identity.archivedAt !== null
  )
    throw new PlatformError('VALIDATION_FAILED')
  await database.execute(
    sql`insert into ${sql.identifier(table)} (id,organization_id,data_mode,current_revision_id,generation,created_at,updated_at,created_by,archived_at) values (${identity.id},${identity.organizationId},${identity.dataMode},null,0,${new Date(identity.createdAt)},${new Date(identity.updatedAt)},${identity.createdBy},null)`,
  )
}
export async function readInvestmentIdentity(
  database: PlatformDatabase,
  table: InvestmentIdentityTable,
  scope: EnterpriseScope,
  id: string,
): Promise<BusinessService | null> {
  const rows = await database.execute(
    sql`select * from ${sql.identifier(table)} where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
  )
  const row = rows.rows[0]
  return row
    ? businessServiceSchema.parse({
        ...scope,
        id: String(row.id),
        currentRevisionId: row.current_revision_id,
        generation: row.generation,
        createdAt: investmentIso(row.created_at),
        updatedAt: investmentIso(row.updated_at),
        createdBy: row.created_by,
        archivedAt: row.archived_at === null ? null : investmentIso(row.archived_at),
      })
    : null
}
export async function lockInvestmentHead(
  database: PlatformDatabase,
  table: InvestmentIdentityTable,
  scope: EnterpriseScope,
  revision: EnterpriseRevision,
  expectedRevisionId: string | null,
  expectedGeneration: number,
): Promise<boolean> {
  const rows = await database.execute(
    sql`select * from ${sql.identifier(table)} where id=${revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
  )
  const row = rows.rows[0]
  if (!row) throw new PlatformError('NOT_FOUND')
  if (
    !sameInvestmentId(row.current_revision_id, expectedRevisionId) ||
    row.generation !== expectedGeneration
  )
    return false
  if (
    row.archived_at !== null ||
    revision.revisionNo !== expectedGeneration + 1 ||
    !sameInvestmentId(revision.parentRevisionId, expectedRevisionId) ||
    Date.parse(revision.createdAt) < Date.parse(investmentIso(row.updated_at))
  )
    throw new PlatformError('VALIDATION_FAILED')
  if (computeInvestmentRevisionHash(revision) !== revision.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return true
}
export async function moveInvestmentHead(
  database: PlatformDatabase,
  table: InvestmentIdentityTable,
  scope: EnterpriseScope,
  revision: EnterpriseRevision,
) {
  await database.execute(
    sql`update ${sql.identifier(table)} set current_revision_id=${revision.id},generation=${revision.revisionNo},updated_at=${new Date(revision.createdAt)} where id=${revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
  )
}
export function parseInvestmentRevision<T extends EnterpriseScope & EnterpriseRevision>(
  row: InvestmentRow,
  schema: z.ZodType<T>,
): T {
  const parsed = schema.safeParse(row.payload)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const value = parsed.data
  if (
    !sameInvestmentId(row.id, value.id) ||
    !sameInvestmentId(row.entity_id, value.entityId) ||
    !sameInvestmentId(row.organization_id, value.organizationId) ||
    row.data_mode !== value.dataMode ||
    row.revision_no !== value.revisionNo ||
    !sameInvestmentId(row.parent_revision_id, value.parentRevisionId) ||
    row.schema_version !== value.schemaVersion ||
    row.payload_hash !== value.payloadHash ||
    !sameInvestmentId(row.created_by, value.createdBy) ||
    Date.parse(investmentIso(row.created_at)) !== Date.parse(value.createdAt) ||
    computeInvestmentRevisionHash(value) !== value.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
export function assertInvestmentRows(actual: unknown, expected: unknown) {
  if (canonicalJson(actual) !== canonicalJson(expected))
    throw new PlatformError('INTEGRITY_VIOLATION')
}
