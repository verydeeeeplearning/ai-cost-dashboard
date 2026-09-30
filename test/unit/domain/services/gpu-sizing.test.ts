import { describe, expect, it } from 'vitest'
import type { GpuCapacity, GpuThroughput, WorkloadCurve } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { measuredThroughputOf, sizeGpus, type GpuLoad } from '@/domain/services/gpu-sizing'
import { monthlyThroughputOf } from '@/domain/services/throughput'
import type { Decimal } from '@/domain/value-objects/decimal'
import { createResponseTarget, type ResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve, throughputAt } from '@/domain/value-objects/throughput-curve'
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

/** 응답 속도 목표가 없는 업무 하나의 부하다. */
const single = (monthlyTokens: string): GpuLoad[] => [
  { key: 'chat', monthlyTokens: d(monthlyTokens) },
]

const load = (key: string, monthlyTokens: string, responseTarget?: ResponseTarget): GpuLoad => ({
  key,
  monthlyTokens: d(monthlyTokens),
  ...(responseTarget === undefined ? {} : { responseTarget }),
})

/** 출력 토큰 수를 10초 안에 완료하는 목표다. 응답 속도는 출력 토큰 수 ÷ 10이다. */
const within10Seconds = (outputTokens: string): ResponseTarget =>
  createResponseTarget({ outputTokens: d(outputTokens), completionSeconds: d('10') })

/** 측정점(응답 속도, GPU당 월 처리량)으로 만든 곡선이다. */
const curveOf = (points: readonly (readonly [string, string])[]) =>
  createThroughputCurve(
    points.map(([interactivity, throughput]) => ({
      interactivity: d(interactivity),
      throughput: d(throughput),
    })),
  )

/** 측정점(응답 속도, GPU당 월 처리량)으로 만든 처리량이다. 목표가 없는 업무는 flat 처리량을 사용한다. */
const measured = (points: readonly (readonly [string, string])[], flat: string): GpuThroughput => ({
  tokensPerGpuPerMonth: d(flat),
  source: 'measured',
  sourceRef: 'InferenceX',
  curve: curveOf(points),
})

