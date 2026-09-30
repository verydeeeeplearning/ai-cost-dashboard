import { describe, expect, it } from 'vitest'
import {
  commitmentMonthsOf,
  costBoundaryOf,
  createApiOption,
  createGpuOption,
  createSeatOption,
  maxResponseSpeedOf,
  readinessOf,
  type ApiOptionProps,
  type GpuOptionProps,
  type SeatOptionProps,
} from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { apiOptionProps, gpuOptionProps, seatOptionProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

function expectInvalidField(action: () => unknown, field: string): void {
  const error = captureError(action)
  expect(error).toBeInstanceOf(InvalidInputError)
  expect((error as InvalidInputError).field).toBe(field)
}

describe('createApiOption', () => {
  it('유효한 API 대안을 생성하고, 생성한 대안은 변경할 수 없다', () => {
    // Act
    const option = createApiOption(apiOptionProps())

    // Assert
    expect(option.kind).toBe('api')
    expect(option.pricing.outputPerMillion?.toString()).toBe('0.75')
    expect(Object.isFrozen(option)).toBe(true)
    expect(Object.isFrozen(option.pricing)).toBe(true)
    expect(Object.isFrozen(option.recurringCosts)).toBe(true)
  })

  it('단가 누락을 허용한다', () => {
    // Act
    const option = createApiOption(apiOptionProps({ pricing: { inputPerMillion: d('0.3') } }))

    // Assert
    expect(option.pricing.outputPerMillion).toBeUndefined()
  })

  it('캐시 단가와 배치 할인율을 보관하고, 하위 구조도 변경할 수 없게 한다', () => {
    // Act
    const option = createApiOption(
      apiOptionProps({
        pricing: {
          inputPerMillion: d('1'),
          outputPerMillion: d('5'),
          cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25'), sourceRef: 'docs' },
          batch: { discountRate: d('0.5'), sourceRef: 'docs' },
        },
      }),
    )

    // Assert
    expect(option.pricing.cache?.readPerMillion.toString()).toBe('0.1')
    expect(
      option.pricing.batch?.kind !== 'prices'
        ? option.pricing.batch?.discountRate.toString()
        : undefined,
    ).toBe('0.5')
    expect(Object.isFrozen(option.pricing.cache)).toBe(true)
    expect(Object.isFrozen(option.pricing.batch)).toBe(true)
  })

  it.each<[string, Partial<ApiOptionProps['pricing']>]>([
    ['cacheReadPrice', { cache: { readPerMillion: d('-0.1'), writePerMillion: d('1') } }],
    ['cacheWritePrice', { cache: { readPerMillion: d('0.1'), writePerMillion: d('-1') } }],
    ['batchDiscountRate', { batch: { discountRate: d('1.5') } }],
    ['batchDiscountRate', { batch: { discountRate: d('-0.5') } }],
  ])('캐시 단가와 배치 할인율이 규칙에 맞지 않으면 거부한다: %s', (field, pricing) => {
    expectInvalidField(
      () =>
        createApiOption(
          apiOptionProps({
            pricing: { inputPerMillion: d('1'), outputPerMillion: d('5'), ...pricing },
          }),
        ),
      field,
    )
  })

  it.each<[string, Partial<ApiOptionProps>]>([
    ['inputPrice', { pricing: { inputPerMillion: d('-1'), outputPerMillion: d('1') } }],
    ['outputPrice', { pricing: { inputPerMillion: d('1'), outputPerMillion: d('-1') } }],
    ['channel', { channel: 'hybrid' as never }],
    ['id', { id: 'Open API' }],
    ['name', { name: '' }],
    ['currency', { currency: 'usd' }],
    ['dataEnvironment', { dataEnvironment: 'shared' as never }],
    [
      'recurringCosts',
      { recurringCosts: [{ component: 'personnel', basis: 'per_gpu_month', amount: d('1') }] },
    ],
  ])('%s 값이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
    expectInvalidField(() => createApiOption(apiOptionProps(overrides)), field)
  })
})

