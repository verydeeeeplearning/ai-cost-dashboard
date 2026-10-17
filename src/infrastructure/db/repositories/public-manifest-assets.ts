import 'server-only'
import { sql } from 'drizzle-orm'
import type { PublicAssetReader } from '@/application/reference-data/pipeline-ports'
import type { PublishedDataAsset } from '@/domain/reference-data/published-data-manifest'
import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import {
  pipelineRightsAllowed,
  PIPELINE_POLICY_VERSION,
} from '@/domain/reference-data/pipeline-policy'
import { referenceDataHash } from '@/infrastructure/persistence/published-data-manifest-schema'
import { DbPipelineStateStore } from './pipeline-state-store'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'
import { DrizzleModelPerformancePublicationStore } from './model-performance-publication-store'
import { modelPerformanceDocumentOf } from '@/infrastructure/reference-data/published-model-performance-repository'
import type { PlatformDatabase } from './platform-database'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  ReleaseBenchmarkRepository,
  releaseSnapshotIdOf,
} from '@/infrastructure/reference-data/release-benchmark-snapshots'
import {
  ReleaseGpuPriceCatalogs,
  releaseGpuPriceCatalogIdOf,
} from '@/infrastructure/reference-data/release-gpu-price-catalogs'
import { DbPublishedBenchmarkReader } from './published-benchmark-reader'
import { DbPublishedPriceReader } from './published-price-reader'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import {
  LATEST_BENCHMARK_SNAPSHOT_ID,
  LATEST_GPU_PRICE_CATALOG_ID,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { publicEconomicManifestAssets } from './public-economic-manifest-assets'

export async function catalogRights(
  db: PlatformDatabase,
  releaseId: string,
  now: string,
): Promise<SourcePipelinePolicy['rights']> {
  const rows = await db.execute(
    sql`select distinct s.connector_type from catalog_release_items i join reference_revision_evidence e on e.revision_id=i.revision_id join source_evidence se on se.id=e.evidence_id join catalog_sources s on s.id=se.source_id where i.release_id=${releaseId} and i.scope_key='public' union select 'catalog:seed' where exists(select 1 from catalog_release_items i where i.release_id=${releaseId} and not exists(select 1 from reference_revision_evidence e where e.revision_id=i.revision_id))`,
  )
  const keys = rows.rows.length
    ? rows.rows.map((row) => String(row.connector_type))
    : ['catalog:seed']
  const policies = await Promise.all(keys.map((key) => new DbPipelineStateStore(db).policy(key)))
  if (policies.some((policy) => policy === null || !pipelineRightsAllowed(policy, now)))
    throw new PlatformError('FORBIDDEN', '묶음의 모든 출처 이용 조건을 확인해야 합니다.')
  const rights = policies.map((policy) => policy!.rights)
  const until = rights
    .flatMap((entry) => (entry.validUntil === null ? [] : [entry.validUntil]))
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  return {
    store: true,
    publish: true,
    redistribute: rights.every((entry) => entry.redistribute),
    offline: rights.every((entry) => entry.offline),
    requiresCurrentCheck: rights.some((entry) => entry.requiresCurrentCheck),
    checkedAt: rights
      .map((entry) => entry.checkedAt!)
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0]!,
    evidence: rights.map((entry) => entry.evidence).join('\n'),
    validUntil: until[0] ?? null,
  }
}

