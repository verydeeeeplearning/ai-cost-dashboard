import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { FORMULA_IDS } from '@/domain/services/formula-ids'
import { monthlyThroughputOf } from '@/domain/services/throughput'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

describe('monthlyThroughputOf', () => {
  it('초당 1,000토큰을 가동률 75%로 월 처리량 1,971,000,000토큰으로 바꾼다', () => {
    // Act
    const result = monthlyThroughputOf({
      tokensPerSecondPerGpu: d('1000'),
      utilization: d('0.75'),
    })

    // Assert: 1,000 × 3,600초 × 730시간 × 0.75
    expect(result.tokensPerGpuPerMonth).toEqual(d('1971000000'))
  })

  it('처리량을 크게 잡지 않도록 1토큰 미만은 버린다', () => {
    // Act: 1,000.0001 × 3,600 × 730 × 0.75 = 1,971,000,197.1
    const result = monthlyThroughputOf({
      tokensPerSecondPerGpu: d('1000.0001'),
      utilization: d('0.75'),
    })

    // Assert
    expect(result.tokensPerGpuPerMonth).toEqual(d('1971000197'))
  })

  it('근거에 초당 처리량, 가동률과 출처, 시간 환산 가정을 기록한다', () => {
    // Act
    const { evidence } = monthlyThroughputOf({
      tokensPerSecondPerGpu: d('1000'),
      utilization: d('0.75'),
      utilizationSourceRef: 'Infra TCO!AD49',
    })

    // Assert
    expect(evidence).toEqual({
      formulaId: FORMULA_IDS.monthlyThroughput,
      inputs: [
        { name: 'tokensPerSecondPerGpu', value: '1000', unit: 'tokens/s' },
        { name: 'utilization', value: '0.75', unit: 'ratio', sourceRef: 'Infra TCO!AD49' },
      ],
      assumptions: [
        { code: 'SECONDS_PER_HOUR', value: '3600' },
        { code: 'HOURS_PER_MONTH', value: '730' },
      ],
    })
  })

  it.each([
    [
      '초당 처리량이 0',
      { tokensPerSecondPerGpu: '0', utilization: '0.75' },
      'tokensPerSecondPerGpu',
    ],
    ['가동률이 0', { tokensPerSecondPerGpu: '1000', utilization: '0' }, 'utilization'],
    ['가동률이 1 초과', { tokensPerSecondPerGpu: '1000', utilization: '1.01' }, 'utilization'],
  ])('%s이면 거부한다', (_, input, field) => {
    // Act
    const error = captureError(() =>
      monthlyThroughputOf({
        tokensPerSecondPerGpu: d(input.tokensPerSecondPerGpu),
        utilization: d(input.utilization),
      }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('가동률 100%는 허용한다', () => {
    expect(
      monthlyThroughputOf({ tokensPerSecondPerGpu: d('1'), utilization: d('1') })
        .tokensPerGpuPerMonth,
    ).toEqual(d('2628000'))
  })
})
