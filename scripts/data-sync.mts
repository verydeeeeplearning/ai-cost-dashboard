import { mkdir, open, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import {
  parsePublishedDataManifest,
  referenceDataHash,
} from '../src/infrastructure/persistence/published-data-manifest-schema'
import { publishedDataAssetSchema } from '../src/infrastructure/persistence/published-data-contract-schema'

export async function syncReferenceData(options: {
  readonly root?: string
  readonly baseUrl?: string
  readonly fetcher?: typeof fetch
  readonly now?: string
  readonly daily?: boolean
}) {
  const root = resolve(options.root ?? '.data/reference-data')
  const now = options.now ?? new Date().toISOString()
  await mkdir(root, { recursive: true })
  const statusPath = join(root, 'status.json')
  if (options.daily) {
    const last = await readFile(statusPath, 'utf8')
      .then((text) => JSON.parse(text) as { checkedAt: string })
      .catch(() => null)
    if (last?.checkedAt.slice(0, 10) === now.slice(0, 10))
      return { status: 'already_checked' as const }
  }
  const lockPath = join(root, 'sync.lock')
  let lock
  try {
    lock = await open(lockPath, 'wx')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const owner = await readFile(lockPath, 'utf8')
      .then((text) => JSON.parse(text) as { pid: number; at: string })
      .catch(() => null)
    let alive = true
    if (owner && Date.parse(now) - Date.parse(owner.at) > 300_000) {
      try {
        process.kill(owner.pid, 0)
      } catch {
        alive = false
      }
      if (!alive) {
        await unlink(lockPath)
        lock = await open(lockPath, 'wx')
      }
    }
    if (!lock) return { status: 'in_progress' as const }
  }
  await lock.writeFile(JSON.stringify({ pid: process.pid, at: now }))
  const previousStatus = await readFile(statusPath, 'utf8')
    .then(
      (text) =>
        JSON.parse(text) as {
          restricted?: boolean
          deniedAssets?: string[]
          knownAssets?: string[]
          restrictUnknownAssets?: boolean
        },
    )
    .catch(() => null)
  const deniedAssets = new Set<string>(
    Array.isArray(previousStatus?.deniedAssets)
      ? previousStatus.deniedAssets.filter((key) => typeof key === 'string' && key.startsWith('['))
      : [],
  )
  const knownAssets = new Set<string>(
    Array.isArray(previousStatus?.knownAssets)
      ? previousStatus.knownAssets.filter((key) => typeof key === 'string')
      : [],
  )
  let restrictUnknownAssets =
    previousStatus?.restrictUnknownAssets === true ||
    previousStatus?.restricted === true ||
    (Array.isArray(previousStatus?.deniedAssets) &&
      previousStatus.deniedAssets.some((key) => typeof key === 'string' && !key.startsWith('[')))
  const identity = (asset: { sourceKey: string; key: string }) =>
    JSON.stringify([asset.sourceKey, asset.key])
  const status = async (value: Record<string, unknown>) => {
    const temp = join(root, `status-${randomUUID()}.tmp`)
    await writeFile(
      temp,
      JSON.stringify({
        ...value,
        deniedAssets: [...deniedAssets],
        knownAssets: [...knownAssets],
        restrictUnknownAssets,
        checkedAt: now,
      }) + '\n',
    )
    await rename(temp, statusPath)
  }
  try {
    if (!options.baseUrl) {
      await status({
        status: 'unconfigured',
        offline: true,
        restricted: previousStatus?.restricted ?? false,
      })
      return { status: 'unconfigured' as const }
    }
    const url = new URL(options.baseUrl)
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
      throw new Error('SYNC_URL_INVALID')
    const fetcher = options.fetcher ?? fetch
    const get = async (path: string) => {
      const response = await fetcher(new URL(path, url), {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      })
      if ([401, 403, 410].includes(response.status)) throw new Error('SYNC_RIGHTS_RESTRICTED')
      if (!response.ok || !response.body) throw new Error('SYNC_HTTP_ERROR')
      const reader = response.body.getReader()
      const parts: Uint8Array[] = []
      let size = 0
      for (;;) {
        const value = await reader.read()
        if (value.done) break
        size += value.value.byteLength
        if (size > 32 * 1024 * 1024) {
          await reader.cancel()
          throw new Error('SYNC_SIZE_LIMIT')
        }
        parts.push(value.value)
      }
      const result = JSON.parse(Buffer.concat(parts).toString('utf8')) as { data?: unknown }
      return (result.data ?? result) as {
        manifest?: unknown
        rightsCheckedAt?: string
        generation?: number
        currentRights?: Record<string, unknown>
      }
    }
    const current = await get('/api/reference-data/current')
    const selected = parsePublishedDataManifest(current.manifest)
    const response = await get(`/api/reference-data/snapshots/${selected.snapshotId}`)
    const manifest = parsePublishedDataManifest(response.manifest)
    if (
      selected.contentHash !== manifest.contentHash ||
      manifest.snapshotId !== selected.snapshotId
    )
      throw new Error('SYNC_REFERENCE_MISMATCH')
    const checkedAt = response.rightsCheckedAt
    if (
      !checkedAt ||
      !Number.isFinite(Date.parse(checkedAt)) ||
      Math.abs(Date.parse(now) - Date.parse(checkedAt)) > 300_000 ||
      !response.currentRights ||
      typeof response.currentRights !== 'object'
    )
      throw new Error('SYNC_RIGHTS_CHECK_REQUIRED')
    const generation = current.generation ?? manifest.generation
    if (!Number.isSafeInteger(generation) || generation < manifest.generation)
      throw new Error('SYNC_REFERENCE_MISMATCH')
    const checkedAssets = manifest.assets.map((asset) => {
      if (!Object.hasOwn(response.currentRights!, asset.key))
        throw new Error('SYNC_RIGHTS_CHECK_REQUIRED')
      return {
        ...asset,
        rights: publishedDataAssetSchema.shape.rights.parse(response.currentRights![asset.key]),
      }
    })
    const assets = checkedAssets.filter(
      (asset) =>
        asset.rights.redistribute &&
        asset.rights.offline &&
        !asset.rights.requiresCurrentCheck &&
        asset.rights.store &&
        asset.rights.publish &&
        asset.rights.evidence !== null &&
        asset.rights.checkedAt !== null &&
        Date.parse(asset.rights.checkedAt) <= Date.parse(now) &&
        (asset.rights.validUntil === null || Date.parse(asset.rights.validUntil) > Date.parse(now)),
    )
    const allowedKeys = new Set(assets.map(identity))
    for (const asset of checkedAssets) {
      const key = identity(asset)
      knownAssets.add(key)
      if (allowedKeys.has(key)) deniedAssets.delete(key)
      else deniedAssets.add(key)
    }
    if (!assets.length) throw new Error('SYNC_RIGHTS_RESTRICTED')
    const body = {
      schemaVersion: 1 as const,
      snapshotId: manifest.snapshotId,
      generation,
      upstreamManifestHash: manifest.contentHash,
      syncedAt: now,
      rightsCheckedAt: checkedAt,
      assets,
    }
    const bundle = { ...body, contentHash: referenceDataHash(body) }
    const staging = join(root, 'staging', randomUUID())
    await mkdir(staging, { recursive: true })
    const content = JSON.stringify(bundle) + '\n'
    await writeFile(join(staging, 'bundle.json'), content, { flag: 'wx' })
    const verified = JSON.parse(
      await readFile(join(staging, 'bundle.json'), 'utf8'),
    ) as typeof bundle
    const { contentHash, ...verifiedBody } = verified
    if (referenceDataHash(verifiedBody) !== contentHash) throw new Error('SYNC_DISK_HASH_MISMATCH')
    await mkdir(join(root, 'snapshots'), { recursive: true })
    // 재동기화해도 과거 파일을 덮어쓰지 않도록 내용 해시를 경로에 포함합니다.
    const directory = `${bundle.snapshotId}-${bundle.contentHash}`
    const target = join(root, 'snapshots', directory)
    try {
      await rename(staging, target)
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? ''))
        throw error
      if ((await readFile(join(target, 'bundle.json'), 'utf8')) !== content)
        throw new Error('SYNC_SNAPSHOT_CONFLICT')
    }
    const pointer = {
      snapshotId: bundle.snapshotId,
      generation: bundle.generation,
      directory,
      contentHash: bundle.contentHash,
    }
    const temp = join(root, `current-${randomUUID()}.tmp`)
    await writeFile(temp, JSON.stringify(pointer) + '\n', { flag: 'wx' })
    await rename(temp, join(root, 'current.json'))
    await status({
      status: 'synced',
      offline: false,
      restricted: false,
      snapshotId: bundle.snapshotId,
      excludedAssetCount: manifest.assets.length - assets.length,
    })
    return {
      status: 'synced' as const,
      snapshotId: bundle.snapshotId,
      contentHash: bundle.contentHash,
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'SYNC_RIGHTS_RESTRICTED') {
      restrictUnknownAssets = true
      for (const key of knownAssets) deniedAssets.add(key)
    }
    const restricted =
      previousStatus?.restricted === true ||
      (error instanceof Error && error.message === 'SYNC_RIGHTS_RESTRICTED')
    await status({
      status: 'offline',
      offline: true,
      restricted,
      reason:
        error instanceof Error && /^[A-Z_]+$/.test(error.message)
          ? error.message
          : 'SYNC_UNAVAILABLE',
    })
    return { status: 'offline' as const, restricted }
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const urlIndex = args.indexOf('--url')
  const result = await syncReferenceData({
    baseUrl: urlIndex >= 0 ? args[urlIndex + 1] : process.env.REFERENCE_DATA_SYNC_URL,
    daily: args.includes('--daily'),
  })
  console.log(JSON.stringify({ event: 'reference_data_sync', ...result }))
  if (result.status === 'offline' && !args.includes('--optional')) process.exitCode = 1
}
