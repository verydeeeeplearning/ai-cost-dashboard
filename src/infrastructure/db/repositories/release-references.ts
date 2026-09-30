import { sql } from 'drizzle-orm'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import type {
  FxRevisionReference,
  PublishedReleaseReference,
  ReleaseReferenceSources,
} from '@/application/platform/ports/release-references'
import { DbCatalogMetadata } from './db-catalog-metadata'
import { DbReferenceDataRepository } from './db-reference-data-repository'
import type { PlatformDatabase } from './platform-database'

interface ReferenceRow {
  readonly id: string
  readonly scope: 'public' | 'organization'
  readonly organization_id: string | null
  readonly base_public_release_id: string | null
  readonly contract_policy: PublishedReleaseReference['contractPolicy']
  readonly withdrawn: boolean
}

/** 발행 버전의 범위·계약 기록과 범위별 기준정보 저장소를 같은 트랜잭션에서 제공한다. */
export class DbReleaseReferences implements ReleaseReferenceSources {
  constructor(private readonly database: PlatformDatabase) {}

  async describe(releaseId: string): Promise<PublishedReleaseReference | null> {
    const result = await this.database.execute(sql`
      select r.id, r.scope, r.organization_id, m.base_public_release_id, m.contract_policy,
             exists (select 1 from catalog_release_withdrawals w where w.release_id=r.id) as withdrawn
        from reference_releases r
        left join catalog_release_manifests m on m.release_id=r.id
       where r.id=${releaseId} and r.status='published'`)
    const row = result.rows[0] as ReferenceRow | undefined
    return row === undefined
      ? null
      : {
          releaseId: row.id,
          scope: row.scope,
          organizationId: row.organization_id,
          basePublicReleaseId: row.base_public_release_id,
          contractPolicy: row.contract_policy,
          withdrawn: row.withdrawn,
        }
  }

  async fxRevision(revisionId: string): Promise<FxRevisionReference | null> {
    const result = await this.database.execute(sql`
      select id, scope, organization_id, payload
        from reference_revisions
       where id::text=${revisionId.toLowerCase()} and kind='fx'`)
    const row = result.rows[0] as
      | {
          id: string
          scope: 'public' | 'organization'
          organization_id: string | null
          payload: Record<string, unknown>
        }
      | undefined
    if (row === undefined) return null
    const text = (key: string) =>
      typeof row.payload[key] === 'string' ? (row.payload[key] as string) : ''
    return {
      revisionId: row.id,
      scope: row.scope,
      organizationId: row.organization_id,
      from: text('from'),
      to: text('to'),
      rate: text('rate'),
      asOf: text('asOf'),
      provider: text('provider'),
    }
  }

  referenceData(context: CatalogReadContext) {
    return new DbReferenceDataRepository(this.database, undefined, context)
  }

  catalogMetadata(context: CatalogReadContext) {
    return new DbCatalogMetadata(this.database, context)
  }
}
