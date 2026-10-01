import { describe, expect, it } from 'vitest'
import {
  gpuPriceEntriesOf,
  mergeReleaseGpuPrices,
} from '@/application/reference-data/release-gpu-prices'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { GpuPriceEntry } from '@/domain/services/gpu-price-selection'
import { Decimal } from '@/domain/value-objects/decimal'

const TODAY = '2026-10-01'

function revision(overrides: Partial<PriceRevision> = {}): PriceRevision {
  return {
    id: 'rev-1',
    scope: { kind: 'public' },
    logicalKey: 'aws_ec2:h100:gpu_hour@us-east-1',
    modelId: 'h100',
    optionId: 'aws_ec2:p5.48xlarge',
    provider: 'AWS',
    channel: 'aws_ec2',
    region: 'us-east-1',
    dimension: 'gpu_hour',
    unitQuantity: '1',
    rate: '55.04',
    currency: 'USD',
    conditions: { billingPeriod: 'hour', gpusPerUnit: 8 },
    effectiveFrom: null,
    effectiveUntil: null,
    effectiveDateStatus: 'unknown',
    evidenceIds: ['e-1'],
    conversionFxRevisionId: null,
    contentHash: 'h',
    ...overrides,
  }
}

const plain = (entries: readonly GpuPriceEntry[]) =>
  entries.map(({ hourlyPerGpu, gpusPerUnit, ...entry }) => ({
    ...entry,
    hourlyPerGpu: hourlyPerGpu.toString(),
    gpusPerUnit: gpusPerUnit.toString(),
  }))