const iso = (value: unknown) => new Date(String(value)).toISOString()
function times(
  collectedAt: string,
  verifiedAt: string,
  publishedAt: string,
  observed: string | null = null,
): PublishedDataAsset['times'] {
  return {
    announcedAt: null,
    observationStart: observed,
    observationEnd: observed,
    effectiveFrom: null,
    effectiveUntil: null,
    collectedAt,
    verifiedAt,
    publishedAt,
  }
}
export class DbPublicManifestAssets implements PublicAssetReader {
  constructor(private readonly database: PlatformDatabase) {}
  async descendsFrom(releaseId: string, ancestorId: string): Promise<boolean> {
    const result = await this.database.execute(
      sql`with recursive chain(id,depth) as (select ${releaseId}::text,0 union all select s.base_release_id,chain.depth+1 from chain join catalog_release_manifests m on m.release_id=chain.id and m.scope_key='public' join catalog_change_set_revisions r on r.id=m.change_set_revision_id join catalog_change_sets s on s.id=r.change_set_id and s.scope_key='public' where s.base_release_id is not null and chain.depth<128) select 1 from chain where id=${ancestorId} limit 1`,
    )
    return result.rows.length === 1
  }
  async read(): Promise<readonly PublishedDataAsset[]> {
    const assets: PublishedDataAsset[] = []
    const db = this.database
    const store = new DbPipelineStateStore(db)
    const now = new Date().toISOString()
    const head = (
      await db.execute(
        sql`select r.id,r.loaded_at,coalesce(m.published_at,r.loaded_at) as published_at from catalog_release_heads h join reference_releases r on r.id=h.current_release_id left join catalog_release_manifests m on m.release_id=r.id where h.scope_key='public' and not exists(select 1 from catalog_release_withdrawals w where w.release_id=r.id)`,
      )
    ).rows[0]
    if (head) {
      try {
        const rights = await catalogRights(db, String(head.id), now)
        const repository = new DbCatalogPublicationRepository(db, { kind: 'public' })
        const benchmarkId = releaseSnapshotIdOf(String(head.id))
        const gpuId = releaseGpuPriceCatalogIdOf(String(head.id))
        const benchmarks = new ReleaseBenchmarkRepository({
          reader: new DbPublishedBenchmarkReader(db),
          hasher: new NodeSha256Hasher(),
        })
        const gpu = new ReleaseGpuPriceCatalogs({ reader: new DbPublishedPriceReader(db) })
        const [benchmarkDocument, gpuDocument, priceObservations] = await Promise.all([
          benchmarkId ? benchmarks.document(benchmarkId) : null,
          gpuId ? gpu.document(gpuId) : null,
          repository.readPriceObservations(String(head.id)),
        ])
        const content = {
          releaseId: String(head.id),
          ...(await repository.readData(String(head.id))),
          benchmarkDocument,
          gpuDocument,
          priceObservations,
          currentDataIds: {
            priceReleaseId: String(head.id),
            benchmarkSnapshotId: benchmarkDocument?.snapshotId ?? LATEST_BENCHMARK_SNAPSHOT_ID,
            gpuPriceCatalogId: gpuDocument?.catalogId ?? LATEST_GPU_PRICE_CATALOG_ID,
            modelPerformanceSnapshotId: null,
          },
        }
        const evidence = await db.execute(
          sql`select distinct se.raw_hash,se.run_id,se.observed_at from catalog_release_items i join reference_revision_evidence e on e.revision_id=i.revision_id join source_evidence se on se.id=e.evidence_id where i.release_id=${head.id} order by se.observed_at desc`,
        )
        assets.push({
          key: 'catalog',
          kind: 'catalog',
          sourceKey: 'catalog',
          revisionId: String(head.id),
          contentHash: referenceDataHash(content),
          content,
          evidenceHashes: evidence.rows.map((row) => String(row.raw_hash)),
          runId: evidence.rows[0] ? String(evidence.rows[0].run_id) : null,
          validationPolicy: PIPELINE_POLICY_VERSION,
          rights,
          times: times(
            evidence.rows[0] ? iso(evidence.rows[0].observed_at) : iso(head.loaded_at),
            iso(head.published_at),
            iso(head.published_at),
          ),
        })
      } catch (error) {
        if (!(error instanceof PlatformError && error.code === 'FORBIDDEN')) throw error
      }
    }
    const publications = new DrizzleModelPerformancePublicationStore(db)
    for (const head of await publications.currentHeads({ kind: 'public' })) {
      if (!head.publicationId) continue
      const policy = await store.policy(head.connectorType)
      if (!policy || !pipelineRightsAllowed(policy, now)) continue
      const publication = await publications.find({ kind: 'public' }, head.publicationId)
      if (!publication || publication.withdrawal) continue
      const content = modelPerformanceDocumentOf(publication)
      assets.push({
        key: `performance:${head.connectorType}`,
        kind: 'model_performance',
        sourceKey: head.connectorType,
        revisionId: publication.snapshotId,
        contentHash: referenceDataHash(content),
        content,
        runId: publication.runId,
        evidenceHashes: [],
        validationPolicy: publication.validationHash,
        rights: policy.rights,
        times: times(
          publication.publishedAt.toISOString(),
          publication.publishedAt.toISOString(),
          publication.publishedAt.toISOString(),
        ),
      })
    }
    const fx = await db.execute(
      sql`select distinct on (r.logical_key) r.id,r.payload,r.content_hash,r.created_at,s.connector_type,e.run_id,e.raw_hash,e.observed_at,p.payload->>'verifiedAt' as verified_at,p.payload->>'publishedAt' as published_at from reference_revisions r join reference_revision_evidence l on l.revision_id=r.id join source_evidence e on e.id=l.evidence_id join catalog_sources s on s.id=e.source_id join pipeline_executions p on p.run_id=e.run_id where r.scope_key='public' and r.kind='fx' and p.stage in ('manifest','complete') and p.status<>'held' order by r.logical_key,r.payload->>'asOf' desc,r.created_at desc`,
    )
    for (const row of fx.rows) {
      const policy = await store.policy(String(row.connector_type))
      if (!policy || !pipelineRightsAllowed(policy, now)) continue
      const payload = row.payload as Record<string, unknown>
      assets.push({
        key: `fx:${payload.from}:${payload.to}`,
        kind: 'fx',
        sourceKey: String(row.connector_type),
        revisionId: String(row.id),
        content: payload,
        contentHash: referenceDataHash(payload),
        runId: String(row.run_id),
        evidenceHashes: [String(row.raw_hash)],
        validationPolicy: PIPELINE_POLICY_VERSION,
        rights: policy.rights,
        times: times(
          iso(row.observed_at),
          iso(row.verified_at ?? row.created_at),
          iso(row.published_at ?? row.created_at),
          String(payload.asOf),
        ),
      })
    }
    assets.push(...(await publicEconomicManifestAssets(db)))
    return assets
  }
}