describe('createGpuOption', () => {
  it('하드웨어 키가 있으면, 기본 키로 정규화해 보관하고, 없으면, 기존 대안처럼 동작한다', () => {
    // Act
    const withHardware = createGpuOption(gpuOptionProps({ hardwareId: 'H100_sxm' }))
    const legacy = createGpuOption(gpuOptionProps())

    // Assert
    expect(withHardware.hardwareId).toBe('h100')
    expect(legacy.hardwareId).toBeUndefined()
    expectInvalidField(() => createGpuOption(gpuOptionProps({ hardwareId: ' ' })), 'hardwareId')
  })

  it('유효한 GPU 대안을 생성하고, 하위 구조도 변경할 수 없게 한다', () => {
    // Act
    const option = createGpuOption(
      gpuOptionProps({
        recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('240000') }],
        bundledComponents: ['facility'],
      }),
    )

    // Assert
    expect(option.kind).toBe('gpu')
    expect(option.capacity.throughput?.source).toBe('estimated')
    expect(Object.isFrozen(option)).toBe(true)
    expect(Object.isFrozen(option.capacity)).toBe(true)
    expect(Object.isFrozen(option.capacity.throughput)).toBe(true)
    expect(Object.isFrozen(option.acquisition)).toBe(true)
    expect(Object.isFrozen(option.recurringCosts[0])).toBe(true)
    expect(Object.isFrozen(option.bundledComponents)).toBe(true)
  })

  it('처리량 환산 기록의 환산 전 곡선도 변경할 수 없게 하고, 곡선 규칙을 확인한다', () => {
    // Arrange
    const withBaseCurve = (points: readonly (readonly [string, string])[]) =>
      gpuOptionProps({
        capacity: {
          headroomFactor: d('1'),
          gpusPerUnit: d('1'),
          throughput: {
            tokensPerGpuPerMonth: d('1200000000'),
            source: 'estimated',
            scaling: {
              baseTokensPerGpuPerMonth: d('1000000000'),
              baseCurve: {
                points: points.map(([interactivity, throughput]) => ({
                  interactivity: d(interactivity),
                  throughput: d(throughput),
                })),
              },
              baseUtilization: d('0.75'),
              targetUtilization: d('0.9'),
            },
          },
        },
      })

    // Act
    const option = createGpuOption(
      withBaseCurve([
        ['60', '400000000'],
        ['20', '1000000000'],
      ]),
    )

    // Assert: 측정점은 응답 속도가 낮은 순서로 정렬한다.
    const baseCurve = option.capacity.throughput?.scaling?.baseCurve
    expect(baseCurve?.points.map(({ interactivity }) => interactivity.toString())).toEqual([
      '20',
      '60',
    ])
    expect(Object.isFrozen(option.capacity.throughput?.scaling)).toBe(true)
    expect(Object.isFrozen(baseCurve?.points)).toBe(true)
    expectInvalidField(
      () =>
        createGpuOption(
          withBaseCurve([
            ['20', '1000000000'],
            ['20', '400000000'],
          ]),
        ),
      'throughputCurve',
    )
  })

  it('처리량 근거가 없는 대안을 허용한다', () => {
    // Arrange
    const capacity = { headroomFactor: d('1.2'), gpusPerUnit: d('8') }

    // Act
    const option = createGpuOption(gpuOptionProps({ capacity }))

    // Assert
    expect(option.capacity.throughput).toBeUndefined()
  })

  it('구매 대안을 생성한다', () => {
    // Act
    const option = createGpuOption(
      gpuOptionProps({
        hosting: 'on_premise',
        acquisition: { kind: 'purchase', pricePerGpu: d('14500') },
      }),
    )

    // Assert
    expect(option.acquisition.kind).toBe('purchase')
  })

  const baseCapacity = gpuOptionProps().capacity
  const throughput = { tokensPerGpuPerMonth: d('1000000000'), source: 'estimated' as const }
  const rental = {
    kind: 'rental' as const,
    pricingCondition: 'on_demand' as const,
    pricePerGpu: d('1'),
    billingUnit: 'gpu_hour' as const,
  }

  it.each<[string, Partial<GpuOptionProps>]>([
    ['headroomFactor', { capacity: { ...baseCapacity, headroomFactor: d('0.99') } }],
    ['gpusPerUnit', { capacity: { ...baseCapacity, gpusPerUnit: d('0') } }],
    ['gpusPerUnit', { capacity: { ...baseCapacity, gpusPerUnit: d('1.5') } }],
    [
      'throughputPerGpu',
      {
        capacity: { ...baseCapacity, throughput: { ...throughput, tokensPerGpuPerMonth: d('0') } },
      },
    ],
    [
      'throughputSource',
      {
        capacity: {
          ...baseCapacity,
          throughput: { ...throughput, source: 'guess' as never },
        },
      },
    ],
    ['pricePerGpu', { acquisition: { ...rental, pricePerGpu: d('-1') } }],
    ['pricePerGpu', { acquisition: { kind: 'purchase', pricePerGpu: d('-1') } }],
    ['pricePerUnit', { acquisition: { ...rental, pricePerGpu: undefined, pricePerUnit: d('-1') } }],
    ['pricePerUnit', { acquisition: { ...rental, pricePerUnit: d('8') } }],
    [
      'pricePerUnit',
      { acquisition: { kind: 'purchase', pricePerGpu: d('1'), pricePerUnit: d('16') } },
    ],
    ['pricingCondition', { acquisition: { ...rental, pricingCondition: 'purchase' as never } }],
    ['billingUnit', { acquisition: { ...rental, billingUnit: 'gpu_day' as never } }],
    ['hosting', { hosting: 'edge' as never }],
    ['acquisition', { acquisition: { kind: 'lease', pricePerGpu: d('1') } as never }],
    ['bundledComponents', { bundledComponents: ['compute'] }],
    [
      'bundledComponents',
      {
        recurringCosts: [{ component: 'facility', basis: 'per_month', amount: d('1') }],
        bundledComponents: ['facility'],
      },
    ],
    [
      'recurringCosts',
      {
        recurringCosts: [
          { component: 'personnel', basis: 'per_year', amount: d('1') },
          { component: 'personnel', basis: 'per_month', amount: d('1') },
        ],
      },
    ],
    [
      'recurringCosts',
      { recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('-1') }] },
    ],
    [
      'recurringCosts',
      {
        recurringCosts: [
          {
            component: 'compute' as never,
            basis: 'per_month',
            amount: d('1'),
          },
        ],
      },
    ],
    [
      'recurringCosts',
      {
        recurringCosts: [{ component: 'personnel', basis: 'per_week' as never, amount: d('1') }],
      },
    ],
  ])('%s 값이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
    expectInvalidField(() => createGpuOption(gpuOptionProps(overrides)), field)
  })
})

