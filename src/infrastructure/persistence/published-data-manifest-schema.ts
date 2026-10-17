import { publishedDataManifestSchema } from './published-data-contract-schema'
export * from './published-data-contract-schema'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { PublishedDataManifest } from '@/domain/reference-data/published-data-manifest'

export const referenceDataHash = (value: unknown) =>
  createHash('sha256').update(canonicalJson(value)).digest('hex')
export function parsePublishedDataManifest(input: unknown): PublishedDataManifest {
  const parsed = publishedDataManifestSchema.parse(input)
  const { contentHash, ...body } = parsed
  if (
    referenceDataHash(body) !== contentHash ||
    new Set(parsed.assets.map((asset) => asset.key)).size !== parsed.assets.length
  )
    throw new Error('MANIFEST_HASH_OR_DUPLICATE')
  for (const asset of parsed.assets) {
    if (referenceDataHash(asset.content) !== asset.contentHash)
      throw new Error('ASSET_HASH_MISMATCH')
    if (asset.kind === 'catalog') {
      const content = asset.content as {
        releaseId?: string
        releaseDocument?: { releaseId?: string }
        modelCatalogDocument?: { releaseId?: string }
        manifest?: unknown
        contentHashes?: Record<string, string>
        currentDataIds?: {
          priceReleaseId?: string
          benchmarkSnapshotId?: string
          gpuPriceCatalogId?: string
        }
        benchmarkDocument?: { snapshotId?: string } | null
        gpuDocument?: { catalogId?: string } | null
        modelAliases?: unknown
        modelRevisions?: unknown
      } | null
      if (
        !content ||
        [
          content.releaseId,
          content.releaseDocument?.releaseId,
          content.modelCatalogDocument?.releaseId,
          content.currentDataIds?.priceReleaseId,
        ].some((id) => id !== asset.revisionId) ||
        (content.benchmarkDocument &&
          content.benchmarkDocument.snapshotId !== content.currentDataIds?.benchmarkSnapshotId) ||
        (content.gpuDocument &&
          content.gpuDocument.catalogId !== content.currentDataIds?.gpuPriceCatalogId)
      )
        throw new Error('ASSET_REFERENCE_MISMATCH')
      for (const [key, value] of [
        ['release', content.releaseDocument],
        ['catalog', content.modelCatalogDocument],
        ['manifest', content.manifest],
        ['modelAliases', content.modelAliases],
        ['modelRevisions', content.modelRevisions],
      ] as const) {
        if (value !== undefined && referenceDataHash(value) !== content.contentHashes?.[key])
          throw new Error('ASSET_REFERENCE_HASH_MISMATCH')
      }
    }
  }
  return parsed
}
