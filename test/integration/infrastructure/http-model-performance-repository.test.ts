import { describe, expect, it, vi } from 'vitest'
import {
  HttpModelPerformanceRepository,
  modelPerformanceSnapshotPath,
} from '@/infrastructure/reference-data/http-model-performance-repository'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import legacy from '@/infrastructure/reference-data/model-benchmarks/2026-09-30-epoch.json'
import type { JsonFetcher } from '@/infrastructure/reference-data/http-reference-data'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

async function document(scope: ReferenceScope = { kind: 'public' }) {
  const { retrievedAt, request, ...source } = legacy.source
  const content = {
    schemaVersion: 2,
    source: {
      ...source,
      key: 'epoch',
      sourceId: '00000000-0000-4000-8000-000000000101',
      scope,
      parserVersion: 'fixture/1',
      rawHash: request.sha256,
    },
    metrics: legacy.metrics,
    models: [],
    excluded: [],
    sourceExclusions: [],
  }
  const contentHash = await new Sha256Hasher().sha256Hex(canonicalJson(content)),
    snapshotId = 'mperf-epoch-' + contentHash
  return {
    ...content,
    snapshotId,
    contentHash,
    source: { ...content.source, retrievedAt, request },
  }
}
const current = (snapshotId: string | null) => ({
  getCurrent: async () => ({
    priceReleaseId: 'same-price',
    benchmarkSnapshotId: 'benchmark',
    gpuPriceCatalogId: 'gpu',
    modelPerformanceSnapshotId: snapshotId,
  }),
})
const meta = (doc: Awaited<ReturnType<typeof document>>) => ({
  snapshotId: doc.snapshotId,
  scope: doc.source.scope,
  current: true,
  withdrawal: null,
})

describe('발행 모델 성능의 HTTP reader', () => {
  it('공개 원문은 재사용하고, 철회·현재 상태는 매번 조회한다', async () => {
    const doc = await document(),
      state = { ...meta(doc), withdrawal: null as { reason: string; withdrawnAt: string } | null }
    const fetch = vi.fn<JsonFetcher>(async (path) => ({
      status: 200,
      body: path.endsWith('/status') ? state : doc,
    }))
    const reader = new HttpModelPerformanceRepository(fetch, current(doc.snapshotId))
    expect((await reader.getSnapshot()).snapshotId).toBe(doc.snapshotId)
    state.current = false
    state.withdrawal = { reason: '평가 조건 확인', withdrawnAt: '2026-10-02T00:00:00Z' }
    expect((await reader.getSnapshot(doc.snapshotId)).source.withdrawal).toEqual(state.withdrawal)
    expect(
      fetch.mock.calls.filter(([path]) => path === modelPerformanceSnapshotPath(doc.snapshotId)),
    ).toHaveLength(1)
    expect(fetch.mock.calls.filter(([path]) => path.endsWith('/status'))).toHaveLength(2)
  })

  it('조직 원문을 공유 캐시에 보관하지 않고 권한이 회수되면 이전 성공 값을 반환하지 않는다', async () => {
    const doc = await document({
        kind: 'organization',
        organizationId: '00000000-0000-4000-8000-000000000201',
      }),
      state = { allowed: true }
    const fetch = vi.fn<JsonFetcher>(async (path) =>
      state.allowed
        ? { status: 200, body: path.endsWith('/status') ? meta(doc) : doc }
        : { status: 403, body: { code: 'FORBIDDEN' } },
    )
    const reader = new HttpModelPerformanceRepository(fetch, current(doc.snapshotId))
    await reader.getSnapshot(doc.snapshotId)
    await reader.getSnapshot(doc.snapshotId)
    expect(
      fetch.mock.calls.filter(([path]) => path === modelPerformanceSnapshotPath(doc.snapshotId)),
    ).toHaveLength(2)
    state.allowed = false
    await expect(reader.getSnapshot(doc.snapshotId)).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
  })

  it('현재 없음과 없는 지정 ID를 번들 최신값으로 바꾸지 않는다', async () => {
    const fetch = vi.fn<JsonFetcher>(async () => ({ status: 404, body: {} }))
    const reader = new HttpModelPerformanceRepository(fetch, current(null))
    await expect(reader.getSnapshot()).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
    expect(fetch).not.toHaveBeenCalled()
    await expect(reader.getSnapshot('mperf-epoch-' + 'a'.repeat(64))).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
  })

  it('현재 묶음이 가리킨 ID와 읽을 수 있는 성능 원문 ID가 다르면 대신 사용할 수 없다', async () => {
    const readable = await document()
    const advertisedId = 'mperf-epoch-' + 'a'.repeat(64)
    const fetch = vi.fn<JsonFetcher>(async (path) => ({
      status: 200,
      body: path.endsWith('/status') ? meta(readable) : readable,
    }))
    const reader = new HttpModelPerformanceRepository(fetch, current(advertisedId))
    await expect(reader.getSnapshot()).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      modelPerformanceSnapshotPath(advertisedId) + '/status',
    )
  })

  it('내용 해시·요청 ID·실제 scope가 다르면 파싱하거나 캐시하지 않는다', async () => {
    const doc = await document(),
      privateDoc = await document({
        kind: 'organization',
        organizationId: '00000000-0000-4000-8000-000000000201',
      })
    for (const [status, data] of [
      [meta(doc), { ...doc, source: { ...doc.source, title: '내용 변경' } }],
      [{ ...meta(doc), snapshotId: 'another' }, doc],
      [{ ...meta(privateDoc), scope: { kind: 'public' } }, privateDoc],
    ] as const) {
      const reader = new HttpModelPerformanceRepository(
        async (path) => ({ status: 200, body: path.endsWith('/status') ? status : data }),
        current(data.snapshotId),
      )
      await expect(reader.getSnapshot(data.snapshotId)).rejects.toMatchObject({
        code: 'REFERENCE_DATA_INVALID',
      })
    }
  })
})
