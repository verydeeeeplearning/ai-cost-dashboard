import { describe, expect, it } from 'vitest'
import type { PublishedPriceReader } from '@/application/platform/ports/published-prices'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { selectHardwarePrice } from '@/domain/services/gpu-price-selection'
import { LATEST_GPU_PRICE_CATALOG_ID } from '@/infrastructure/reference-data/bundled-benchmarks'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import {
  gpuPriceCatalogPath,
  HttpGpuPriceCatalogRepository,
} from '@/infrastructure/reference-data/http-gpu-price-catalog-repository'
import { JsonGpuPriceCatalogRepository } from '@/infrastructure/reference-data/json-gpu-price-catalog-repository'
import {
  ReleaseGpuPriceCatalogs,
  releaseGpuPriceCatalogIdOf,
} from '@/infrastructure/reference-data/release-gpu-price-catalogs'

const RELEASE = 'pub-20260930-0123456789ab'
const CATALOG = `gpu-prices-release-${RELEASE}`

const awsH100: PriceRevision = {
  id: '00000000-0000-4000-8000-000000000501',
  scope: { kind: 'public' },
  logicalKey: 'aws_ec2:h100:gpu_hour@us-east-1:gpu8',
  modelId: 'h100',
  optionId: 'aws_ec2:p5.48xlarge',
  provider: 'AWS',
  channel: 'aws_ec2',
  region: 'us-east-1',
  dimension: 'gpu_hour',
  unitQuantity: '1',
  rate: '48',
  currency: 'USD',
  conditions: { billingPeriod: 'hour', gpusPerUnit: 8 },
  effectiveFrom: null,
  effectiveUntil: null,
  effectiveDateStatus: 'unknown',
  evidenceIds: ['00000000-0000-4000-8000-000000000701'],
  conversionFxRevisionId: null,
  market: { vendorChannel: 'direct', priceKind: 'list' },
  contentHash: 'a'.repeat(64),
}

function reader(
  current: string | null,
  prices: readonly PriceRevision[] = [awsH100],
): PublishedPriceReader & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    currentPublicReleaseId: async () => current,
    releasePrices: async (releaseId) => {
      calls.push(releaseId)
      return releaseId === RELEASE ? { publishedAt: '2026-09-30T01:00:00.000Z', prices } : null
    },
  }
}

describe('발행 릴리스의 GPU 가격 목록(2D 7-3)', () => {
  it('현재 공개 릴리스에 GPU 가격이 있으면 릴리스 목록 ID를, 없으면 번들 목록 ID를 반환한다', async () => {
    // Act
    const released = await new ReleaseGpuPriceCatalogs({
      reader: reader(RELEASE),
    }).latestCatalogId()
    const empty = await new ReleaseGpuPriceCatalogs({
      reader: reader(RELEASE, []),
    }).latestCatalogId()
    const none = await new ReleaseGpuPriceCatalogs({ reader: reader(null) }).latestCatalogId()

    // Assert
    expect(released).toBe(CATALOG)
    expect(empty).toBe(LATEST_GPU_PRICE_CATALOG_ID)
    expect(none).toBe(LATEST_GPU_PRICE_CATALOG_ID)
  })

  it('릴리스 목록 JSON은 번들 목록 스키마를 충족하고, 발행 공급업체의 공개 가격만 교체한다', async () => {
    // Arrange
    const catalogs = new ReleaseGpuPriceCatalogs({ reader: reader(RELEASE) })

    // Act
    const document = await catalogs.document(CATALOG)
    const catalog = await new JsonGpuPriceCatalogRepository(async () => document).getCatalog()

    // Assert
    expect(gpuPriceCatalogSchema.safeParse(document).success).toBe(true)
    expect(catalog.catalogId).toBe(CATALOG)
    const aws = catalog.entries.filter(({ provider }) => provider === 'AWS')
    // 발행 가격은 AWS 기본 묶음뿐이므로, 번들 AWS 아시아 가격은 유지한다(아시아 가격 2단계).
    expect(aws.map(({ id, hourlyPerGpu }) => `${id} ${hourlyPerGpu.toString()}`)).toEqual([
      'aws-a100-on-demand-asia 4.1170575',
      'aws-b300-on-demand-asia 26.1466875',
      'aws-h100-on-demand 6',
      'aws-h100-on-demand-asia 8.6',
      'aws-h200-on-demand-asia 9.89',
    ])
    expect(aws.find(({ id }) => id === 'aws-h100-on-demand')).toMatchObject({
      sourceRef: `price-revision:${awsH100.id}`,
      asOf: '2026-09-30',
      vendorType: 'csp',
      region: 'us-east-1',
    })
    expect(
      (document?.entries ?? []).find(({ id }) => id === 'aws-h100-on-demand-asia'),
    ).toMatchObject({ region: 'ap-northeast-1' })
    expect(catalog.entries.some(({ provider }) => provider === 'SemiAnalysis')).toBe(true)
    expect(catalog.entries.some(({ provider }) => provider === 'Lambda')).toBe(true)
    expect(
      selectHardwarePrice(catalog.entries, { hardwareId: 'h100', allowReference: false })?.rule,
    ).toBe('public_median')
  })

  it('번들 목록 ID, 형식이 다른 ID, GPU 가격이 없는 릴리스는 null이고, 같은 목록은 한 번만 조회한다', async () => {
    // Arrange
    const fake = reader(RELEASE, [])
    const catalogs = new ReleaseGpuPriceCatalogs({ reader: fake })

    // Act
    const results = [
      await catalogs.document(LATEST_GPU_PRICE_CATALOG_ID),
      await catalogs.document('gpu-prices-release-UPPER'),
      await catalogs.document(CATALOG),
      await catalogs.document(CATALOG),
    ]

    // Assert
    expect(results).toEqual([null, null, null, null])
    expect(fake.calls).toEqual([RELEASE])
    expect(releaseGpuPriceCatalogIdOf('x'.repeat(80))).toBeNull()
  })
})

