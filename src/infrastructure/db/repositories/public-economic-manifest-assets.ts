import 'server-only'
import type { PublishedDataAsset } from '@/domain/reference-data/published-data-manifest'
import {
  pipelineRightsAllowed,
  PIPELINE_POLICY_VERSION,
} from '@/domain/reference-data/pipeline-policy'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { referenceDataHash } from '@/infrastructure/persistence/published-data-manifest-schema'
import { DrizzlePublishedPublicEconomicBindingReader } from './published-public-economic-binding-reader'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { DbPipelineStateStore } from './pipeline-state-store'
import type { PlatformDatabase } from './platform-database'
import { PlatformError } from '@/application/platform/platform-errors'

/** 기존 출처별 검증기가 해석한 고정 자료만 묶습니다. 새 PDF·요율 판본은 자동 추정하지 않습니다. */
export async function publicEconomicManifestAssets(
  db: PlatformDatabase,
): Promise<readonly PublishedDataAsset[]> {
  const registry = new PublishedPublicEconomicRegistry(
    new DrizzlePublishedPublicEconomicBindingReader(db),
  )
  const inventory = await registry.list()
  const evidence = new DrizzleEnterpriseEvidenceRepository(db)
  const store = new DbPipelineStateStore(db)
  const now = new Date().toISOString()
  const assets: PublishedDataAsset[] = []
  for (const row of inventory.filter((item) =>
    [
      'labor_statistics',
      'korean_electricity',
      'macro_series',
      'api_price',
      'exchange_rate',
    ].includes(item.kind),
  )) {
    const sourceKey = `economic:${row.kind}`
    const policy = await store.policy(sourceKey)
    if (!policy || !pipelineRightsAllowed(policy, now)) continue
    for (const revision of row.revisions) {
      if (revision.itemCount > 200) continue
      const refs = await registry.listFixedItems({
        kind: row.kind,
        revisionId: revision.revisionId,
        conditions: {},
        limit: 201,
      })
      if (refs.length !== revision.itemCount) continue
      for (const ref of refs) {
        const metadata = await registry.readFixed(ref)
        if (!metadata?.sourceRevisionId || !metadata.timestamps.retrievedAt) continue
        try {
          const rights = await evidence.requireCurrentRights(
            { scope: 'public' },
            metadata.sourceRevisionId,
            ['read', 'store', 'process', 'external_report'],
            now,
          )
          const input = await registry.readInput(ref)
          const content = { metadata, input }
          assets.push({
            key: `economic:${row.kind}:${ref.revisionId}:${ref.itemId}`,
            kind: 'economic',
            sourceKey,
            revisionId: ref.revisionId,
            content,
            contentHash: referenceDataHash(content),
            runId: null,
            evidenceHashes: metadata.rawBytesHash ? [metadata.rawBytesHash] : [],
            validationPolicy: `${PIPELINE_POLICY_VERSION}:${metadata.parserVersion}`,
            rights: {
              ...policy.rights,
              redistribute:
                policy.rights.redistribute && rights.permissions.redistribute === 'allowed',
            },
            times: {
              announcedAt: metadata.timestamps.publishedAt,
              observationStart: metadata.sourcePeriod?.start ?? metadata.timestamps.observedAt,
              observationEnd: metadata.sourcePeriod?.end ?? metadata.timestamps.observedAt,
              effectiveFrom: metadata.effectivePeriod?.start ?? null,
              effectiveUntil: metadata.effectivePeriod?.end ?? null,
              collectedAt: metadata.timestamps.retrievedAt,
              verifiedAt: now,
              publishedAt: now,
            },
          })
        } catch (error) {
          if (!(error instanceof PlatformError)) throw error
        }
      }
    }
  }
  return assets
}
