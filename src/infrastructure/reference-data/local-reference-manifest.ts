import 'server-only'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import {
  publishedDataAssetSchema,
  parsePublishedDataManifest,
  referenceDataHash,
} from '@/infrastructure/persistence/published-data-manifest-schema'
import { PlatformError } from '@/application/platform/platform-errors'

const pointerSchema = z.object({
  snapshotId: z.uuid(),
  generation: z.number().int().positive(),
  directory: z.string().regex(/^[0-9a-f-]{36}-[0-9a-f]{64}$/),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
})
const bundleSchema = z.strictObject({
  schemaVersion: z.literal(1),
  snapshotId: z.uuid(),
  generation: z.number().int().positive(),
  upstreamManifestHash: z.string().regex(/^[0-9a-f]{64}$/),
  syncedAt: z.iso.datetime({ offset: true }),
  rightsCheckedAt: z.iso.datetime({ offset: true }),
  assets: z.array(publishedDataAssetSchema).min(1),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
})
export async function readLocalReferenceManifest(
  snapshotId?: string,
  root = resolve('.data/reference-data'),
) {
  if (process.env.VERCEL) return null
  const pointer = await readFile(join(root, 'current.json'), 'utf8')
    .then((text) => pointerSchema.parse(JSON.parse(text)))
    .catch(() => null)
  if (!pointer) return null
  let directory = pointer.directory
  if (snapshotId && snapshotId !== pointer.snapshotId) {
    if (!z.uuid().safeParse(snapshotId).success) throw new PlatformError('NOT_FOUND')
    const entries = await readdir(join(root, 'snapshots'))
    const found = entries.find(
      (entry) => entry.startsWith(`${snapshotId}-`) && /^[0-9a-f-]{36}-[0-9a-f]{64}$/.test(entry),
    )
    if (!found) return null
    directory = found
  }
  const bundle = bundleSchema.parse(
    JSON.parse(await readFile(join(root, 'snapshots', directory, 'bundle.json'), 'utf8')),
  )
  const { contentHash, ...payload } = bundle
  if (
    referenceDataHash(payload) !== contentHash ||
    (directory === pointer.directory && pointer.contentHash !== contentHash)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const now = new Date().toISOString()
  for (const asset of bundle.assets)
    if (
      !asset.rights.offline ||
      asset.rights.requiresCurrentCheck ||
      !asset.rights.redistribute ||
      (asset.rights.validUntil !== null && Date.parse(asset.rights.validUntil) <= Date.parse(now))
    )
      throw new PlatformError('FORBIDDEN')
  const body = {
    schemaVersion: 1 as const,
    snapshotId: bundle.snapshotId,
    generation: bundle.generation,
    previousSnapshotId: null,
    createdAt: bundle.syncedAt,
    policyVersion: `public-sync/1:${bundle.upstreamManifestHash}`,
    assets: bundle.assets,
  }
  const manifest = parsePublishedDataManifest({ ...body, contentHash: referenceDataHash(body) })
  const status = await readFile(join(root, 'status.json'), 'utf8')
    .then(
      (text) =>
        JSON.parse(text) as {
          offline?: boolean
          checkedAt?: string
          restricted?: boolean
          deniedAssets?: string[]
          knownAssets?: string[]
          restrictUnknownAssets?: boolean
        },
    )
    .catch(() => null)
  if (
    status?.restricted ||
    (Array.isArray(status?.deniedAssets) &&
      manifest.assets.some(
        (asset) =>
          status.deniedAssets!.includes(asset.key) ||
          status.deniedAssets!.includes(JSON.stringify([asset.sourceKey, asset.key])),
      )) ||
    (status?.restrictUnknownAssets === true &&
      manifest.assets.some(
        (asset) => !status.knownAssets?.includes(JSON.stringify([asset.sourceKey, asset.key])),
      ))
  )
    throw new PlatformError(
      'FORBIDDEN',
      '공개 서버가 자료 이용을 제한했습니다. 권리를 다시 확인해야 합니다.',
    )
  return {
    manifest,
    generation: pointer.generation,
    rightsCheckedAt: bundle.rightsCheckedAt,
    currentRights: Object.fromEntries(bundle.assets.map((asset) => [asset.key, asset.rights])),
    offline: status?.offline ?? true,
    lastCheckedAt: status?.checkedAt ?? null,
    syncedAt: bundle.syncedAt,
  }
}