describe('createSeatOption', () => {
  it('유효한 좌석형 대안을 생성하고, 생성한 대안은 변경할 수 없다', () => {
    // Act
    const option = createSeatOption(seatOptionProps())

    // Assert
    expect(option.kind).toBe('seat')
    expect(option.subscription).toEqual({
      billing: 'monthly',
      pricePerSeatPerMonth: d('25'),
      minimumSeats: d('5'),
    })
    expect(Object.isFrozen(option)).toBe(true)
    expect(Object.isFrozen(option.subscription)).toBe(true)
  })

  it('좌석 단가와 최소 좌석 수의 누락을 허용한다', () => {
    // Act
    const option = createSeatOption(seatOptionProps({ subscription: { billing: 'annual' } }))

    // Assert
    expect(option.subscription.pricePerSeatPerMonth).toBeUndefined()
    expect(option.subscription.minimumSeats).toBeUndefined()
  })

  it('좌석 요금에 포함된 계산 자원을 산정 요소로 표시한다', () => {
    expect(costBoundaryOf(createSeatOption(seatOptionProps())).compute).toBe('calculated')
  })

  it.each<[string, Partial<SeatOptionProps>]>([
    ['billing', { subscription: { billing: 'weekly' as never } }],
    ['pricePerSeat', { subscription: { billing: 'monthly', pricePerSeatPerMonth: d('-1') } }],
    [
      'recurringCosts',
      { recurringCosts: [{ component: 'personnel', basis: 'per_gpu_month', amount: d('1') }] },
    ],
  ])('%s 값이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
    expectInvalidField(() => createSeatOption(seatOptionProps(overrides)), field)
  })

  it.each(['0', '1.5', '-1'])('최소 좌석 수는 1 이상의 정수여야 한다: %s', (value) => {
    expectInvalidField(
      () =>
        createSeatOption(
          seatOptionProps({ subscription: { billing: 'monthly', minimumSeats: d(value) } }),
        ),
      'minimumSeats',
    )
  })
})

describe('maxResponseSpeedOf', () => {
  it('API 대안은 기준정보의 응답 속도를, GPU 대안은 처리량 곡선의 최대 응답 속도를 반환한다', () => {
    // Arrange
    const api = createApiOption(
      apiOptionProps({ responseSpeed: { interactivity: d('80'), sourceRef: 'provider-docs' } }),
    )
    const base = gpuOptionProps()
    const gpu = createGpuOption({
      ...base,
      capacity: {
        ...base.capacity,
        throughput: {
          tokensPerGpuPerMonth: d('3000000000'),
          source: 'measured',
          curve: createThroughputCurve([
            { interactivity: d('10'), throughput: d('3000000000') },
            { interactivity: d('60'), throughput: d('900000000') },
          ]),
        },
      },
    })

    // Act & Assert
    expect(maxResponseSpeedOf(api)?.toString()).toBe('80')
    expect(maxResponseSpeedOf(gpu)?.toString()).toBe('60')
    expect(Object.isFrozen(api.responseSpeed)).toBe(true)
  })

  it('응답 속도 근거가 없으면 값이 없다', () => {
    expect(maxResponseSpeedOf(createApiOption(apiOptionProps()))).toBeUndefined()
    expect(maxResponseSpeedOf(createGpuOption(gpuOptionProps()))).toBeUndefined()
    expect(maxResponseSpeedOf(createSeatOption(seatOptionProps()))).toBeUndefined()
  })

  it('0 이하의 API 응답 속도를 거부한다', () => {
    expectInvalidField(
      () => createApiOption(apiOptionProps({ responseSpeed: { interactivity: d('0') } })),
      'responseSpeed',
    )
  })

  it('규칙에 맞지 않는 GPU 처리량 곡선을 거부한다', () => {
    // Arrange
    const base = gpuOptionProps()

    // Act & Assert
    expectInvalidField(
      () =>
        createGpuOption({
          ...base,
          capacity: {
            ...base.capacity,
            throughput: {
              tokensPerGpuPerMonth: d('1'),
              source: 'measured',
              curve: {
                points: [
                  { interactivity: d('10'), throughput: d('1') },
                  { interactivity: d('10'), throughput: d('1') },
                ],
              },
            },
          },
        }),
      'throughputCurve',
    )
  })
})

