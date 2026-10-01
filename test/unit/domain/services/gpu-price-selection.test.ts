import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  asiaCityOf,
  defaultRentalUnit,
  inPriceRegionScope,
  publicMediansByVendorType,
  referenceFallbackAvailable,
  selectHardwarePrice,
  vendorTypeOf,
  type GpuPriceEntry,
} from '@/domain/services/gpu-price-selection'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const entry = (overrides: Partial<GpuPriceEntry> & Pick<GpuPriceEntry, 'id'>): GpuPriceEntry => ({
  hardwareId: 'b200',
  provider: 'Provider',
  product: 'B200 instance',
  pricingCondition: 'on_demand',
  hourlyPerGpu: d('7'),
  gpusPerUnit: d('8'),
  source: 'public_list',
  sourceRef: 'https://example.com/pricing',
  asOf: '2026-09-29',
  ...overrides,
})

const ENTRIES: readonly GpuPriceEntry[] = [
  entry({ id: 'a', hourlyPerGpu: d('6.69') }),
  entry({ id: 'b', hourlyPerGpu: d('8.60') }),
  entry({ id: 'c', hourlyPerGpu: d('7.15') }),
  entry({ id: 'd', hourlyPerGpu: d('14') }),
  entry({ id: 'reserved', pricingCondition: 'reserved_1_year', hourlyPerGpu: d('5') }),
  entry({ id: 'h100', hardwareId: 'h100', hourlyPerGpu: d('3.99') }),
  entry({
    id: 'reference-b200',
    source: 'reference_estimate',
    provider: 'SemiAnalysis',
    hourlyPerGpu: d('3.7'),
    gpusPerUnit: d('1'),
    sourceRef: 'inferencex-2026-09-29',
  }),
  entry({
    id: 'reference-mi355x',
    hardwareId: 'mi355x',
    source: 'reference_estimate',
    hourlyPerGpu: d('2.9'),
    sourceRef: 'inferencex-2026-09-29',
  }),
]