describe('HTTP 배포의 GPU 가격 목록 저장소(2D 7-3)', () => {
  const current = (gpuPriceCatalogId: string) => ({
    getCurrent: async () => ({
      priceReleaseId: RELEASE,
      benchmarkSnapshotId: 'inferencex-2026-09-29',
      gpuPriceCatalogId,
      modelPerformanceSnapshotId: 'epoch-2026-09-30',
    }),
  })
  function fetcher(responses: Readonly<Record<string, { status: number; body: unknown }>>) {
    const paths: string[] = []
    return {
      paths,
      fetchJson: async (path: string) => {
        paths.push(path)
        return responses[path] ?? { status: 503, body: null }
      },
    }
  }

  it('현재 자료의 목록이 번들 목록이면 내려받지 않는다', async () => {
    // Arrange
    const { paths, fetchJson } = fetcher({})
    const repository = new HttpGpuPriceCatalogRepository(
      fetchJson,
      current(LATEST_GPU_PRICE_CATALOG_ID),
    )

    // Act
    const catalog = await repository.getCatalog()

    // Assert
    expect(catalog.catalogId).toBe(LATEST_GPU_PRICE_CATALOG_ID)
    expect(paths).toEqual([])
  })

  it('현재 자료의 목록이 릴리스 목록이면 한 번만 내려받는다', async () => {
    // Arrange
    const document = await new ReleaseGpuPriceCatalogs({ reader: reader(RELEASE) }).document(
      CATALOG,
    )
    const { paths, fetchJson } = fetcher({
      [gpuPriceCatalogPath(CATALOG)]: { status: 200, body: document },
    })
    const repository = new HttpGpuPriceCatalogRepository(fetchJson, current(CATALOG))

    // Act
    const first = await repository.getCatalog()
    const second = await repository.getCatalog()

    // Assert
    expect(first.catalogId).toBe(CATALOG)
    expect(second).toBe(first)
    expect(paths).toEqual([`/api/gpu-prices/${CATALOG}`])
  })

  it('현재 자료나 릴리스 목록을 읽지 못하면 번들 목록을 사용한다', async () => {
    // Arrange
    const { fetchJson } = fetcher({})
    const failing = {
      getCurrent: async () => {
        throw new Error('unavailable')
      },
    }

    // Act
    const missing = await new HttpGpuPriceCatalogRepository(
      fetchJson,
      current(CATALOG),
    ).getCatalog()
    const offline = await new HttpGpuPriceCatalogRepository(fetchJson, failing).getCatalog()

    // Assert
    expect(missing.catalogId).toBe(LATEST_GPU_PRICE_CATALOG_ID)
    expect(offline.catalogId).toBe(LATEST_GPU_PRICE_CATALOG_ID)
  })
})
