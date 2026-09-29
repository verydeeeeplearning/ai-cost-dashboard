import { describe, expect, it } from 'vitest'
import type { HardwareTippingPointDto } from '@/application/dtos/decision-summary'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { hardwareTippingText } from '@/presentation/view-models/tipping-text'

const usd = (amount: string) => ({ amount, currency: 'USD' })
const cost = (amount: string) => ({ status: 'calculated' as const, value: usd(amount) })

const names = {
  optionName: (id: string) => ({ 'hw-b200': 'NeoCloud GPU · B200', api: 'Open API' })[id] ?? id,
  periodLabel: (id: string) => `기간 ${id}`,
}

/** 기간 Y3의 월 71.3B 토큰에서 B200(측정 곡선 GPU당 월 20.1B 토큰, 근사값)과 API를 비교한 결과다. */
const item = (overrides: Partial<HardwareTippingPointDto> = {}): HardwareTippingPointDto => ({
  optionId: 'hw-b200',
  apiOptionId: 'api',
  periodId: 'Y3',
  monthlyTokens: '71280000000',
  measured: { tokensPerGpuPerMonth: '20098253580', approximated: true },
  selfHostCost: cost('48597.5'),
  apiCost: cost('27799.2'),
  operatingCostPerMonth: cost('5000'),
  status: 'not_met',
  result: {
    status: 'found',
    tokensPerGpuPerMonth: '85600000000',
    selfHostCost: usd('27719.5'),
    apiCost: usd('27799.2'),
  },
  ...overrides,
})

describe('hardwareTippingText', () => {
  it('미충족이면, 측정 곡선 기준 월 비용이 API보다 높다고 알리고, 측정 처리량과 전환 기준을 함께 알린다', () => {
    // Act
    const text = hardwareTippingText(item(), names.optionName, names.periodLabel)

    // Assert
    expect(text).toEqual({
      name: 'NeoCloud GPU · B200',
      status: '미충족',
      details: [
        '기간 Y3 사용량(월 71.3B 토큰)에서 측정 곡선 기준 월 비용($48.6K)이 Open API의 월 비용($27.8K)보다 높다.',
        '측정 곡선의 처리량은 GPU당 월 20.1B 토큰(근사값)이다. 전환 기준은 GPU당 월 85.6B 토큰 이상이다.',
      ],
    })
  })

  it('충족이면, 측정 곡선 기준 월 비용이 API 이하라고 알리고, 근사값이 아니면, 근사 표시가 없다', () => {
    // Act
    const text = hardwareTippingText(
      item({
        status: 'met',
        selfHostCost: cost('14870'),
        measured: { tokensPerGpuPerMonth: '2680560000', approximated: false },
        result: {
          status: 'found',
          tokensPerGpuPerMonth: '1100000000',
          selfHostCost: usd('34580'),
          apiCost: usd('36000'),
        },
      }),
      names.optionName,
      names.periodLabel,
    )

    // Assert
    expect(text.status).toBe('충족')
    expect(text.details).toEqual([
      '기간 Y3 사용량(월 71.3B 토큰)에서 측정 곡선 기준 월 비용($14.9K)이 Open API의 월 비용($27.8K) 이하다.',
      '측정 곡선의 처리량은 GPU당 월 2.68B 토큰이다. 전환 기준은 GPU당 월 1.1B 토큰 이상이다.',
    ])
  })

  it('측정 곡선의 월 비용을 산정하지 못하면, 확인 필요와 사유를 알리고, 전환 기준은 그대로 알린다', () => {
    // Arrange: 측정 범위 밖 운영점이 있으면, 측정 곡선의 처리량(measured)이 없다.
    const outOfRange: HardwareTippingPointDto = {
      ...item({
        status: 'unknown',
        selfHostCost: {
          status: 'unknown',
          reasonCode: 'RESPONSE_SPEED_UNSUPPORTED',
          missingFields: ['throughputCurve'],
        },
      }),
      measured: undefined,
    }

    // Act
    const text = hardwareTippingText(outOfRange, names.optionName, names.periodLabel)

    // Assert
    expect(text.status).toBe('확인 필요')
    expect(text.details).toEqual([
      '측정 곡선 기준 월 비용을 산정하지 못했다(목표 응답 속도가 측정 범위 밖: 처리량 곡선).',
      '측정 범위 밖 운영점이 있어 측정 곡선의 처리량을 산정하지 못했다. 전환 기준은 GPU당 월 85.6B 토큰 이상이다.',
    ])
  })

  it('API의 월 비용을 산정하지 못하면, 확인 필요와 사유를 알린다', () => {
    // Act
    const text = hardwareTippingText(
      item({
        status: 'unknown',
        apiCost: { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['outputPrice'] },
      }),
      names.optionName,
      names.periodLabel,
    )

    // Assert
    expect(text.status).toBe('확인 필요')
    expect(text.details[0]).toBe('Open API의 월 비용을 산정하지 못했다(단가 없음: 출력 토큰 단가).')
  })

  it.each<{ result: HardwareTippingPointDto['result']; reason: string }>([
    {
      result: { status: 'not_found', reasonCode: 'FIXED_COST_EXCEEDS' },
      reason:
        '운영 고정비(월 $5K)만으로 API 월 비용 이상이어서 처리량을 높여도 자체 운영의 월 비용이 더 낮아지지 않는다.',
    },
    {
      result: { status: 'not_found', reasonCode: 'MIN_CAPACITY_COST_EXCEEDS' },
      reason:
        'GPU 최소 단위 비용과 운영 고정비의 합이 API 월 비용보다 커서 처리량을 높여도 자체 운영의 월 비용이 더 낮아지지 않는다.',
    },
    {
      result: { status: 'not_found', reasonCode: 'NOT_FOUND_IN_RANGE' },
      reason: '탐색 범위 안에서는 자체 운영의 월 비용이 더 낮아지는 처리량이 없다.',
    },
    {
      result: { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] },
      reason: '처리량 임계값을 계산할 수 없다(단가 없음: GPU 단가).',
    },
  ])(
    '전환 기준이 없으면, 측정 처리량과 사유를 알린다($result.reasonCode)',
    ({ result, reason }) => {
      // Act
      const text = hardwareTippingText(item({ result }), names.optionName, names.periodLabel)

      // Assert
      expect(text.details[1]).toBe(
        `측정 곡선의 처리량은 GPU당 월 20.1B 토큰(근사값)이다. ${reason}`,
      )
    },
  )

  it('문장에 금지 표현이 없다', () => {
    // Act
    const text = hardwareTippingText(item(), names.optionName, names.periodLabel)

    // Assert
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(text.details.join(' ')).not.toContain(expression)
    }
  })
})
