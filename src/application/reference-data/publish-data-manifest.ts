import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { PublishedManifestStore, PublicAssetReader } from './pipeline-ports'
import type { PublishedDataManifest } from '@/domain/reference-data/published-data-manifest'
import { PIPELINE_POLICY_VERSION } from '@/domain/reference-data/pipeline-policy'
import { PlatformError } from '@/application/platform/platform-errors'

export class PublishDataManifest {
  constructor(
    private readonly deps: {
      readonly store: PublishedManifestStore
      readonly reader: PublicAssetReader
      readonly ids: IdGenerator
      readonly hasher: Hasher
      readonly clock: Clock
    },
  ) {}
  async execute(): Promise<PublishedDataManifest> {
    const { manifest: current, generation } = await this.deps.store.head()
    const assets = [...(await this.deps.reader.read())]
      .map(
        (asset) =>
          current?.assets.find(
            (previous) =>
              previous.key === asset.key &&
              previous.revisionId === asset.revisionId &&
              previous.contentHash === asset.contentHash,
          ) ?? asset,
      )
      .sort((a, b) => a.key.localeCompare(b.key))
    for (const previous of current?.assets ?? []) {
      if (assets.some((asset) => asset.key === previous.key)) continue
      try {
        await this.deps.store.assertReadable(previous, new Date(this.deps.clock.now()))
        assets.push(previous)
      } catch (error) {
        if (!(
          error instanceof PlatformError &&
          ['FORBIDDEN', 'NOT_FOUND', 'EVIDENCE_ACCESS_REVOKED'].includes(error.code)
        ))
          throw error
      }
    }
    assets.sort((a, b) => a.key.localeCompare(b.key))
    if (assets.length === 0)
      throw new PlatformError('VALIDATION_FAILED', '발행할 공개 자료가 없습니다.')
    for (const asset of assets)
      await this.deps.store.assertReadable(asset, new Date(this.deps.clock.now()))
    if (
      current &&
      (await contentHash(current.assets, this.deps.hasher)) ===
        (await contentHash(assets, this.deps.hasher))
    )
      return current
    const body: Omit<PublishedDataManifest, 'contentHash'> = {
      schemaVersion: 1,
      snapshotId: this.deps.ids.next(),
      generation: generation + 1,
      previousSnapshotId: current?.snapshotId ?? null,
      createdAt: this.deps.clock.now(),
      policyVersion: PIPELINE_POLICY_VERSION,
      assets,
    }
    const manifest = { ...body, contentHash: await contentHash(body, this.deps.hasher) }
    if (!(await this.deps.store.publish(manifest, generation)))
      throw new PlatformError('VALIDATION_FAILED', 'PUBLICATION_CONFLICT')
    return manifest
  }
}
