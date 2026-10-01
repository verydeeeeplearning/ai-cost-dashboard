import { describe, expect, it } from 'vitest'
import { createContainer } from '@/infrastructure/config/container'
import {
  createBundledBenchmarkRepository,
  createBundledGpuPriceRepository,
  createBundledModelPerformanceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import {
  BundledCompanionData,
  HttpCurrentDataRepository,
} from '@/infrastructure/reference-data/current-data'
import type { JsonFetcher } from '@/infrastructure/reference-data/http-reference-data'

const BUNDLED = {
  benchmarkSnapshotId: 'inferencex-2026-09-29',
  gpuPriceCatalogId: 'gpu-prices-2026-10',
  modelPerformanceSnapshotId: 'epoch-2026-09-30',
}
const PUBLISHED = {
  priceReleaseId: 'pub-20261001-000000000001',
  ...BUNDLED,
}

const answering =
  (status: number, body: unknown): JsonFetcher =>
  async () => ({ status, body })

describe('현재 자료 묶음 어댑터(2D 6-1)', () => {
  it('번들 동반 자료는 번들 스냅숏과 GPU 가격 목록의 ID를 반환하고, ID 상수는 번들 파일의 ID와 같다', async () => {
    // Act
    const ids = await new BundledCompanionData().getCompanions()

    // Assert
    expect(ids).toEqual(BUNDLED)
    expect((await createBundledGpuPriceRepository().getCatalog()).catalogId).toBe(
      ids.gpuPriceCatalogId,
    )
    expect((await createBundledBenchmarkRepository().getSnapshot()).snapshotId).toBe(
      ids.benchmarkSnapshotId,
    )
    expect((await createBundledModelPerformanceRepository().getSnapshot()).snapshotId).toBe(
      ids.modelPerformanceSnapshotId,
    )
  })

  it('번들 방식 구성은 번들 기본 버전으로 현재 자료 묶음을 만든다', async () => {
    // Act
    const bundle = await createContainer().resolveCurrentDataBundle.execute()

    // Assert
    expect(bundle).toEqual({
      priceReleaseId: '2026-06-workbook',
      ...BUNDLED,
      exchangeRateRevisionId: 'release:2026-06-workbook',
      source: 'published',
      fallbackReason: null,
    })
  })

  it('HTTP 어댑터는 A2의 현재 자료 묶음 ID를 읽는다', async () => {
    // Arrange
    const paths: string[] = []
    const repository = new HttpCurrentDataRepository(async (path) => {
      paths.push(path)
      return { status: 200, body: { releaseId: PUBLISHED.priceReleaseId, data: PUBLISHED } }
    })

    // Act
    const ids = await repository.getCurrent()

    // Assert
    expect(ids).toEqual(PUBLISHED)
    expect(paths).toEqual(['/api/catalog/current'])
  })

  it('성능 현재 포인터의 명시적인 null은 번들 최신 성능으로 대체하지 않는다', async () => {
    const current = { ...PUBLISHED, modelPerformanceSnapshotId: null }
    const fetchJson = answering(200, { releaseId: current.priceReleaseId, data: current })
    expect(await new HttpCurrentDataRepository(fetchJson).getCurrent()).toEqual(current)
    expect(
      await createContainer({ catalogMode: 'http', fetchJson }).resolveCurrentDataBundle.execute(),
    ).toMatchObject({ modelPerformanceSnapshotId: null, source: 'published', fallbackReason: null })
  })

  it.each([
    ['조회 실패 상태', answering(503, { code: 'STORAGE_UNAVAILABLE' })],
    ['묶음이 없는 이전 응답', answering(200, { releaseId: PUBLISHED.priceReleaseId })],
    ['빈 ID', answering(200, { data: { ...PUBLISHED, gpuPriceCatalogId: '' } })],
    ['본문 없음', answering(200, null)],
  ])('%s는 REFERENCE_DATA_UNAVAILABLE로 거부한다', async (_, fetchJson) => {
    // Act and Assert
    await expect(new HttpCurrentDataRepository(fetchJson).getCurrent()).rejects.toMatchObject({
      code: 'REFERENCE_DATA_UNAVAILABLE',
    })
  })

  it('http 방식 구성은 A2를 읽지 못하면 번들 대체 버전과 사유를 반환한다', async () => {
    // Arrange
    const container = createContainer({
      catalogMode: 'http',
      fetchJson: async () => {
        throw new TypeError('Failed to fetch')
      },
    })

    // Act
    const bundle = await container.resolveCurrentDataBundle.execute()

    // Assert
    expect(bundle).toMatchObject({
      priceReleaseId: '2026-06-workbook',
      ...BUNDLED,
      source: 'fallback',
      fallbackReason: 'REFERENCE_DATA_UNAVAILABLE',
    })
  })
})
