import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  readBundledModelPerformanceProjection,
  applyBundledModelPerformanceProjection,
} from '@/infrastructure/reference-data/bundled-model-performance-projection'
import {
  HttpModelPerformanceRepository,
  modelPerformanceSnapshotPath,
} from '@/infrastructure/reference-data/http-model-performance-repository'
import { PublishedModelPerformanceRepository } from '@/infrastructure/reference-data/published-model-performance-repository'
import type { ModelPerformancePublicationStore } from '@/application/platform/ports/model-performance-publications'
import type { CurrentDataRepository } from '@/application/ports/current-data-repository'
import document from '@/infrastructure/reference-data/model-benchmarks/2026-09-30-epoch.json'
import refreshed from '@/infrastructure/reference-data/model-benchmarks/2026-10-15-epoch.json'
import { LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-model-performance-documents'

const id = 'epoch-2026-09-30',
  hash = createHash('sha256').update(canonicalJson(document)).digest('hex')
const metadata = {
  sourceKey: 'epoch' as const,
  contentHash: hash,
  hashBasis: 'normalized_document/1' as const,
  originalRequestHash: document.source.request.sha256,
}
describe('원문을 보존한 trusted Epoch bundle 읽기 투영', () => {
  it('원 v1과 ZIP hash를 바꾸지 않고 별도 canonical document hash·알고리즘을 명시합니다', async () => {
    const original = canonicalJson(document),
      result = await readBundledModelPerformanceProjection(id)
    expect(result?.referenceProjection).toEqual(metadata)
    expect(result?.snapshot).toMatchObject({
      snapshotId: id,
      contentHash: hash,
      source: {
        key: 'epoch',
        scope: { kind: 'public' },
        license: 'CC BY 4.0',
        referenceProjection: {
          hashBasis: 'normalized_document/1',
          originalRequestHash: document.source.request.sha256,
        },
      },
    })
    expect(canonicalJson(document)).toBe(original)
    expect(hash).not.toBe(document.source.request.sha256)
  })
  it('알려지지 않은 v1 ID는 public으로 투영하지 않습니다', async () => {
    expect(await readBundledModelPerformanceProjection('epoch-2000-01-01')).toBeNull()
  })
  it('다른 body·조작 status·미확인 licence·조직 scope 주입을 거부합니다', async () => {
    const changed = { ...document, models: [] }
    for (const [body, status] of [
      [changed, metadata],
      [document, { ...metadata, contentHash: 'a'.repeat(64) }],
      [document, { ...metadata, originalRequestHash: 'a'.repeat(64) }],
      [{ ...document, source: { ...document.source, license: 'unconfirmed' } }, metadata],
      [
        {
          ...document,
          source: {
            ...document.source,
            scope: { kind: 'organization', organizationId: '11111111-1111-4111-8111-111111111111' },
          },
        },
        metadata,
      ],
    ] as const)
      await expect(applyBundledModelPerformanceProjection(id, body, status)).rejects.toMatchObject({
        code: 'REFERENCE_DATA_INVALID',
      })
  })
  it('Main HTTP와 PUBLIC 서버 reader가 같은 고정 투영 hash를 반환합니다', async () => {
    const path = modelPerformanceSnapshotPath(id)
    const fetch = vi.fn(async (url: string) =>
      url === path + '/status'
        ? {
            status: 200,
            body: {
              snapshotId: id,
              scope: { kind: 'public' },
              current: true,
              withdrawal: null,
              referenceProjection: metadata,
            },
          }
        : { status: 200, body: document },
    )
    const current = {
      getCurrent: vi.fn(async () => ({ modelPerformanceSnapshotId: id })),
    } as unknown as CurrentDataRepository
    const client = new HttpModelPerformanceRepository(fetch, current)
    const publications = {
      locate: vi.fn(async () => null),
    } as unknown as ModelPerformancePublicationStore
    const server = new PublishedModelPerformanceRepository(publications)
    const browser = await client.getSnapshot(id),
      publicSnapshot = await server.getSnapshot(id)
    expect(browser.contentHash).toBe(hash)
    expect(publicSnapshot.contentHash).toBe(hash)
    expect(browser.source.referenceProjection).toEqual(publicSnapshot.source.referenceProjection)
  })
})

describe('2026-10-15 Epoch bundle 갱신', () => {
  it('최신 ID는 새 스냅숏을 가리키고 이전 스냅숏도 같은 ID와 원문으로 계속 읽습니다', async () => {
    expect(LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID).toBe('epoch-2026-10-15')
    const older = await readBundledModelPerformanceProjection('epoch-2026-09-30')
    const newer = await readBundledModelPerformanceProjection('epoch-2026-10-15')
    expect(older?.snapshot.snapshotId).toBe('epoch-2026-09-30')
    expect(newer?.snapshot.snapshotId).toBe('epoch-2026-10-15')
    expect(older?.referenceProjection.originalRequestHash).toBe(document.source.request.sha256)
    expect(newer?.referenceProjection.originalRequestHash).toBe(refreshed.source.request.sha256)
    expect(older?.referenceProjection.contentHash).not.toBe(newer?.referenceProjection.contentHash)
  })
  it('새 스냅숏은 보존한 Epoch ZIP의 크기·해시·행 수와 조회일을 기록합니다', () => {
    expect(refreshed.source.retrievedAt).toBe('2026-10-15')
    expect(refreshed.source.request).toMatchObject({
      url: 'https://epoch.ai/data/benchmark_data.zip',
      status: 200,
      bytes: 2408606,
      sha256: '8424887f11ff5d5faec1bcec1be11d598313e506caf2453b8326ffcd19f02316',
      rows: { eci: 277, benchmarks: 2987 },
    })
    expect(refreshed.source.request.sha256).not.toBe(document.source.request.sha256)
  })
})