describe('sizeGpus', () => {
  it('월 52.325B 토큰 × 여유율 1.2 ÷ GPU당 월 2.0B = 31.395이며, 올림해서 32개다', () => {
    // Act
    const sizing = sizeGpus({ loads: single('52325000000'), capacity: capacity() })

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
      loads: single('10148000000'),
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
      loads: single('15.000000000001'),
      capacity: capacity({ headroomFactor: d('1'), throughput: tokensPerGpu('3') }),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('6')
  })

  it('수요가 있으면 처리량이 매우 커도 GPU를 1개 이상 산정한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: single('1'),
      capacity: capacity({ throughput: tokensPerGpu('1000000000000000') }),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.provisionedGpus.toString()).toBe('1')
  })

  it('업무 여러 개의 토큰을 더해 GPU 수를 산정한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '30000000000'), load('batch', '22325000000')],
      capacity: capacity(),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.exactGpus.toString()).toBe('31.395')
    expect(sizing.evidence.inputs[0]).toMatchObject({ name: 'monthlyTokens', value: '52325000000' })
  })

  it('월 토큰 수요가 0이면 GPU가 필요하지 않다', () => {
    // Act
    const sizing = sizeGpus({ loads: single('0'), capacity: capacity() })

    // Assert
    expect(sizing.status === 'calculated' && sizing.provisionedGpus.isZero()).toBe(true)
  })

  it('월 토큰 수요가 0이면 처리량 근거가 없어도 GPU 수는 0이다', () => {
    // Act
    const sizing = sizeGpus({
      loads: single('0'),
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
      loads: single('1'),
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
    [
      'throughputCurve',
      {
        throughput: {
          tokensPerGpuPerMonth: d('1'),
          source: 'measured',
          curve: { points: [] },
        },
      },
    ],
  ])('%s 값이 규칙에 맞지 않으면 오류다', (field, overrides) => {
    // Act
    const error = captureError(() =>
      sizeGpus({ loads: single('1'), capacity: capacity(overrides) }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('음수 토큰 수요를 거부한다', () => {
    // Act
    const error = captureError(() => sizeGpus({ loads: single('-1'), capacity: capacity() }))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('monthlyTokens')
  })

  it('같은 키의 부하가 두 번 있으면 거부한다', () => {
    // Act
    const error = captureError(() =>
      sizeGpus({ loads: [load('chat', '1'), load('chat', '2')], capacity: capacity() }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('loads')
  })

  it('근거에 산식 ID, 여유율, 처리량과 처리량 출처를 기록한다', () => {
    // Act
    const sizing = sizeGpus({ loads: single('52325000000'), capacity: capacity() })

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

  it('여유율과 단위당 GPU 수의 원본 위치를 근거에 기록한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: single('52325000000'),
      capacity: capacity({
        headroomFactorSourceRef: 'Infra TCO!AE36',
        gpusPerUnitSourceRef: 'Infra TCO!X51',
      }),
    })

    // Assert
    const sourceOf = (name: string) =>
      sizing.evidence.inputs.find((input) => input.name === name)?.sourceRef
    expect(sourceOf('headroomFactor')).toBe('Infra TCO!AE36')
    expect(sourceOf('gpusPerUnit')).toBe('Infra TCO!X51')
  })

  it('가동률로 환산한 처리량은 원본 위치 없이 기록하고, 환산 전 처리량과 기준·목표 가동률을 출처와 함께 기록한다', () => {
    // Act: 1년차 4,752,000,000 × 1.2 ÷ 2,400,000,000 = 2.376이므로 GPU 3개다.
    const sizing = sizeGpus({
      loads: single('4752000000'),
      capacity: capacity({ throughput: scaledTo('2400000000') }),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.requiredGpus.toString()).toBe('3')
    expect(
      sizing.evidence.inputs.map(({ name, value, sourceRef }) => [name, value, sourceRef]),
    ).toEqual([
      ['monthlyTokens', '4752000000', undefined],
      ['headroomFactor', '1.2', undefined],
      ['throughputPerGpu', '2400000000', undefined],
      ['baseThroughputPerGpu', '2000000000', 'Infra TCO!AD49'],
      ['baseUtilization', '0.75', 'Infra TCO!AD49'],
      ['targetUtilization', '0.9', 'user-input'],
      ['gpusPerUnit', '1', undefined],
    ])
  })
})

/** 기준 가동률 75%의 처리량 2,000,000,000을 목표 가동률 90%로 환산한 기록이다. */
const SCALING: NonNullable<GpuThroughput['scaling']> = {
  baseTokensPerGpuPerMonth: d('2000000000'),
  baseSourceRef: 'Infra TCO!AD49',
  baseUtilization: d('0.75'),
  baseUtilizationSourceRef: 'Infra TCO!AD49',
  targetUtilization: d('0.9'),
  targetSourceRef: 'user-input',
}

/** 가동률로 환산한 처리량이다. 환산한 값은 워크북 원본 값이 아니므로 원본 위치가 없다. */
function scaledTo(tokensPerGpuPerMonth: string): GpuThroughput {
  return { tokensPerGpuPerMonth: d(tokensPerGpuPerMonth), source: 'estimated', scaling: SCALING }
}

describe('sizeGpus · 응답 속도 목표', () => {
  /** 응답 속도 10에서 GPU당 월 3.0B, 50에서 1.0B인 곡선이다. 목표가 없는 업무는 3.0B를 사용한다. */
  const curveCapacity = () =>
    capacity({
      headroomFactor: d('1'),
      throughput: measured(
        [
          ['10', '3000000000'],
          ['50', '1000000000'],
        ],
        '3000000000',
      ),
    })

  it('곡선이 있으면 목표 응답 속도의 처리량으로 GPU 수를 산정한다', () => {
    // Act: 목표 30은 10과 50의 중간이므로 처리량은 3.0B와 1.0B의 중간인 2.0B다.
    const sizing = sizeGpus({
      loads: [load('chat', '10000000000', within10Seconds('300'))],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.toString()).toBe('5')
    expect(sizing.requiredGpus.toString()).toBe('5')
  })

  it('업무마다 목표 응답 속도의 처리량으로 나눈 GPU 수를 더한다', () => {
    // Act: chat은 6B ÷ 1.0B = 6개, 목표가 없는 batch는 6B ÷ 3.0B = 2개다.
    const sizing = sizeGpus({
      loads: [load('chat', '6000000000', within10Seconds('500')), load('batch', '6000000000')],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('8')
  })

  it('업무별 GPU 수를 더한 뒤 올림하므로 업무들이 GPU를 함께 사용한다', () => {
    // Act: chat은 1.5B ÷ 1.0B = 1.5개, batch는 1.5B ÷ 3.0B = 0.5개이며, 합계 2개다.
    const sizing = sizeGpus({
      loads: [load('chat', '1500000000', within10Seconds('500')), load('batch', '1500000000')],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.toString()).toBe('2')
    expect(sizing.requiredGpus.toString()).toBe('2')
  })

  it('곡선으로 산정하면 업무별 토큰, 목표 응답 속도, 처리량을 근거에 기록한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '6000000000', within10Seconds('500')), load('batch', '6000000000')],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing.evidence.formulaId).toBe('capacity.gpu_count_by_response_speed')
    expect(sizing.evidence.inputs.map((input) => [input.name, input.value])).toEqual([
      ['monthlyTokens:chat', '6000000000'],
      ['responseSpeed:chat', '50'],
      ['throughputPerGpu:chat', '1000000000'],
      ['monthlyTokens:batch', '6000000000'],
      ['throughputPerGpu:batch', '3000000000'],
      ['headroomFactor', '1'],
      ['gpusPerUnit', '1'],
    ])
    expect(
      sizing.evidence.inputs.find(({ name }) => name === 'throughputPerGpu:chat')?.sourceRef,
    ).toBe('InferenceX')
    expect(sizing.evidence.assumptions).toContainEqual({
      code: 'THROUGHPUT_SOURCE',
      value: 'measured',
    })
  })

  /**
   * 기준 가동률 75%에서 측정한 곡선(응답 속도 10에서 2.5B, 50에서 0.75B, 기본 처리량 2.5B)을 목표 가동률 90%로 환산한
   * 처리량이다. 환산한 곡선은 10에서 3.0B, 50에서 0.9B이고, 환산한 기본 처리량은 3.0B다.
   */
  const scaledCurve = (): GpuThroughput => ({
    tokensPerGpuPerMonth: d('3000000000'),
    source: 'estimated',
    curve: curveOf([
      ['10', '3000000000'],
      ['50', '900000000'],
    ]),
    scaling: {
      ...SCALING,
      baseTokensPerGpuPerMonth: d('2500000000'),
      baseSourceRef: 'InferenceX',
      baseCurve: curveOf([
        ['10', '2500000000'],
        ['50', '750000000'],
      ]),
    },
  })

  it('가동률로 환산한 곡선으로 산정하면 업무마다 적용한 처리량의 환산 전 값을 원본 위치와 함께 기록한다', () => {
    // Act: chat의 목표 30은 10과 50의 중간이므로 환산 전 처리량은 2.5B와 0.75B의 중간인 1.625B이고,
    // 환산한 처리량은 1.625B × 90% ÷ 75% = 1.95B다. 목표가 없는 batch는 환산 전 2.5B, 환산한 3.0B다.
    const sizing = sizeGpus({
      loads: [load('chat', '3900000000', within10Seconds('300')), load('batch', '6000000000')],
      capacity: capacity({
        headroomFactor: d('1'),
        gpusPerUnitSourceRef: 'Infra TCO!X51',
        throughput: scaledCurve(),
      }),
    })

    // Assert: chat은 3.9B ÷ 1.95B = 2개, batch는 6B ÷ 3.0B = 2개다.
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('4')
    expect(
      sizing.evidence.inputs.map(({ name, value, sourceRef }) => [name, value, sourceRef]),
    ).toEqual([
      ['monthlyTokens:chat', '3900000000', undefined],
      ['responseSpeed:chat', '30', undefined],
      ['throughputPerGpu:chat', '1950000000', undefined],
      ['baseThroughputPerGpu:chat', '1625000000', 'InferenceX'],
      ['monthlyTokens:batch', '6000000000', undefined],
      ['throughputPerGpu:batch', '3000000000', undefined],
      ['baseThroughputPerGpu:batch', '2500000000', 'InferenceX'],
      ['baseUtilization', '0.75', 'Infra TCO!AD49'],
      ['targetUtilization', '0.9', 'user-input'],
      ['headroomFactor', '1', undefined],
      ['gpusPerUnit', '1', 'Infra TCO!X51'],
    ])
  })

  it('가동률로 환산한 곡선의 근거는 업무마다 환산 전 처리량 × 목표 가동률 ÷ 기준 가동률이 적용한 처리량과 같다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [
        load('slow', '1000000000', within10Seconds('100')),
        load('mid', '1000000000', within10Seconds('420')),
        load('fast', '1000000000', within10Seconds('500')),
        load('batch', '1000000000'),
      ],
      capacity: capacity({ headroomFactor: d('1'), throughput: scaledCurve() }),
    })

    // Assert
    const valueOf = (name: string) =>
      sizing.evidence.inputs.find((input) => input.name === name)?.value
    for (const key of ['slow', 'mid', 'fast', 'batch']) {
      const base = valueOf(`baseThroughputPerGpu:${key}`)
      expect(base, key).toBeTypeOf('string')
      expect(d(String(base)).times(d('0.9')).dividedBy(d('0.75')).toString(), key).toBe(
        valueOf(`throughputPerGpu:${key}`),
      )
    }
  })

  it('목표 응답 속도가 측정 범위 밖이거나 환산 전 곡선이 없으면 환산 전 처리량을 값 없이 기록한다', () => {
    // Arrange: 환산 전 곡선이 없는 환산 기록이다. 환산 전 기본 처리량은 기록되어 있다.
    const withoutBaseCurve: GpuThroughput = { ...scaledCurve(), scaling: SCALING }

    // Act
    const outOfRange = sizeGpus({
      loads: [load('chat', '1000000000', within10Seconds('600'))],
      capacity: capacity({ throughput: scaledCurve() }),
    })
    const unrecorded = sizeGpus({
      loads: [load('chat', '1000000000', within10Seconds('300')), load('batch', '1000000000')],
      capacity: capacity({ throughput: withoutBaseCurve }),
    })

    // Assert
    const valueOf = (sizing: ReturnType<typeof sizeGpus>, name: string) =>
      sizing.evidence.inputs.find((input) => input.name === name)?.value
    expect(outOfRange.status).toBe('unknown')
    expect(valueOf(outOfRange, 'throughputPerGpu:chat')).toBeNull()
    expect(valueOf(outOfRange, 'baseThroughputPerGpu:chat')).toBeNull()
    expect(valueOf(unrecorded, 'baseThroughputPerGpu:chat')).toBeNull()
    expect(valueOf(unrecorded, 'baseThroughputPerGpu:batch')).toBe('2000000000')
  })

  it('곡선이 있어도 응답 속도 목표가 없으면 기본 처리량으로 산정한다', () => {
    // Act
    const sizing = sizeGpus({ loads: single('6000000000'), capacity: curveCapacity() })

    // Assert
    expect(sizing.evidence.formulaId).toBe('capacity.gpu_count')
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('2')
  })

  it('곡선이 없으면 기본 처리량으로 산정하고 응답 속도 미확인을 기록한다', () => {
    // Act: 10B × 여유율 1.2 ÷ 2.0B = 6개다.
    const sizing = sizeGpus({
      loads: [load('chat', '10000000000', within10Seconds('500'))],
      capacity: capacity(),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('6')
    expect(sizing.evidence.formulaId).toBe('capacity.gpu_count')
    expect(sizing.evidence.assumptions).toContainEqual({
      code: 'RESPONSE_SPEED',
      value: 'unconfirmed',
    })
  })

  it('목표 응답 속도가 측정한 최대 응답 속도보다 빠르면 GPU 수를 미산정으로 반환한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '6000000000', within10Seconds('800'))],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing).toMatchObject({
      status: 'unknown',
      reasonCode: 'RESPONSE_SPEED_UNSUPPORTED',
      missingFields: ['throughputCurve'],
    })
  })

  it('토큰 수요가 0인 업무는 목표 응답 속도가 측정 범위 밖이어도 GPU 수 산정에서 제외한다', () => {
    // Act: chat은 수요가 없고, 목표가 없는 batch는 6B ÷ 3.0B = 2개다.
    const sizing = sizeGpus({
      loads: [load('chat', '0', within10Seconds('800')), load('batch', '6000000000')],
      capacity: curveCapacity(),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.requiredGpus.toString()).toBe('2')
  })

  it('업무별 몫의 반올림으로 합이 정수가 되어도 실제 수요가 더 크면 GPU를 1개 더한다', () => {
    // Act: 1 ÷ 3 + 0.666666666667 ÷ 1은 1보다 크지만, 반올림한 몫의 합은 1이다.
    const sizing = sizeGpus({
      loads: [
        load('a', '1', within10Seconds('100')),
        load('b', '0.666666666667', within10Seconds('200')),
      ],
      capacity: capacity({
        headroomFactor: d('1'),
        throughput: measured(
          [
            ['10', '3'],
            ['20', '1'],
          ],
          '3',
        ),
      }),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.toString()).toBe('1')
    expect(sizing.requiredGpus.toString()).toBe('2')
  })

  it('업무별 몫의 반올림으로 합이 정수를 넘어도 실제 수요가 그 정수 이하이면 GPU를 더하지 않는다', () => {
    // Act: 6 ÷ 9 + 4 ÷ 6 + 2 ÷ 3 = 2이지만, 반올림한 몫의 합은 2.000000000001이다.
    const sizing = sizeGpus({
      loads: [
        load('a', '6', within10Seconds('100')),
        load('b', '4', within10Seconds('200')),
        load('c', '2', within10Seconds('300')),
      ],
      capacity: capacity({
        headroomFactor: d('1'),
        throughput: measured(
          [
            ['10', '9'],
            ['20', '6'],
            ['30', '3'],
          ],
          '9',
        ),
      }),
    })

    // Assert
    expect(sizing.status).toBe('calculated')
    if (sizing.status !== 'calculated') return
    expect(sizing.exactGpus.toString()).toBe('2.000000000001')
    expect(sizing.requiredGpus.toString()).toBe('2')
  })
})

describe('sizeGpus · 업무별 측정 곡선', () => {
  /** 측정점(응답 속도, GPU 1개의 초당 토큰)과 운영점으로 만든 업무 곡선이다. */
  const workloadCurve = (
    points: readonly (readonly [string, string])[],
    operatingPoint: string,
    approximated = false,
  ): WorkloadCurve => ({
    curve: curveOf(points),
    operatingPoint: d(operatingPoint),
    approximated,
    sourceRef: 'InferenceX · b200',
  })

  /** 업무별 곡선만 있는 용량이다. 여유율 1, 구성당 GPU 1개이며, 공통 처리량은 없다. */
  const measuredCapacity = (
    workloads: Readonly<Record<string, WorkloadCurve>>,
    utilization = '1',
  ): GpuCapacity => ({
    headroomFactor: d('1'),
    gpusPerUnit: d('1'),
    measured: { workloads, utilization: d(utilization), utilizationSourceRef: 'Infra TCO!AD49' },
  })

  /** 응답 속도 20에서 초당 1,200토큰, 60에서 400토큰인 곡선이다. */
  const twoPoints = [
    ['20', '1200'],
    ['60', '400'],
  ] as const

  it('업무별 GPU당 월 처리량이 2,628,000/1,314,000토큰이면, GPU 3개, 5,256,000/2,628,000토큰이면, GPU 2개다', () => {
    // Arrange: 가동률 1에서 초당 1토큰은 월 3,600초 × 730시간 = 2,628,000토큰이다. 업무마다 월 2,628,000토큰을 처리한다.
    const loads = [load('chat', '2628000'), load('analysis', '2628000')]
    const slower = measuredCapacity({
      chat: workloadCurve([['30', '1']], '30'),
      analysis: workloadCurve([['30', '0.5']], '30'),
    })
    const faster = measuredCapacity({
      chat: workloadCurve([['30', '2']], '30'),
      analysis: workloadCurve([['30', '1']], '30'),
    })

    // Act
    const slow = sizeGpus({ loads, capacity: slower })
    const fast = sizeGpus({ loads, capacity: faster })

    // Assert: 대안 A는 1 + 2 = 3개, 대안 B는 0.5 + 1 = 1.5개이므로, 올림해서, 2개다.
    expect(slow.status === 'calculated' && slow.exactGpus.toString()).toBe('3')
    expect(slow.status === 'calculated' && slow.requiredGpus.toString()).toBe('3')
    expect(fast.status === 'calculated' && fast.exactGpus.toString()).toBe('1.5')
    expect(fast.status === 'calculated' && fast.requiredGpus.toString()).toBe('2')
  })

  it('응답 속도 목표가 없는 업무는 곡선의 운영점, 목표가 있는 업무는 목표 응답 속도의 처리량을 가동률로 환산한다', () => {
    // Act: chat의 목표 50에서 초당 600토큰, batch의 운영점 40에서 초당 800토큰이다. 가동률 75%의 월 처리량은
    // 600 × 1,971,000 = 1,182,600,000과 800 × 1,971,000 = 1,576,800,000이다.
    const sizing = sizeGpus({
      loads: [load('chat', '2365200000', within10Seconds('500')), load('batch', '1576800000')],
      capacity: measuredCapacity(
        { chat: workloadCurve(twoPoints, '40'), batch: workloadCurve(twoPoints, '40') },
        '0.75',
      ),
    })

    // Assert: chat은 2개, batch는 1개다.
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('3')
    expect(sizing.evidence.formulaId).toBe('capacity.gpu_count_by_workload_curve')
    expect(
      sizing.evidence.inputs.map(({ name, value, sourceRef }) => [name, value, sourceRef]),
    ).toEqual([
      ['monthlyTokens:chat', '2365200000', undefined],
      ['operatingPoint:chat', '50', undefined],
      ['tokensPerSecondPerGpu:chat', '600', 'InferenceX · b200'],
      ['throughputPerGpu:chat', '1182600000', undefined],
      ['monthlyTokens:batch', '1576800000', undefined],
      ['operatingPoint:batch', '40', undefined],
      ['tokensPerSecondPerGpu:batch', '800', 'InferenceX · b200'],
      ['throughputPerGpu:batch', '1576800000', undefined],
      ['utilization', '0.75', 'Infra TCO!AD49'],
      ['headroomFactor', '1', undefined],
      ['gpusPerUnit', '1', undefined],
    ])
    expect(sizing.evidence.assumptions).toEqual([
      { code: 'THROUGHPUT_SOURCE', value: 'measured' },
      { code: 'SECONDS_PER_HOUR', value: '3600' },
      { code: 'HOURS_PER_MONTH', value: '730' },
      { code: 'LENGTH_MATCH', value: 'exact' },
    ])
  })

  it('GPU당 월 처리량은 하드웨어 비교 화면과 같은 산식으로 1토큰 미만을 버린다', () => {
    // Arrange: 운영점 30의 처리량은 (1,000 × 21 + 1 × 10) ÷ 31이므로, 소수점 이하가 있다.
    const curve = workloadCurve(
      [
        ['20', '1000'],
        ['51', '1'],
      ],
      '30',
    )

    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '1000000000')],
      capacity: measuredCapacity({ chat: curve }, '0.75'),
    })

    // Assert
    const expected = monthlyThroughputOf({
      tokensPerSecondPerGpu: throughputAt(curve.curve, d('30')) as Decimal,
      utilization: d('0.75'),
    }).tokensPerGpuPerMonth
    const valueOf = (name: string) =>
      sizing.evidence.inputs.find((input) => input.name === name)?.value
    expect(expected.isInteger()).toBe(true)
    expect(valueOf('throughputPerGpu:chat')).toBe(expected.toString())
    expect(valueOf('tokensPerSecondPerGpu:chat')).toBe('677.741935483871')
  })

  it('운영점이 가장 느린 측정점보다 느리면, 측정 범위 밖이므로, GPU 수를 미산정으로 반환한다', () => {
    // Act: 운영점 10은 측정 범위(20~60)보다 느리다. 하드웨어 대안은 측정 범위 밖의 처리량을 추정하지 않는다.
    const sizing = sizeGpus({
      loads: [load('chat', '2628000000')],
      capacity: measuredCapacity({ chat: workloadCurve(twoPoints, '10') }),
    })

    // Assert
    expect(sizing).toMatchObject({
      status: 'unknown',
      reasonCode: 'RESPONSE_SPEED_UNSUPPORTED',
      missingFields: ['throughputCurve'],
    })
    expect(
      sizing.evidence.inputs.find(({ name }) => name === 'tokensPerSecondPerGpu:chat')?.value,
    ).toBeNull()
  })

  it('운영점이 가장 빠른 측정점보다 빠르면, GPU 수를 미산정으로 반환한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '1000', within10Seconds('700'))],
      capacity: measuredCapacity({ chat: workloadCurve(twoPoints, '40') }),
    })

    // Assert
    expect(sizing).toMatchObject({
      status: 'unknown',
      reasonCode: 'RESPONSE_SPEED_UNSUPPORTED',
      missingFields: ['throughputCurve'],
    })
    expect(
      sizing.evidence.inputs.find(({ name }) => name === 'throughputPerGpu:chat')?.value,
    ).toBeNull()
  })

  it('수요가 있는 업무의 곡선이 없으면, GPU 수를 미산정으로 반환한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '1000'), load('agent', '1000')],
      capacity: measuredCapacity({ chat: workloadCurve(twoPoints, '40') }),
    })

    // Assert
    expect(sizing).toMatchObject({
      status: 'unknown',
      reasonCode: 'MISSING_THROUGHPUT',
      missingFields: ['throughputCurve'],
    })
    expect(
      sizing.evidence.inputs
        .filter(({ name }) => name.endsWith(':agent'))
        .map(({ name, value }) => [name, value]),
    ).toEqual([
      ['monthlyTokens:agent', '1000'],
      ['operatingPoint:agent', null],
      ['tokensPerSecondPerGpu:agent', null],
      ['throughputPerGpu:agent', null],
    ])
  })

  it('수요가 0인 업무는 곡선이 없거나 운영점이 측정 범위 밖이어도, 산정에서 제외한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [
        load('chat', '0', within10Seconds('700')),
        load('agent', '0'),
        load('batch', '3153600000'),
      ],
      capacity: measuredCapacity({
        chat: workloadCurve(twoPoints, '40'),
        batch: workloadCurve(twoPoints, '20'),
      }),
    })

    // Assert
    expect(sizing.status === 'calculated' && sizing.requiredGpus.toString()).toBe('1')
  })

  it('근사 곡선을 사용한 업무가 있으면, 측정 길이 가정을 가장 가까운 측정 길이로 기록한다', () => {
    // Act
    const sizing = sizeGpus({
      loads: [load('chat', '1000'), load('batch', '1000')],
      capacity: measuredCapacity({
        chat: workloadCurve(twoPoints, '40'),
        batch: workloadCurve(twoPoints, '40', true),
      }),
    })

    // Assert
    expect(sizing.evidence.assumptions).toContainEqual({
      code: 'LENGTH_MATCH',
      value: 'nearest_scenario',
    })
  })

  it.each<[string, GpuCapacity]>([
    [
      'measured',
      {
        ...measuredCapacity({ chat: workloadCurve(twoPoints, '40') }),
        throughput: { tokensPerGpuPerMonth: d('1'), source: 'estimated' },
      },
    ],
    ['utilization', measuredCapacity({ chat: workloadCurve(twoPoints, '40') }, '0')],
    ['utilization', measuredCapacity({ chat: workloadCurve(twoPoints, '40') }, '1.01')],
    ['operatingPoint', measuredCapacity({ chat: workloadCurve(twoPoints, '0') })],
    ['measured', measuredCapacity({ 'not an id': workloadCurve(twoPoints, '40') })],
  ])('업무별 곡선의 %s 값이 규칙에 맞지 않으면, 오류다', (field, invalid) => {
    // Act
    const error = captureError(() => sizeGpus({ loads: single('1'), capacity: invalid }))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('measuredThroughputOf', () => {
  /** 응답 속도 20에서 초당 1,200토큰, 60에서 400토큰인 업무 곡선이다. 가동률 1의 월 처리량은 초당 토큰 × 2,628,000이다. */
  const curveAt = (operatingPoint: string): WorkloadCurve => ({
    curve: curveOf([
      ['20', '1200'],
      ['60', '400'],
    ]),
    operatingPoint: d(operatingPoint),
    approximated: false,
  })

  const measuredOf = (workloads: Readonly<Record<string, WorkloadCurve>>, utilization = '1') => ({
    workloads,
    utilization: d(utilization),
  })

  it('Σ 월 토큰 ÷ Σ(업무 월 토큰 ÷ 업무 처리량)이고, 조화 평균 처리량을 모든 업무에 적용하면, GPU 수가 같다', () => {
    // Arrange: chat은 운영점 20에서 월 3,153,600,000토큰, batch는 운영점 60에서 월 1,051,200,000토큰이다.
    const measured = measuredOf({ chat: curveAt('20'), batch: curveAt('60') })
    const loads = [load('chat', '3153600000'), load('batch', '1051200000')]

    // Act
    const throughput = measuredThroughputOf(measured, loads)

    // Assert: 4,204,800,000 ÷ (1 + 1) = 2,102,400,000이다.
    expect(throughput?.toString()).toBe('2102400000')
    const byCurves = sizeGpus({
      loads,
      capacity: { headroomFactor: d('1'), gpusPerUnit: d('1'), measured },
    })
    const byCommon = sizeGpus({
      loads,
      capacity: {
        headroomFactor: d('1'),
        gpusPerUnit: d('1'),
        throughput: { tokensPerGpuPerMonth: throughput as Decimal, source: 'estimated' },
      },
    })
    expect(byCurves.status === 'calculated' && byCurves.exactGpus.toString()).toBe('2')
    expect(byCommon.status === 'calculated' && byCommon.exactGpus.toString()).toBe('2')
  })

  it('업무별 처리량이 모두 같으면, 공통 처리량이고, 다르면, 1토큰 단위로 반올림한다', () => {
    // Arrange
    const measured = measuredOf({ chat: curveAt('20'), batch: curveAt('60') }, '0.75')

    // Act: 같은 월 토큰의 조화 평균은 2 × 2,365,200,000 × 788,400,000 ÷ 3,153,600,000 = 1,182,600,000이다.
    const same = measuredThroughputOf(measured, [load('chat', '400000000')])
    const mixed = measuredThroughputOf(measured, [
      load('chat', '1000000000'),
      load('batch', '1000000000'),
    ])

    // Assert
    expect(same?.toString()).toBe('2365200000')
    expect(mixed?.toString()).toBe('1182600000')
  })

  it('응답 속도 목표가 있는 업무는 목표 응답 속도의 처리량을 사용한다', () => {
    // Arrange: 목표 40에서 초당 800토큰이다.
    const measured = measuredOf({ chat: curveAt('20') })

    // Act
    const throughput = measuredThroughputOf(measured, [
      load('chat', '1000000000', within10Seconds('400')),
    ])

    // Assert
    expect(throughput?.toString()).toBe('2102400000')
  })

  it.each<[string, readonly GpuLoad[]]>([
    ['곡선이 없는 업무', [load('chat', '1000'), load('research', '1000')]],
    ['측정 범위보다 빠른 목표', [load('chat', '1000', within10Seconds('700'))]],
    ['측정 범위보다 느린 목표', [load('chat', '1000', within10Seconds('100'))]],
    ['수요가 없는 부하', [load('chat', '0')]],
  ])('%s가 있으면, 값이 없다', (_label, loads) => {
    // Act
    const throughput = measuredThroughputOf(measuredOf({ chat: curveAt('20') }), loads)

    // Assert
    expect(throughput).toBeUndefined()
  })

  it('수요가 없는 업무는 곡선이 없어도, 제외한다', () => {
    // Act
    const throughput = measuredThroughputOf(measuredOf({ chat: curveAt('20') }), [
      load('chat', '1000'),
      load('research', '0'),
    ])

    // Assert
    expect(throughput?.toString()).toBe('3153600000')
  })
})
