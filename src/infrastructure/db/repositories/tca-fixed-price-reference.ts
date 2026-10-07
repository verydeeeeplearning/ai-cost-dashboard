import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedTcaPriceReference } from '@/application/tca/ports/fixed-price-reference'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { priceRevisionSchema } from '@/infrastructure/reference-data/price-selection-schema'
import type { PlatformDatabase } from './platform-database'

/** 현재 가격 포인터를 읽지 않고 고정 공개 개정의 엄격 payload·범위·해시를 검증한다. */
export async function readFixedTcaPriceReference(
  db: PlatformDatabase,
  _scope: EnterpriseScope,
  revisionId: string,
): Promise<FixedTcaPriceReference | null> {
  const result = await db.execute(
    sql`select * from reference_revisions where id=${revisionId} and kind='price' and scope_key='public'`,
  )
  const row = result.rows[0]
  if (!row) return null
  const payload = row.payload
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload))
    throw new PlatformError('INTEGRITY_VIOLATION')
  const parsed = priceRevisionSchema.safeParse({
    ...payload,
    id: row.id,
    contentHash: row.content_hash,
  })
  if (
    !parsed.success ||
    'id' in payload ||
    'contentHash' in payload ||
    row.scope !== 'public' ||
    row.organization_id !== null ||
    row.payload_version !== 1 ||
    row.logical_key !== parsed.data.logicalKey ||
    parsed.data.scope.kind !== 'public' ||
    canonicalJson(row.evidence_ids) !== canonicalJson(parsed.data.evidenceIds) ||
    row.content_hash !== createHash('sha256').update(canonicalJson(payload)).digest('hex')
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  try {
    return {
      price: priceRevisionOf(parsed.data),
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    }
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
