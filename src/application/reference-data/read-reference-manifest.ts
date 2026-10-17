import type { PublishedManifestStore } from './pipeline-ports'
import type { Clock } from '@/application/ports/clock'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PublishedDataAsset } from '@/domain/reference-data/published-data-manifest'

export class ReadReferenceManifest {
  constructor(
    private readonly store: PublishedManifestStore,
    private readonly clock: Clock,
  ) {}
  async execute(snapshotId?: string) {
    const head = await this.store.head()
    const manifest = snapshotId === undefined ? head.manifest : await this.store.find(snapshotId)
    const currentRights: Record<string, PublishedDataAsset['rights']> = Object.create(null)
    if (manifest === null)
      return {
        manifest: null,
        generation: head.generation,
        rightsCheckedAt: this.clock.now(),
        currentRights,
      }
    for (const asset of manifest.assets)
      currentRights[asset.key] = await this.store.assertReadable(asset, new Date(this.clock.now()))
    if (snapshotId !== undefined && manifest.snapshotId !== snapshotId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      manifest,
      generation: head.generation,
      rightsCheckedAt: this.clock.now(),
      currentRights,
    }
  }
}
