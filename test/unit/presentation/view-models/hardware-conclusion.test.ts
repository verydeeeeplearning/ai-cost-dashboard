import { describe, expect, it } from 'vitest'
import type {
  HardwareComparisonViewDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'
import {
  hardwareConclusionOf,
  splitHardwareRows,
} from '@/presentation/view-models/hardware-conclusion'

const usd = (amount: string) => ({ amount, currency: 'USD' })

function row(
  hardwareId: string,
  measurement: HardwareRowDto['measurement'],
  monthlyTotal?: string,
): HardwareRowDto {
  return {
    hardwareId,
    name: hardwareId.toUpperCase(),
    measurement,
    operating:
      monthlyTotal === undefined
        ? { status: 'out_of_range', range: { min: '10', max: '20' } }
        : { status: 'calculated', monthlyTotal: usd(monthlyTotal) },
  } as unknown as HardwareRowDto
}

function view(rows: readonly HardwareRowDto[], api?: string): HardwareComparisonViewDto {
  return {
    hardware: rows,
    ...(api === undefined
      ? {}
      : {
          apiBaseline: {
            optionId: 'api',
            name: 'Open API · Balanced',
            qualityTier: 'balanced',
            cost: { status: 'calculated', value: usd(api) },
            evidence: [],
          },
        }),
  } as unknown as HardwareComparisonViewDto
}

describe('splitHardwareRows', () => {
  it('측정 곡선 하드웨어와 추정 처리량 하드웨어를 나누고, 각 목록의 원래 순서를 유지한다', () => {
    // Act
    const { measured, estimated } = splitHardwareRows([
      row('b200', 'curve', '2'),
      row('a100', 'estimate', '1'),
      row('h100', 'curve', '3'),
    ])

    // Assert
    expect(measured.map(({ hardwareId }) => hardwareId)).toEqual(['b200', 'h100'])
    expect(estimated.map(({ hardwareId }) => hardwareId)).toEqual(['a100'])
  })
})

describe('hardwareConclusionOf', () => {
  it('측정 하드웨어가 API보다 낮으면, 가장 낮은 측정 하드웨어를 결론으로 표시하고, 추정값 대안은 비교하지 않는다', () => {
    // Act
    const text = hardwareConclusionOf(
      view(
        [row('a100', 'estimate', '100'), row('h100', 'curve', '900'), row('b200', 'curve', '800')],
        '1000',
      ),
    )

    // Assert
    expect(text).toBe(
      '이 조건에서는 측정 하드웨어 B200의 월 비용이 가장 낮다. 같은 등급 API Open API · Balanced보다 월 $200 낮다.',
    )
  })

  it('월 비용이 같으면, 같다고 표시한다', () => {
    expect(hardwareConclusionOf(view([row('b200', 'curve', '1000')], '1000'))).toBe(
      '이 조건에서는 측정 하드웨어 B200의 월 비용과 같은 등급 API Open API · Balanced의 월 비용이 같다.',
    )
  })

  it('API 대안이 없거나, 월 비용을 산정한 측정 하드웨어가 없으면 결론을 표시하지 않는다', () => {
    expect(hardwareConclusionOf(view([row('b200', 'curve', '1000')]))).toBeUndefined()
    expect(
      hardwareConclusionOf(view([row('b200', 'curve'), row('a100', 'estimate', '10')], '1000')),
    ).toBeUndefined()
  })
})
