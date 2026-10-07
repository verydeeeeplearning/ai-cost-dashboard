import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedTcaFxReference } from '@/application/tca/ports/fixed-fx-reference'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import { isCurrencyCode } from '@/domain/value-objects/money'
import { enterpriseDecimalSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import type { PlatformDatabase } from './platform-database'

const payloadSchema = z.strictObject({
  from: z.string().refine(isCurrencyCode),
  to: z.string().refine(isCurrencyCode),
  rate: enterpriseDecimalSchema.refine((value) => Decimal.parse(value).isPositive()),
  asOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const date = new Date(`${value}T00:00:00Z`)
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    }),
  provider: z.enum(['ECB', 'organization']),
})
export async function readFixedTcaFxReference(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  revisionId: string,
): Promise<FixedTcaFxReference | null> {
  const result = await database.execute(
    sql`select * from reference_revisions where id=${revisionId} and kind='fx' and (scope='public' or organization_id=${scope.organizationId})`,
  )
  const row = result.rows[0]
  if (!row) return null
  const parsed = payloadSchema.safeParse(row.payload)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const payload = parsed.data
  const hash = createHash('sha256').update(canonicalJson(payload)).digest('hex')
  const publicScope =
    row.scope === 'public' && row.organization_id === null && row.scope_key === 'public'
  const organizationScope =
    row.scope === 'organization' &&
    String(row.organization_id).toLowerCase() === scope.organizationId.toLowerCase() &&
    row.scope_key === `org:${scope.organizationId.toLowerCase()}`
  if (
    row.payload_version !== 1 ||
    row.logical_key !== `fx:${payload.from}:${payload.to}` ||
    payload.from === payload.to ||
    row.content_hash !== hash ||
    (!publicScope && !organizationScope) ||
    (publicScope ? payload.provider !== 'ECB' : payload.provider !== 'organization')
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    ...payload,
    revisionId: String(row.id),
    scope: publicScope ? 'public' : 'organization',
    organizationId: publicScope ? null : scope.organizationId,
    contentHash: hash,
    createdAt: new Date(row.created_at as Date | string).toISOString(),
  }
}
