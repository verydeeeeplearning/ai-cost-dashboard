import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  type ApiOptionProps,
  type GpuOptionProps,
} from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { apiOptionProps, gpuOptionProps } from '../../../support/builders'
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
