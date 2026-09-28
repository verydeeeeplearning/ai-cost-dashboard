import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type {
  NewModelCatalog,
  NewReferenceRelease,
  ReferenceReleaseStore,
  ReferenceReleaseTransaction,
  StoredReferenceRelease,
} from '@/application/platform/ports/reference-release-store'

/** 운영 DB와 PGlite 통합 테스트에 공통으로 사용하는 Drizzle 인스턴스다. */
type ReferenceDatabase = NodePgDatabase | PgliteDatabase

interface StoredRow {
  readonly release_id: string
  readonly scope: 'public' | 'organization'
  readonly release_hash: string
  readonly catalog_hash: string | null
  readonly is_default: boolean
}

/** 릴리스와 모델 목록의 적재를 1개 Postgres 트랜잭션으로 실행한다. */
export class DrizzleReferenceReleaseStore implements ReferenceReleaseStore {
  constructor(private readonly database: ReferenceDatabase) {}

  transaction<T>(work: (store: ReferenceReleaseTransaction) => Promise<T>): Promise<T> {
    return this.database.transaction(async (tx) => {
      const store: ReferenceReleaseTransaction = {
        async find(releaseId): Promise<StoredReferenceRelease | null> {
          const result = await tx.execute(sql`
            select r.id as release_id, r.scope, r.content_hash as release_hash,
                   m.content_hash as catalog_hash, r.is_default
              from reference_releases r
              left join model_catalogs m on m.release_id = r.id
             where r.id = ${releaseId}
          `)
          const row = result.rows[0] as StoredRow | undefined
          return row === undefined
            ? null
            : {
                releaseId: row.release_id,
                scope: row.scope,
                releaseHash: row.release_hash,
                catalogHash: row.catalog_hash,
                isDefault: row.is_default,
              }
        },
        async insert(release: NewReferenceRelease, catalog: NewModelCatalog): Promise<boolean> {
          const inserted = await tx.execute(sql`
            insert into reference_releases
              (id, scope, organization_id, title, currency, price_as_of, verification, status,
               is_default, content, content_hash, loaded_by_source)
            values
              (${release.releaseId}, 'public', null, ${release.title}, ${release.currency},
               ${release.priceAsOf}, ${release.verification}, 'published', false,
               ${JSON.stringify(release.content)}::jsonb, ${release.contentHash},
               ${release.loadedBySource})
            on conflict (id) do nothing
            returning id
          `)
          if (inserted.rows.length === 0) {
            return false
          }
          await tx.execute(sql`
            insert into model_catalogs (release_id, content, content_hash)
            values (${catalog.releaseId}, ${JSON.stringify(catalog.content)}::jsonb,
                    ${catalog.contentHash})
          `)
          return true
        },
        async ensureInitialDefault(releaseId): Promise<boolean> {
          const result = await tx.execute(sql`
            insert into catalog_release_heads (scope_key,current_release_id,generation)
            select 'public',id,1 from reference_releases where id=${releaseId} and scope='public'
            on conflict (scope_key) do nothing
            returning current_release_id
          `)
          return result.rows.length === 1
        },
      }
      return work(store)
    })
  }
}