describe('발행 가격의 GPU 가격 항목 변환(2D 7-3)', () => {
  it('인스턴스 가격을 GPU 수로 나누고, 번들 목록과 같은 규칙의 항목 ID를 만든다', () => {
    // Act
    const entries = gpuPriceEntriesOf([revision()], { today: TODAY, asOf: '2026-09-30' })

    // Assert
    expect(plain(entries)).toEqual([
      {
        id: 'aws-h100-on-demand',
        hardwareId: 'h100',
        provider: 'AWS',
        product: 'p5.48xlarge (us-east-1)',
        pricingCondition: 'on_demand',
        hourlyPerGpu: '6.88',
        gpusPerUnit: '8',
        source: 'public_list',
        sourceRef: 'price-revision:rev-1',
        asOf: '2026-09-30',
        note: '인스턴스 시간당 55.04 USD를 GPU 8개로 나눈 값이다. 지역은 us-east-1이다.',
        vendorType: 'csp',
        region: 'us-east-1',
      },
    ])
  })

  it('Azure 예약 기간 총액을 월 730시간으로 나눈 시간당 가격으로 환산한다', () => {
    // Arrange
    const reserved = revision({
      provider: 'Microsoft Azure',
      channel: 'azure_vm',
      optionId: 'azure_vm:Standard_ND96isr_H100_v5',
      region: 'eastus',
      rate: '0',
      conditions: {
        billingPeriod: 'hour',
        gpusPerUnit: 8,
        commitmentMonths: 12,
        upfrontAmount: '551221',
      },
    })

    // Act
    const [entry] = gpuPriceEntriesOf([reserved], { today: TODAY, asOf: '2026-09-30' })

    // Assert
    // 551,221 ÷ (12개월 × 730시간) ÷ GPU 8개 = 7.8655...
    expect(entry!.id).toBe('microsoft-azure-h100-reserved-1-year')
    expect(entry!.pricingCondition).toBe('reserved_1_year')
    expect(entry!.hourlyPerGpu.toFixed(4)).toBe('7.8656')
    expect(entry!.note).toContain('예약 기간 선납액 551221 USD')
  })

  it('GPU 수가 없는 가격은 GPU 1개 가격으로 사용하고, Neocloud로 구분한다', () => {
    // Act
    const [entry] = gpuPriceEntriesOf(
      [
        revision({
          provider: 'Nebius',
          channel: 'nebius',
          optionId: 'nebius:NVIDIA HGX H100',
          region: null,
          rate: '2.95',
          conditions: { billingPeriod: 'hour' },
        }),
      ],
      { today: TODAY, asOf: '2026-09-30' },
    )

    // Assert
    expect(entry).toMatchObject({
      id: 'nebius-h100-on-demand',
      product: 'NVIDIA HGX H100',
      vendorType: 'neocloud',
    })
    expect(entry!.hourlyPerGpu.toString()).toBe('2.95')
    expect(entry!.gpusPerUnit.toString()).toBe('1')
  })

  it('오늘 적용하는 가격만 사용한다', () => {
    // Arrange
    const nebius = { provider: 'Nebius', channel: 'nebius', optionId: 'nebius:H100', region: null }
    const revisions = [
      revision({ ...nebius, id: 'old', rate: '2.95', effectiveUntil: '2026-10-01' }),
      revision({ ...nebius, id: 'now', rate: '3.10', effectiveFrom: '2026-10-01' }),
      revision({ ...nebius, id: 'later', rate: '3.50', effectiveFrom: '2026-11-01' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-09-30' })

    // Assert
    expect(entries.map(({ sourceRef }) => sourceRef)).toEqual(['price-revision:now'])
  })

  it('USD가 아닌 가격, 지원하지 않는 약정 기간과 요금 조건, 목록가가 아닌 가격을 제외한다', () => {
    // Arrange
    const revisions = [
      revision({ id: 'krw', currency: 'KRW' }),
      revision({ id: 'six', conditions: { billingPeriod: 'hour', commitmentMonths: 6 } }),
      revision({
        id: 'window',
        conditions: {
          billingPeriod: 'hour',
          utcWindows: [{ weekdays: [1], startMinute: 0, endMinute: 60, priority: 1 }],
        },
      }),
      revision({ id: 'token', dimension: 'input_token' }),
      revision({ id: 'month', conditions: { billingPeriod: 'month' } }),
      revision({ id: 'contract', market: { priceKind: 'contract' } }),
      revision({ id: 'aggregator', market: { vendorChannel: 'aggregator' } }),
      revision({ id: 'zero', rate: '0' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-09-30' })

    // Assert
    expect(entries).toEqual([])
  })

  it('같은 공급업체·하드웨어·요금 조건의 가격이 여러 지역에 있으면, GPU당 가격이 가장 낮은 지역 1개를 사용한다', () => {
    // Arrange
    const revisions = [
      revision({ id: 'east', region: 'us-east-1', rate: '55.04' }),
      revision({ id: 'oregon', region: 'us-west-2', rate: '70.00' }),
      revision({ id: 'ohio', region: 'us-east-2', rate: '50.00' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-09-30' })

    // Assert
    expect(entries.map(({ sourceRef }) => sourceRef)).toEqual(['price-revision:ohio'])
    expect(entries[0]!.note).toContain('발행 가격 3개 지역 중 가장 낮은 가격이다')
  })
})

describe('발행 가격의 아시아 지역 묶음(아시아 가격 2단계)', () => {
  it('서울·도쿄·싱가포르 가격은 -asia 항목으로 묶고, 묶음마다 가장 낮은 지역 1개를 사용한다', () => {
    // Arrange: 부산(koreasouth)은 아시아 가격 기준 도시가 아니므로 기본 묶음에 포함한다.
    const revisions = [
      revision({ id: 'east', region: 'us-east-1', rate: '55.04' }),
      revision({ id: 'busan', region: 'koreasouth', rate: '40' }),
      revision({ id: 'seoul', region: 'ap-northeast-2', rate: '75.9552' }),
      revision({ id: 'tokyo', region: 'ap-northeast-1', rate: '68.8' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-10-01' })

    // Assert
    expect(
      entries.map(({ id, region, sourceRef, hourlyPerGpu, product }) => ({
        id,
        region,
        sourceRef,
        hourlyPerGpu: hourlyPerGpu.toString(),
        product,
      })),
    ).toEqual([
      {
        id: 'aws-h100-on-demand',
        region: 'koreasouth',
        sourceRef: 'price-revision:busan',
        hourlyPerGpu: '5',
        product: 'p5.48xlarge (koreasouth)',
      },
      {
        id: 'aws-h100-on-demand-asia',
        region: 'ap-northeast-1',
        sourceRef: 'price-revision:tokyo',
        hourlyPerGpu: '8.6',
        product: 'p5.48xlarge (ap-northeast-1)',
      },
    ])
    expect(entries[1]!.note).toBe(
      '인스턴스 시간당 68.8 USD를 GPU 8개로 나눈 값이다. 지역은 ap-northeast-1이다. 아시아(서울·도쿄·싱가포르) 발행 가격 2개 지역 중 가장 낮은 가격이다.',
    )
  })

  it('지역이 없는 가격은 지역이 없는 기본 항목이고, 모든 지역 공통 가격(global)은 기본 항목이다', () => {
    // Arrange
    const revisions = [
      revision({ id: 'none', provider: 'Lambda', channel: 'lambda', region: null }),
      revision({ id: 'oci', provider: 'Oracle OCI', channel: 'oci', region: 'global' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-10-01' })

    // Assert
    expect(entries.map(({ id, region }) => [id, region])).toEqual([
      ['lambda-h100-on-demand', undefined],
      ['oracle-oci-h100-on-demand', 'global'],
    ])
    expect(entries[0]).not.toHaveProperty('region')
  })
})

describe('발행 가격 변환의 경계 조건(2D 7-3)', () => {
  it('약정 없이 선납액만 있는 가격은 제외하고, GPU당 가격이 같은 지역은 지역 이름 순서로 1개를 고르며, 항목은 ID 순서다', () => {
    // Arrange
    const revisions = [
      revision({ id: 'upfront', conditions: { gpusPerUnit: 8, upfrontAmount: '100' } }),
      revision({ id: 'west', region: 'us-west-2', rate: '48' }),
      revision({ id: 'east', region: 'us-east-1', rate: '48' }),
      revision({ id: 'azure', provider: 'Microsoft Azure', channel: 'azure_vm', rate: '80' }),
      revision({ id: 'crusoe', provider: 'Crusoe', channel: 'crusoe', rate: '30' }),
    ]

    // Act
    const entries = gpuPriceEntriesOf(revisions, { today: TODAY, asOf: '2026-09-30' })
    const merged = mergeReleaseGpuPrices(
      { catalogId: 'b', sourceNote: '번들', entries: [] },
      entries,
      { catalogId: 'gpu-prices-release-p', releaseId: 'p', publishedAt: '2026-09-30T00:00:00Z' },
    )

    // Assert
    expect(entries.map(({ id, sourceRef }) => `${id} ${sourceRef}`)).toEqual([
      'aws-h100-on-demand price-revision:east',
      'crusoe-h100-on-demand price-revision:crusoe',
      'microsoft-azure-h100-on-demand price-revision:azure',
    ])
    expect(merged!.entries.map(({ id }) => id)).toEqual(entries.map(({ id }) => id))
  })
})

describe('번들 GPU 가격 목록과 발행 가격의 병합(2D 7-3)', () => {
  const bundledEntry = (
    id: string,
    provider: string,
    source: GpuPriceEntry['source'] = 'public_list',
  ): GpuPriceEntry => ({
    id,
    hardwareId: 'h100',
    provider,
    product: 'p',
    ...(source === 'public_list' ? { pricingCondition: 'on_demand' as const } : {}),
    hourlyPerGpu: Decimal.parse('5'),
    gpusPerUnit: Decimal.parse('8'),
    source,
    sourceRef: 'https://example.com',
    asOf: '2026-09-29',
  })
  const bundled: GpuPriceCatalog = {
    catalogId: 'gpu-prices-2026-09',
    sourceNote: '번들 목록이다.',
    entries: [
      bundledEntry('aws-h100-on-demand', 'AWS'),
      bundledEntry('lambda-h100-on-demand', 'Lambda'),
      bundledEntry('semianalysis-h100-rental-estimate', 'SemiAnalysis', 'reference_estimate'),
    ],
  }

  it('발행 가격이 있는 공급업체의 번들 공개 가격을 교체하고, 다른 공급업체와 참고 추정가는 유지한다', () => {
    // Arrange
    const released = gpuPriceEntriesOf([revision()], { today: TODAY, asOf: '2026-09-30' })

    // Act
    const merged = mergeReleaseGpuPrices(bundled, released, {
      catalogId: 'gpu-prices-release-pub-1',
      releaseId: 'pub-1',
      publishedAt: '2026-09-30T01:00:00.000Z',
    })

    // Assert
    expect(merged!.catalogId).toBe('gpu-prices-release-pub-1')
    expect(merged!.sourceNote).toContain('발행 릴리스 pub-1(2026-09-30)의 공개 GPU 가격 1개')
    expect(merged!.sourceNote).toContain('AWS')
    expect(merged!.entries.map(({ id, sourceRef }) => `${id} ${sourceRef}`)).toEqual([
      'aws-h100-on-demand price-revision:rev-1',
      'lambda-h100-on-demand https://example.com',
      'semianalysis-h100-rental-estimate https://example.com',
    ])
  })

  it('발행 가격은 같은 공급업체의 같은 지역 묶음(기본, 아시아)의 번들 공개 가격만 교체한다(아시아 가격 2단계)', () => {
    // Arrange
    const withAsia: GpuPriceCatalog = {
      ...bundled,
      entries: [
        ...bundled.entries,
        { ...bundledEntry('aws-h100-on-demand-asia', 'AWS'), region: 'ap-northeast-1' },
        { ...bundledEntry('lambda-h100-on-demand-asia', 'Lambda'), region: 'ap-southeast-1' },
      ],
    }
    const defaultOnly = gpuPriceEntriesOf([revision()], { today: TODAY, asOf: '2026-09-30' })
    const asiaOnly = gpuPriceEntriesOf(
      [revision({ id: 'tokyo', region: 'ap-northeast-1', rate: '68.8' })],
      { today: TODAY, asOf: '2026-09-30' },
    )
    const identity = {
      catalogId: 'gpu-prices-release-pub-1',
      releaseId: 'pub-1',
      publishedAt: '2026-09-30T01:00:00.000Z',
    }

    // Act
    const mergedDefault = mergeReleaseGpuPrices(withAsia, defaultOnly, identity)
    const mergedAsia = mergeReleaseGpuPrices(withAsia, asiaOnly, identity)

    // Assert
    expect(mergedDefault!.entries.map(({ id, sourceRef }) => `${id} ${sourceRef}`)).toEqual([
      'aws-h100-on-demand price-revision:rev-1',
      'aws-h100-on-demand-asia https://example.com',
      'lambda-h100-on-demand https://example.com',
      'lambda-h100-on-demand-asia https://example.com',
      'semianalysis-h100-rental-estimate https://example.com',
    ])
    expect(mergedAsia!.entries.map(({ id, sourceRef }) => `${id} ${sourceRef}`)).toEqual([
      'aws-h100-on-demand https://example.com',
      'aws-h100-on-demand-asia price-revision:tokyo',
      'lambda-h100-on-demand https://example.com',
      'lambda-h100-on-demand-asia https://example.com',
      'semianalysis-h100-rental-estimate https://example.com',
    ])
    expect(mergedAsia!.sourceNote).toContain('AWS(아시아)')
  })

  it('발행 가격이 없으면 null이다', () => {
    // Act
    const merged = mergeReleaseGpuPrices(bundled, [], {
      catalogId: 'gpu-prices-release-pub-1',
      releaseId: 'pub-1',
      publishedAt: '2026-09-30T01:00:00.000Z',
    })

    // Assert
    expect(merged).toBeNull()
  })
})
