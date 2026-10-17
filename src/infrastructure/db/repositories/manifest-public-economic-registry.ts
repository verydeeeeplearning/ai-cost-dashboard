import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceRequest,
  PublicEconomicCalculationInput,
  PublicEconomicSourceInventory,
} from '@/application/enterprise/ports/public-economic-references'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import { assertPublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import { PlatformError } from '@/application/platform/platform-errors'
import { DbPublishedManifestStore } from './published-manifest-store'
import type { PlatformDatabase } from './platform-database'

export class ManifestPublicEconomicRegistry implements PublicEconomicInputReader {
  private readonly manifests: DbPublishedManifestStore
  private availability: Promise<boolean> | null = null
  constructor(
    private readonly database: PlatformDatabase,
    private readonly legacy: PublicEconomicInputReader,
  ) {
    this.manifests = new DbPublishedManifestStore(database)
  }
  private available() {
    return (this.availability ??= this.manifests.available())
  }
  private async find(request: PublicEconomicReferenceRequest) {
    if (!(await this.available())) return null
    const row = (
      await this.database.execute(
        sql`select m.snapshot_id from published_data_manifests m where exists(select 1 from jsonb_array_elements(m.content->'assets') a where a->>'kind'='economic' and a->>'revisionId'=${request.revisionId} and a->'content'->'metadata'->>'itemId'=${request.itemId} and a->'content'->'metadata'->>'kind'=${request.kind}) order by m.created_at desc,m.snapshot_id desc limit 1`,
      )
    ).rows[0]
    if (!row) return null
    const manifest = await this.manifests.find(String(row.snapshot_id))
    const asset = manifest?.assets.find(
      (item) =>
        item.kind === 'economic' &&
        item.revisionId === request.revisionId &&
        (item.content as { metadata: PublicEconomicReferenceMetadata }).metadata.itemId ===
          request.itemId,
    )
    if (!asset) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.manifests.assertReadable(asset, new Date())
    const content = asset.content as {
      metadata: PublicEconomicReferenceMetadata
      input: PublicEconomicCalculationInput | null
    }
    assertPublicEconomicReferenceMetadata(content.metadata)
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== content.metadata.normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return content
  }
  async list(): Promise<readonly PublicEconomicSourceInventory[]> {
    const existing = await this.legacy.list()
    if (!(await this.available())) return existing
    const current = await this.manifests.current()
    if (!current) return existing
    return existing.map((row) => {
      const additions = current.assets.filter(
        (asset) =>
          asset.kind === 'economic' &&
          (asset.content as { metadata: PublicEconomicReferenceMetadata }).metadata.kind ===
            row.kind,
      )
      if (!additions.length)
        return {
          ...row,
          availability: 'not_captured' as const,
          revisions: [],
          limitations: [...row.limitations, '현재 발행 묶음에 검증된 개정이 없습니다.'],
        }
      const revisions: PublicEconomicSourceInventory['revisions'][number][] = []
      for (const asset of additions)
        if (!revisions.some((revision) => revision.revisionId === asset.revisionId))
          revisions.push({
            revisionId: asset.revisionId,
            itemCount: additions.filter((item) => item.revisionId === asset.revisionId).length,
            normalizedHash: (asset.content as { metadata: PublicEconomicReferenceMetadata })
              .metadata.normalizedHash,
          })
      return { ...row, availability: 'fixed_reference' as const, revisions }
    })
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!(await this.available())) return this.legacy.listFixedItems(request)
    const manifest = await this.manifests.current()
    const matches =
      manifest?.assets.filter(
        (asset) =>
          asset.kind === 'economic' &&
          asset.revisionId === request.revisionId &&
          (asset.content as { metadata: PublicEconomicReferenceMetadata }).metadata.kind ===
            request.kind,
      ) ?? []
    if (!matches.length) return this.legacy.listFixedItems(request)
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const items: PublicEconomicReferenceRequest[] = []
    for (const asset of matches) {
      await this.manifests.assertReadable(asset, new Date())
      const { metadata } = asset.content as { metadata: PublicEconomicReferenceMetadata }
      if (
        Object.entries(request.conditions).some(
          ([key, value]) => metadata.conditions[key] !== value,
        )
      )
        continue
      items.push({
        kind: metadata.kind,
        revisionId: metadata.revisionId,
        itemId: metadata.itemId,
        expectedNormalizedHash: metadata.normalizedHash,
      })
    }
    return items.slice(0, request.limit)
  }
  async readFixed(request: PublicEconomicReferenceRequest) {
    return (await this.find(request))?.metadata ?? this.legacy.readFixed(request)
  }
  async readInput(request: PublicEconomicReferenceRequest) {
    const found = await this.find(request)
    return found === null ? this.legacy.readInput(request) : structuredClone(found.input)
  }
}