describe('selectHardwarePrice', () => {
  it('조직 견적이 있으면, 공개 가격보다 먼저 사용한다', () => {
    // Act
    const selection = selectHardwarePrice(ENTRIES, {
      hardwareId: 'b200',
      orgQuote: { hourlyPerGpu: d('5.5') },
      allowReference: true,
    })

    // Assert
    expect(selection).toEqual({
      rule: 'org_quote',
      price: { hourlyPerGpu: d('5.5'), source: 'org_quote' },
    })
  })

  it('조직 견적이 없으면, 공개 온디맨드 가격의 중앙값 항목을 사용하고, 항목 수가 짝수이면, 낮은 쪽 항목을 사용한다', () => {
    // Arrange: 온디맨드 가격은 6.69, 7.15, 8.60, 14이므로, 중앙의 항목 2개 중 낮은 7.15를 사용한다.

    // Act
    const selection = selectHardwarePrice(ENTRIES, { hardwareId: 'b200', allowReference: true })

    // Assert
    expect(selection).toEqual({
      rule: 'public_median',
      entryId: 'c',
      price: {
        hourlyPerGpu: d('7.15'),
        source: 'public_list',
        sourceRef: 'https://example.com/pricing',
      },
    })
  })

  it('사용자가 선택한 공개 가격 항목이 있으면, 해당 항목을 사용한다', () => {
    // Act
    const selection = selectHardwarePrice(ENTRIES, {
      hardwareId: 'b200',
      entryId: 'reserved',
      allowReference: false,
    })

    // Assert
    expect(selection).toMatchObject({ rule: 'chosen_entry', entryId: 'reserved' })
    expect(selection?.price.hourlyPerGpu.toString()).toBe('5')
  })

  it('공개 가격이 없으면, 참고 추정가 선택을 허용한 경우에만 참고 추정가를 사용한다', () => {
    // Act
    const allowed = selectHardwarePrice(ENTRIES, { hardwareId: 'mi355x', allowReference: true })
    const denied = selectHardwarePrice(ENTRIES, { hardwareId: 'mi355x', allowReference: false })

    // Assert
    expect(allowed).toEqual({
      rule: 'reference_estimate',
      entryId: 'reference-mi355x',
      price: {
        hourlyPerGpu: d('2.9'),
        source: 'reference_estimate',
        sourceRef: 'inferencex-2026-09-29',
      },
    })
    expect(denied).toBeUndefined()
  })

  it('참고 추정가를 허용해도, 공개 가격이 있으면, 공개 가격을 사용한다', () => {
    // Act
    const selection = selectHardwarePrice(ENTRIES, { hardwareId: 'h100', allowReference: true })

    // Assert
    expect(selection?.rule).toBe('public_median')
    expect(selection?.price.hourlyPerGpu.toString()).toBe('3.99')
  })

  it.each([
    ['다른 하드웨어의 항목', 'h100'],
    ['없는 항목', 'missing'],
  ])('%s을 선택하면, 입력 오류로 거부한다', (_, entryId) => {
    // Act
    const error = captureError(() =>
      selectHardwarePrice(ENTRIES, { hardwareId: 'b200', entryId, allowReference: false }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
  })

  it('조직 견적은 0보다 커야 한다', () => {
    // Act
    const error = captureError(() =>
      selectHardwarePrice(ENTRIES, {
        hardwareId: 'b200',
        orgQuote: { hourlyPerGpu: d('0') },
        allowReference: false,
      }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
  })
})

describe('공급업체 구분별 중앙값(2D 7-9, E8)', () => {
  // CSP 온디맨드는 AWS 14, Azure 10, Google 12이고, Neocloud 온디맨드는 6, 7, 8, 9다.
  const SPLIT: readonly GpuPriceEntry[] = [
    entry({ id: 'aws', provider: 'AWS', hourlyPerGpu: d('14') }),
    entry({ id: 'azure', provider: 'Microsoft Azure', hourlyPerGpu: d('10') }),
    entry({ id: 'google', provider: 'Google Cloud', hourlyPerGpu: d('12') }),
    entry({ id: 'n6', provider: 'Nebius', hourlyPerGpu: d('6') }),
    entry({ id: 'n7', provider: 'Lambda', hourlyPerGpu: d('7') }),
    entry({ id: 'n8', provider: 'Crusoe', hourlyPerGpu: d('8') }),
    entry({ id: 'n9', provider: 'Verda', hourlyPerGpu: d('9') }),
    entry({ id: 'marked', provider: 'Other', vendorType: 'csp', hourlyPerGpu: d('20') }),
  ]

  it('공급업체 구분은 항목의 구분을 먼저 사용하고, 없으면 공급업체 이름으로 판단한다', () => {
    // Act and Assert
    expect(vendorTypeOf({ provider: 'Oracle OCI' })).toBe('csp')
    expect(vendorTypeOf({ provider: 'RunPod' })).toBe('neocloud')
    expect(vendorTypeOf({ provider: 'RunPod', vendorType: 'csp' })).toBe('csp')
  })

  it('중앙값 범위를 지정하면 해당 구분의 공개 온디맨드 가격만으로 중앙값을 계산하고, 기본값은 전체다', () => {
    // Act
    const all = selectHardwarePrice(SPLIT, { hardwareId: 'b200', allowReference: false })
    const csp = selectHardwarePrice(SPLIT, {
      hardwareId: 'b200',
      allowReference: false,
      medianScope: 'csp',
    })
    const neocloud = selectHardwarePrice(SPLIT, {
      hardwareId: 'b200',
      allowReference: false,
      medianScope: 'neocloud',
    })

    // Assert
    expect(all?.entryId).toBe('n9')
    expect(csp?.entryId).toBe('google')
    expect(neocloud?.entryId).toBe('n7')
  })

  it('지정한 구분에 공개 온디맨드 가격이 없으면, 공개 가격이 없는 경우와 같이 처리한다', () => {
    // Arrange
    const neocloudOnly = [...ENTRIES]

    // Act
    const csp = selectHardwarePrice(neocloudOnly, {
      hardwareId: 'b200',
      allowReference: true,
      medianScope: 'csp',
    })
    const withoutReference = selectHardwarePrice(neocloudOnly, {
      hardwareId: 'b200',
      allowReference: false,
      medianScope: 'csp',
    })

    // Assert
    expect(csp?.rule).toBe('reference_estimate')
    expect(withoutReference).toBeUndefined()
  })

  it('하드웨어별 전체·CSP·Neocloud 중앙값 항목을 함께 계산한다', () => {
    // Act
    const medians = publicMediansByVendorType(SPLIT, 'b200')
    const none = publicMediansByVendorType(SPLIT, 'mi355x')

    // Assert
    expect({
      all: medians.all?.id,
      csp: medians.csp?.id,
      neocloud: medians.neocloud?.id,
    }).toEqual({ all: 'n9', csp: 'google', neocloud: 'n7' })
    expect(none).toEqual({ all: undefined, csp: undefined, neocloud: undefined })
  })
})

describe('가격 지역 범위(아시아 가격 1단계)', () => {
  // 기본 범위 온디맨드는 미국 지역 AWS 7, Azure 12, 지역 없음 9이고, 아시아 지역 온디맨드는 AWS 도쿄 3, Azure 서울 4,
  // 지역 공통 OCI 10이다. 세 범위(기본, 아시아, 지역 구분 없음)의 중앙값은 각각 9, 4, 7로 다르다. 승인 범위 밖의 부산(koreasouth) 가격 5는 아시아 범위에 포함하지 않는다.
  const REGIONAL: readonly GpuPriceEntry[] = [
    entry({ id: 'aws', provider: 'AWS', region: 'us-east-1', hourlyPerGpu: d('7') }),
    entry({ id: 'azure', provider: 'Microsoft Azure', region: 'eastus', hourlyPerGpu: d('12') }),
    entry({ id: 'neocloud', provider: 'Nebius', hourlyPerGpu: d('9') }),
    entry({ id: 'oci', provider: 'Oracle OCI', region: 'global', hourlyPerGpu: d('10') }),
    entry({ id: 'aws-asia', provider: 'AWS', region: 'ap-northeast-1', hourlyPerGpu: d('3') }),
    entry({
      id: 'azure-asia',
      provider: 'Microsoft Azure',
      region: 'koreacentral',
      hourlyPerGpu: d('4'),
    }),
    entry({ id: 'busan', provider: 'Microsoft Azure', region: 'koreasouth', hourlyPerGpu: d('5') }),
    entry({
      id: 'reference-b200',
      source: 'reference_estimate',
      provider: 'SemiAnalysis',
      hourlyPerGpu: d('3.7'),
      sourceRef: 'inferencex-2026-09-29',
    }),
  ]

  it('서울·도쿄·싱가포르의 클라우드 지역 코드를 도시로 구분하고, 다른 지역은 구분하지 않는다', () => {
    // Arrange
    const seoul = ['ap-northeast-2', 'koreacentral', 'asia-northeast3', 'ap-seoul-1']
    const tokyo = ['ap-northeast-1', 'japaneast', 'asia-northeast1', 'ap-tokyo-1']
    const singapore = ['ap-southeast-1', 'southeastasia', 'asia-southeast1', 'ap-singapore-1']

    // Act and Assert
    expect(seoul.map(asiaCityOf)).toEqual(Array(4).fill('seoul'))
    expect(tokyo.map(asiaCityOf)).toEqual(Array(4).fill('tokyo'))
    expect(singapore.map(asiaCityOf)).toEqual(Array(4).fill('singapore'))
    expect(['koreasouth', 'us-east-1', 'global', ''].map(asiaCityOf)).toEqual(
      Array(4).fill(undefined),
    )
  })

  it('아시아 범위는 아시아 지역과 지역 공통 항목이고, 기본 범위는 아시아 지역 항목만 제외한다', () => {
    // Act
    const asia = REGIONAL.filter((item) => inPriceRegionScope(item, 'asia')).map(({ id }) => id)
    const base = REGIONAL.filter((item) => inPriceRegionScope(item, 'default')).map(({ id }) => id)

    // Assert
    expect(asia).toEqual(['oci', 'aws-asia', 'azure-asia'])
    expect(base).toEqual(['aws', 'azure', 'neocloud', 'oci', 'busan', 'reference-b200'])
  })

  it('아시아 범위이면, 아시아 지역과 지역 공통 온디맨드 가격만으로 중앙값을 계산한다', () => {
    // Act
    const asia = selectHardwarePrice(REGIONAL, {
      hardwareId: 'b200',
      allowReference: false,
      regionScope: 'asia',
    })

    // Assert: 3, 4, 10의 중앙값이다.
    expect(asia).toMatchObject({ rule: 'public_median', entryId: 'azure-asia' })
  })

  it('기본 범위(생략 포함)이면, 아시아 지역 항목을 추가해도 기존 중앙값과 같다', () => {
    // Arrange
    const withoutAsia = REGIONAL.filter(({ id }) => id !== 'aws-asia' && id !== 'azure-asia')

    // Act
    const before = selectHardwarePrice(withoutAsia, { hardwareId: 'b200', allowReference: false })
    const omitted = selectHardwarePrice(REGIONAL, { hardwareId: 'b200', allowReference: false })
    const explicit = selectHardwarePrice(REGIONAL, {
      hardwareId: 'b200',
      allowReference: false,
      regionScope: 'default',
    })

    // Assert: 5, 7, 9, 10, 12의 중앙값이다. 아시아 항목을 포함하면, 중앙값은 7이다.
    expect([before?.entryId, omitted?.entryId, explicit?.entryId]).toEqual([
      'neocloud',
      'neocloud',
      'neocloud',
    ])
  })

  it('공급업체 구분 범위와 지역 범위를 함께 적용한다', () => {
    // Act
    const asiaNeocloud = selectHardwarePrice(REGIONAL, {
      hardwareId: 'b200',
      allowReference: false,
      regionScope: 'asia',
      medianScope: 'neocloud',
    })
    const baseCsp = selectHardwarePrice(REGIONAL, {
      hardwareId: 'b200',
      allowReference: false,
      regionScope: 'default',
      medianScope: 'csp',
    })

    // Assert: 아시아 범위에는 Neocloud 항목이 없고, 기본 범위 CSP는 5, 7, 10, 12다.
    expect(asiaNeocloud).toBeUndefined()
    expect(baseCsp?.entryId).toBe('aws')
  })

  it('아시아 범위에 공개 온디맨드 가격이 없으면, 공개 가격이 없는 경우와 같이 처리한다', () => {
    // Arrange
    const usOnly = REGIONAL.filter(({ region }) => region === undefined || region === 'us-east-1')

    // Act
    const withReference = selectHardwarePrice(usOnly, {
      hardwareId: 'b200',
      allowReference: true,
      regionScope: 'asia',
    })
    const withoutReference = selectHardwarePrice(usOnly, {
      hardwareId: 'b200',
      allowReference: false,
      regionScope: 'asia',
    })

    // Assert: 참고 추정가는 지역이 없지만, 지역 범위와 관계없이 사용한다.
    expect(withReference?.rule).toBe('reference_estimate')
    expect(withoutReference).toBeUndefined()
    expect(referenceFallbackAvailable(usOnly, 'b200', 'asia')).toBe(true)
    expect(referenceFallbackAvailable(usOnly, 'b200', 'default')).toBe(false)
    expect(referenceFallbackAvailable(usOnly, 'b200')).toBe(false)
  })

  it('사용자가 선택한 항목은 지역 범위와 관계없이 사용한다', () => {
    // Act
    const chosen = selectHardwarePrice(REGIONAL, {
      hardwareId: 'b200',
      entryId: 'aws',
      allowReference: false,
      regionScope: 'asia',
    })

    // Assert
    expect(chosen).toMatchObject({ rule: 'chosen_entry', entryId: 'aws' })
  })
})

describe('defaultRentalUnit', () => {
  const units = [d('8'), d('1')]

  it('가격 항목의 GPU 수 이상인 가장 작은 임대 단위를 사용한다', () => {
    // Act
    const perGpu = defaultRentalUnit(units, d('1'))
    const perServer = defaultRentalUnit(units, d('8'))
    const tray = defaultRentalUnit([d('72'), d('4')], d('1'))

    // Assert
    expect(perGpu.toString()).toBe('1')
    expect(perServer.toString()).toBe('8')
    expect(tray.toString()).toBe('4')
  })

  it('가격 항목이 없으면, 가장 작은 임대 단위를, 항목의 GPU 수보다 큰 임대 단위가 없으면, 항목의 GPU 수를 사용한다', () => {
    // Act
    const quote = defaultRentalUnit(units)
    const larger = defaultRentalUnit(units, d('16'))

    // Assert
    expect(quote.toString()).toBe('1')
    expect(larger.toString()).toBe('16')
  })
})

describe('referenceFallbackAvailable', () => {
  it('공개 온디맨드 가격이 없고, 참고 추정가가 있을 때만 참고 추정가 적용이 가격을 바꾼다', () => {
    // Act
    const withPublic = referenceFallbackAvailable(ENTRIES, 'b200')
    const referenceOnly = referenceFallbackAvailable(ENTRIES, 'mi355x')
    const publicOnly = referenceFallbackAvailable(ENTRIES, 'h100')
    const none = referenceFallbackAvailable(ENTRIES, 'a100')

    // Assert
    expect([withPublic, referenceOnly, publicOnly, none]).toEqual([false, true, false, false])
  })

  it('예약 가격만 있으면, 중앙값 후보가 없으므로, 참고 추정가를 적용할 수 있다', () => {
    // Arrange
    const entries = ENTRIES.filter(({ id }) => id === 'reserved' || id === 'reference-b200')

    // Act
    const available = referenceFallbackAvailable(entries, 'b200')
    const selected = selectHardwarePrice(entries, { hardwareId: 'b200', allowReference: true })

    // Assert
    expect(available).toBe(true)
    expect(selected?.rule).toBe('reference_estimate')
  })
})
