import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  ModelSourceHealthReader,
  ModelSourceHistoryRun,
} from '@/application/platform/ports/model-source-health'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import { PlatformError } from '@/application/platform/platform-errors'
import { DbModelCatalogRepository } from './db-model-catalog-repository'
import type { PlatformDatabase } from './platform-database'
import { utcDateOfSeconds } from '@/infrastructure/ingestion/units/source-units'

/** 완료·실패를 포함한 수집 이력과 모델을 처음 등록한 시점을 조회한다. */
export class DbModelSourceHealthReader implements ModelSourceHealthReader {
  constructor(private readonly database: PlatformDatabase) {}
  async read(source: CatalogSourceRecord, actorUserId: string) {
    const key = source.scope.kind === 'public' ? 'public' : 'org:' + source.scope.organizationId
    const head = await this.database.execute(
      sql`select current_release_id from catalog_release_heads where scope_key in ('public',${key}) order by case when scope_key=${key} then 0 else 1 end limit 1`,
    )
    const releaseId = (head.rows[0] as { current_release_id: string } | undefined)
      ?.current_release_id
    if (releaseId === undefined) throw new PlatformError('STORAGE_UNAVAILABLE')
    const context =
      source.scope.kind === 'public'
        ? { kind: 'public' as const }
        : {
            kind: 'organization' as const,
            organizationId: source.scope.organizationId,
            actorUserId,
          }
    const catalog = await new DbModelCatalogRepository(this.database, context).getCatalog(releaseId)
    const dates = await this.database
      .execute(sql`select model->>'id' as model_id,min(r.loaded_at) as registered_at
      from reference_releases r join model_catalogs c on c.release_id=r.id
      cross join lateral jsonb_array_elements(c.content->'models') model
      where r.scope_key in ('public',${key}) and r.status='published' group by model->>'id'`)
    // ponytail: 출처별 전체 이력을 집계한다. 이력이 늘어 조회 한도를 넘으면 최초 관측 집계와 최근 완전 실행 3건을 DB에서 나눈다.
    const result = await this.database
      .execute(sql`select r.id,r.status,r.cursor,r.last_error_code,r.finished_at,
      (select max(e.observed_at) from source_evidence e where e.run_id=r.id) as observed_at,
      (${source.kind === 'model' || source.kind === 'model_performance'} or exists(select 1 from staged_records listing join ingestion_runs original on original.id=listing.run_id where listing.source_id=r.source_id and original.parser_version=r.parser_version and listing.kind='model')) as has_model_listing,
      coalesce((select jsonb_agg(jsonb_build_object('kind',c.kind,'providerModelId',c.payload->>'providerModelId','channel',c.payload->>'channel','region',c.payload->>'region','modelId',c.payload->>'modelId','state',c.state,'observedAt',e.observed_at,'sourceUrl',e.source_url,'listingDeprecated',c.payload->>'listingDeprecated','sourceRef',c.payload->>'sourceRef','evaluatedAt',coalesce(c.payload->>'evaluatedAt',jsonb_path_query_first(c.payload,'$.scores[*].conditions.evaluated_at') #>> '{}',jsonb_path_query_first(c.payload,'$.scores[*].conditions.evaluation_date') #>> '{}')))
        from staged_records c join source_evidence e on e.id=c.evidence_id where c.run_id=r.id), '[]'::jsonb) as observations
      from ingestion_runs r where r.source_id=${source.id} and r.scope_key=${key} order by r.created_at desc,r.id desc`)
    const runs: ModelSourceHistoryRun[] = result.rows.map((value) => {
      const row = value as {
        id: string
        status: string
        cursor: string | null
        last_error_code: string | null
        finished_at: Date | string | null
        observed_at: Date | string | null
        has_model_listing: boolean
        observations: readonly (ModelSourceHistoryRun['observations'][number] & {
          sourceUrl: string | null
          listingDeprecated: string | null
          sourceRef: string | null
        })[]
      }
      return {
        id: row.id,
        status: row.status,
        cursor: row.cursor,
        lastErrorCode: row.last_error_code,
        finishedAt: row.finished_at === null ? null : new Date(row.finished_at).toISOString(),
        observedAt: row.observed_at === null ? null : new Date(row.observed_at).toISOString(),
        hasModelListing: row.has_model_listing,
        observations: row.observations.map(
          ({ listingDeprecated, sourceRef, sourceUrl, ...item }) => {
            const reviewedOfficial =
              source.connectorType === 'deepinfra-models' &&
              sourceUrl === 'https://api.deepinfra.com/models/list' &&
              item.kind === 'model' &&
              item.state === 'included' &&
              sourceRef?.startsWith('https://api.deepinfra.com/models/list#') === true
            const retirementAt = reviewedOfficial ? utcDateOfSeconds(listingDeprecated ?? '') : null
            return {
              ...item,
              observedAt: new Date(item.observedAt).toISOString(),
              retirementAt,
              retirementSourceRef: retirementAt === null ? null : sourceRef,
            }
          },
        ),
      }
    })
    return {
      catalog,
      runs,
      registeredAt: Object.fromEntries(
        dates.rows.map((value) => {
          const row = value as { model_id: string; registered_at: Date | string }
          return [row.model_id, new Date(row.registered_at).toISOString()]
        }),
      ),
    }
  }
}