describe('readinessOf', () => {
  it('운영 준비 조건을 값과 원본 위치로 보관하고, 값이 없는 항목은 미확인이다', () => {
    // Arrange
    const option = createApiOption(
      apiOptionProps({
        readiness: { commitmentMonths: { value: d('0'), sourceRef: 'Infra TCO!H38' } },
      }),
    )

    // Act
    const readiness = readinessOf(option)

    // Assert
    expect(readiness).toEqual({
      staffFte: { status: 'unknown' },
      leadTimeWeeks: { status: 'unknown' },
      commitmentMonths: { status: 'known', value: d('0'), sourceRef: 'Infra TCO!H38' },
    })
    expect(Object.isFrozen(option.readiness)).toBe(true)
  })

  it.each(['staffFte', 'leadTimeWeeks', 'commitmentMonths'] as const)(
    '%s 값이 0보다 작으면 거부한다',
    (field) => {
      expectInvalidField(
        () => createApiOption(apiOptionProps({ readiness: { [field]: { value: d('-1') } } })),
        `readiness.${field}`,
      )
    },
  )

  it('GPU 임대 대안의 약정 기간은 단가 조건으로 정하고 단가의 원본 위치를 기록한다', () => {
    // Arrange
    const option = createGpuOption(
      gpuOptionProps({
        acquisition: {
          kind: 'rental',
          pricingCondition: 'reserved_3_year',
          pricePerGpu: d('10'),
          billingUnit: 'gpu_month',
          sourceRef: 'Infra TCO!AA36',
        },
        readiness: { staffFte: { value: d('2.5') } },
      }),
    )

    // Act
    const readiness = readinessOf(option)

    // Assert
    expect(readiness.commitmentMonths).toEqual({
      status: 'known',
      value: d('36'),
      sourceRef: 'Infra TCO!AA36',
    })
    expect(readiness.staffFte).toEqual({ status: 'known', value: d('2.5') })
  })

  it.each([
    ['on_demand', '0'],
    ['reserved_1_month', '1'],
    ['reserved_1_year', '12'],
    ['reserved_3_year', '36'],
  ] as const)('%s 단가 조건의 약정 기간은 %s개월이다', (pricingCondition, months) => {
    // Act
    const value = commitmentMonthsOf(pricingCondition)

    // Assert
    expect(value.toString()).toBe(months)
  })

  it('GPU 임대 대안에 약정 기간을 따로 지정하면 단가 조건과 어긋날 수 있으므로 거부한다', () => {
    expectInvalidField(
      () =>
        createGpuOption(gpuOptionProps({ readiness: { commitmentMonths: { value: d('12') } } })),
      'readiness.commitmentMonths',
    )
  })

  it.each([
    ['monthly', '0'],
    ['annual', '12'],
  ] as const)(
    '좌석형 대안의 약정 기간은 결제 방식으로 정한다: %s 결제는 %s개월',
    (billing, months) => {
      // Arrange
      const option = createSeatOption(
        seatOptionProps({
          subscription: {
            billing,
            pricePerSeatPerMonth: d('20'),
            sourceRef: 'AI Models Competitive Research!N7',
          },
        }),
      )

      // Act
      const readiness = readinessOf(option)

      // Assert
      expect(readiness.commitmentMonths).toEqual({
        status: 'known',
        value: d(months),
        sourceRef: 'AI Models Competitive Research!N7',
      })
    },
  )

  it('좌석형 대안에 약정 기간을 따로 지정하면 결제 방식과 어긋날 수 있으므로 거부한다', () => {
    expectInvalidField(
      () =>
        createSeatOption(seatOptionProps({ readiness: { commitmentMonths: { value: d('12') } } })),
      'readiness.commitmentMonths',
    )
  })

  it('구매 대안은 약정 기간을 지정하지 않으면 미확인이다', () => {
    // Arrange
    const option = createGpuOption(
      gpuOptionProps({ acquisition: { kind: 'purchase', pricePerGpu: d('20000') } }),
    )

    // Act
    const readiness = readinessOf(option)

    // Assert
    expect(readiness.commitmentMonths).toEqual({ status: 'unknown' })
  })
})
