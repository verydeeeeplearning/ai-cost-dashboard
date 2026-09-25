import { describe, expect, it } from 'vitest'
import type { GpuCapacity } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { sizeGpus } from '@/domain/services/gpu-sizing'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const capacity = (overrides: Partial<GpuCapacity> = {}): GpuCapacity => ({
  headroomFactor: d('1.2'),
  gpusPerUnit: d('1'),
  throughput: { tokensPerGpuPerMonth: d('2000000000'), source: 'estimated' },
  ...overrides,
})

const tokensPerGpu = (value: string): GpuCapacity['throughput'] => ({
  tokensPerGpuPerMonth: d(value),
  source: 'estimated',
})

describe('sizeGpus', () => {
  it('월 52.325B 토큰 × 여유율 1.2 ÷ GPU당 월 2.0B = 31.395이며, 올림해서 32개다', () => {
    // Act
    const sizing = sizeGpus({ monthlyTokens: d('52325000000'), capacity: capacity() })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.toString()).toBe('31.395')
    expect(sizing.requiredGpus.toString()).toBe('32')
    expect(sizing.units.toString()).toBe('32')
    expect(sizing.provisionedGpus.toString()).toBe('32')
  })

  it('구매 단위가 16개이면 필요 GPU 7개를 16개 단위로 올림한다', () => {
    // Act
    const sizing = sizeGpus({
      monthlyTokens: d('10148000000'),
      capacity: capacity({ gpusPerUnit: d('16') }),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.requiredGpus.toString()).toBe('7')
    expect(sizing.units.toString()).toBe('1')
    expect(sizing.provisionedGpus.toString()).toBe('16')
  })

  it('반올림한 몫이 정수여도 처리량 합계가 수요보다 작으면 GPU를 1개 더한다', () => {
    // Act
    const sizing = sizeGpus({
      monthlyTokens: d('15.000000000001'),
      capacity: capacity({ headroomFactor: d('1'), throughput: tokensPerGpu('3') }),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('6')
  })

  it('수요가 있으면 처리량이 매우 커도 GPU를 1개 이상 산정한다', () => {
    // Act
    const sizing = sizeGpus({
      monthlyTokens: d('1'),
      capacity: capacity({ throughput: tokensPerGpu('1000000000000000') }),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.provisionedGpus.toString()).toBe('1')
  })

  it('월 토큰 수요가 0이면 GPU가 필요하지 않다', () => {
    // Act
    const sizing = sizeGpus({ monthlyTokens: d('0'), capacity: capacity() })

    // Assert
    expect(sizing.status === 'calculated' && sizing.provisionedGpus.isZero()).toBe(true)
  })

  it('월 토큰 수요가 0이면 처리량 근거가 없어도 GPU 수는 0이다', () => {
    // Act
    const sizing = sizeGpus({
      monthlyTokens: d('0'),
      capacity: capacity({ throughput: undefined }),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.isZero()).toBe(true)
    expect(sizing.provisionedGpus.isZero()).toBe(true)
  })

  it('처리량 근거가 없으면 GPU 수를 확정하지 않고 미산정으로 반환한다', () => {
    // Act
    const sizing = sizeGpus({
      monthlyTokens: d('1'),
      capacity: capacity({ throughput: undefined }),
    })

    // Assert
    expect(sizing).toMatchObject({
      status: 'unknown',
      reasonCode: 'MISSING_THROUGHPUT',
      missingFields: ['throughputPerGpu'],
    })
  })

  it.each<[string, Partial<GpuCapacity>]>([
    ['throughputPerGpu', { throughput: { tokensPerGpuPerMonth: d('0'), source: 'estimated' } }],
    ['throughputPerGpu', { throughput: { tokensPerGpuPerMonth: d('-1'), source: 'estimated' } }],
    ['headroomFactor', { headroomFactor: d('0.99') }],
    ['gpusPerUnit', { gpusPerUnit: d('0') }],
    ['gpusPerUnit', { gpusPerUnit: d('1.5') }],
  ])('%s 값이 규칙에 맞지 않으면 오류다', (field, overrides) => {
    // Act
    const error = captureError(() =>
      sizeGpus({ monthlyTokens: d('1'), capacity: capacity(overrides) }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('음수 토큰 수요를 거부한다', () => {
    expect(() => sizeGpus({ monthlyTokens: d('-1'), capacity: capacity() })).toThrow(
      InvalidInputError,
    )
  })

  it('근거에 산식 ID, 여유율, 처리량과 처리량 출처를 기록한다', () => {
    // Act
    const sizing = sizeGpus({ monthlyTokens: d('52325000000'), capacity: capacity() })

    // Assert
    expect(sizing.evidence.formulaId).toBe('capacity.gpu_count')
    expect(sizing.evidence.inputs.map((input) => [input.name, input.value])).toEqual([
      ['monthlyTokens', '52325000000'],
      ['headroomFactor', '1.2'],
      ['throughputPerGpu', '2000000000'],
      ['gpusPerUnit', '1'],
    ])
    expect(sizing.evidence.assumptions).toContainEqual({
      code: 'THROUGHPUT_SOURCE',
      value: 'estimated',
    })
  })
})
