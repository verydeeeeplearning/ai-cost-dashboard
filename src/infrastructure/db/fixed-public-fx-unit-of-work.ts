import 'server-only'
import { sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import type { FixedPublicFxTransactionalPorts } from '@/application/platform/ports/fixed-public-fx-source'
import type { UnitOfWork } from '@/application/platform/ports/unit-of-work'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './repositories/platform-database'
import { createPlatformTransactionalPorts } from './unit-of-work'
import {
  FIXED_PUBLIC_ECB_CONNECTOR,
  FIXED_PUBLIC_ECB_PARSER,
  fixedPublicEcbReference,
  fixedPublicEcbCatalogSourceId,
  DEFAULT_FIXED_PUBLIC_ECB_REVISION,
  type FixedPublicEcbRevisionId,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
export const FIXED_PUBLIC_ECB_CATALOG_SOURCE_ID = fixedPublicEcbCatalogSourceId()
/** 기존 source/run/evidence/FX 원장과 트랜잭션을 재사용합니다. 별도 FX 저장 형식을 만들지 않습니다. */
export class DrizzleFixedPublicFxUnitOfWork implements UnitOfWork<FixedPublicFxTransactionalPorts> {
  private readonly reference: ReturnType<typeof fixedPublicEcbReference>
  private readonly normalizedHash: string
  private readonly sourceId: string
  constructor(
    private readonly database: PlatformDatabase,
    revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
  ) {
    this.reference = fixedPublicEcbReference(revisionId)
    this.normalizedHash = createHash('sha256').update(canonicalJson(this.reference)).digest('hex')
    this.sourceId = fixedPublicEcbCatalogSourceId(revisionId)
  }
  run<T>(work: (tx: FixedPublicFxTransactionalPorts) => Promise<T>): Promise<T> {
    const raw = this.reference,
      normalizedHash = this.normalizedHash,
      sourceId = this.sourceId
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase,
        native = createPlatformTransactionalPorts(db)
      return work({
        ...native,
        fixedPublicFxSource: {
          ensure: async () => {
            const url = new URL(raw.sourceLocation)
            const policy = {
              referenceRevisionId: raw.revisionId,
              normalizedHash,
              rounding: 'decimal-12-half-even',
              sourceReferenceOnly: true,
            }
            if (!(await native.ingestion.findSource(sourceId)))
              await db.execute(
                sql`insert into catalog_sources(id,kind,scope_key,organization_id,connector_type,allowed_origin,allowed_path,target_filter,parser_version,enabled,auto_publish,freshness_hours,warning_policy,credential_ref) values(${sourceId},'fx','public',null,${FIXED_PUBLIC_ECB_CONNECTOR},${url.origin},${url.pathname},${JSON.stringify(policy)}::jsonb,${FIXED_PUBLIC_ECB_PARSER},true,false,87600,'{}'::jsonb,null) on conflict(id) do nothing`,
              )
            const rows = await db.execute(
              sql`select kind,scope_key,connector_type,parser_version,allowed_origin,allowed_path,target_filter,auto_publish,credential_ref from catalog_sources where id=${sourceId}`,
            )
            const v = rows.rows[0]
            if (
              !v ||
              v.kind !== 'fx' ||
              v.scope_key !== 'public' ||
              v.connector_type !== FIXED_PUBLIC_ECB_CONNECTOR ||
              v.parser_version !== FIXED_PUBLIC_ECB_PARSER ||
              v.allowed_origin !== url.origin ||
              v.allowed_path !== url.pathname ||
              canonicalJson(v.target_filter) !== canonicalJson(policy) ||
              v.auto_publish !== false ||
              v.credential_ref !== null
            )
              throw new PlatformError('INTEGRITY_VIOLATION')
            const source = await native.ingestion.findSource(sourceId)
            if (!source || !source.enabled)
              throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_PUBLIC_FX_SOURCE_DISABLED')
            return source
          },
        },
      })
    })
  }
}
