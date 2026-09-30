import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { selectHardwarePrice } from '@/domain/services/gpu-price-selection'
import {
  createBundledBenchmarkRepository,
  createBundledGpuPriceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import priceFile from '@/infrastructure/reference-data/gpu-prices/2026-09.json'
import { JsonGpuPriceCatalogRepository } from '@/infrastructure/reference-data/json-gpu-price-catalog-repository'

const rejectionOf = (promise: Promise<unknown>) => promise.catch((error: unknown) => error)
type PriceFile = typeof priceFile
type Entry = PriceFile['entries'][number]

const withEntries = (entries: readonly unknown[]) => ({ ...priceFile, entries })

describe('번들 GPU 가격 목록', () => {
  it('모든 항목에 출처와 기준일이 있고, 스냅숏의 하드웨어마다 공개 가격과 참고 추정가가 있다', async () => {
    // Act
    const [catalog, snapshot] = await Promise.all([
      createBundledGpuPriceRepository().getCatalog(),
      createBundledBenchmarkRepository().getSnapshot(),
    ])

    // Assert
    expect(catalog.catalogId).toBe('gpu-prices-2026-09')
    expect(catalog.entries).toHaveLength(84)
    expect(catalog.entries.filter(({ sourceRef, asOf }) => !sourceRef || !asOf)).toEqual([])
    for (const hardware of snapshot.hardware) {
      const entries = catalog.entries.filter(({ hardwareId }) => hardwareId === hardware.id)
      expect(entries.some(({ source }) => source === 'public_list')).toBe(true)
      const references = entries.filter(({ source }) => source === 'reference_estimate')
      expect(references.map(({ hourlyPerGpu }) => hourlyPerGpu.toString())).toEqual([
        hardware.referenceCostPerHour?.rental.toString(),
      ])
    }
  })

  it('조직 견적이 없으면, 공개 온디맨드 가격의 중앙값 항목을 사용한다', async () => {
    // Arrange
    const { entries } = await createBundledGpuPriceRepository().getCatalog()

    // Act
    const [b200, mi355x, a100] = ['b200', 'mi355x', 'a100'].map((hardwareId) =>
      selectHardwarePrice(entries, { hardwareId, allowReference: false }),
    )

    // Assert: B200 온디맨드 8개(6.69~14.2416)의 낮은 쪽 중앙값은 Nebius 7.15다.
    expect(b200).toMatchObject({ rule: 'public_median', entryId: 'nebius-b200-on-demand' })
    expect(b200?.price.hourlyPerGpu.toString()).toBe('7.15')
    expect(mi355x?.entryId).toBe('oracle-oci-mi355x-on-demand')
    expect(a100?.entryId).toBe('coreweave-a100-on-demand')
    expect(a100?.price.sourceRef).toBe('Infra TCO!Y51')
  })
})

describe('JsonGpuPriceCatalogRepository', () => {
  const first = priceFile.entries[0] as Entry
  const reference = priceFile.entries.find(({ source }) => source === 'reference_estimate') as Entry

  it.each<[string, unknown]>([
    ['같은 항목 ID가 두 번 있다', withEntries([first, first])],
    [
      '공개 가격에 요금 조건이 없다',
      withEntries([
        Object.fromEntries(Object.entries(first).filter(([key]) => key !== 'pricingCondition')),
      ]),
    ],
    [
      '참고 추정가에 요금 조건이 있다',
      withEntries([{ ...reference, pricingCondition: 'on_demand' }]),
    ],
    [
      '출처가 주소나 워크북 셀이 아니다',
      withEntries([{ ...first, sourceRef: '가격 페이지 참고' }]),
    ],
    ['GPU 시간당 가격이 0이다', withEntries([{ ...first, hourlyPerGpu: '0' }])],
    ['임대 단위가 정수가 아니다', withEntries([{ ...first, gpusPerUnit: '1.5' }])],
  ])('%s면 REFERENCE_DATA_INVALID 오류로 거부한다', async (_, document) => {
    // Act
    const error = await rejectionOf(
      new JsonGpuPriceCatalogRepository(async () => document).getCatalog(),
    )

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
  })

  it('파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부하고, 다음 요청에서 다시 불러온다', async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(priceFile)
    const repository = new JsonGpuPriceCatalogRepository(load)

    // Act
    const error = await rejectionOf(repository.getCatalog())
    const catalog = await repository.getCatalog()

    // Assert
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_UNAVAILABLE')
    expect(catalog.entries).toHaveLength(84)
  })
})
