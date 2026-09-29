import { describe, expect, it } from 'vitest'
import {
  costStatusLabel,
  formatDelta,
  formatLocalDateTime,
  formatMoney,
  formatMoneyFull,
  formatPercent,
  formatTokens,
  periodRangeLabel,
  reasonText,
  requiredTierText,
  unconfirmedText,
  violationText,
} from '@/presentation/view-models/format'

const usd = (amount: string) => ({ amount, currency: 'USD' })

describe('formatMoney', () => {
  it.each<[string, string]>([
    ['22400', '$22.4K'],
    ['1744731.744', '$1.74M'],
    ['13887624.96', '$13.9M'],
    ['360', '$360'],
    ['0.72', '$0.72'],
    ['0', '$0'],
    ['-16440', '-$16.4K'],
  ])('금액 %s를 세 자리 유효숫자로 줄여 표기한다', (amount, expected) => {
    expect(formatMoney(usd(amount))).toBe(expected)
  })

  it('전체 금액은 센트 단위까지 자릿수 구분 기호와 함께 표기한다', () => {
    expect(formatMoneyFull(usd('1744731.744'))).toBe('$1,744,731.74')
  })

  it.each<[string, string]>([
    ['0.003118', '$0.00312'],
    ['0.0045', '$0.0045'],
    ['-0.0045', '-$0.0045'],
    ['0.123456', '$0.123'],
    ['0.5', '$0.50'],
  ])(
    '1 미만의 전체 금액 %s는 센트에서 반올림해 0으로 표기하지 않고 유효숫자 2~3자리로 표기한다',
    (amount, expected) => {
      expect(formatMoneyFull(usd(amount))).toBe(expected)
    },
  )

  it.each<[string, string]>([
    ['0.9995', '$1.00'],
    ['-0.9995', '-$1.00'],
    ['0.99995', '$1.00'],
    ['0.9994', '$0.999'],
  ])(
    '유효숫자 3자리로 반올림하면 1이 되는 전체 금액 %s는 1 이상 금액과 같은 형식으로 표기한다',
    (amount, expected) => {
      expect(formatMoneyFull(usd(amount))).toBe(expected)
    },
  )
})

describe('formatDelta', () => {
  it.each<[string, string]>([
    ['16440', '+$16.4K'],
    ['-12142893.216', '-$12.1M'],
    ['0', '$0'],
  ])('차이 %s에 증감 부호를 붙인다', (amount, expected) => {
    expect(formatDelta(usd(amount))).toBe(expected)
  })
})

describe('formatTokens', () => {
  it.each<[string, string]>([
    ['52325000000', '52.3B 토큰'],
    ['2323200000', '2.32B 토큰'],
    ['929280000', '929M 토큰'],
    ['0', '0 토큰'],
  ])('토큰 %s를 B·M 단위로 표기한다', (tokens, expected) => {
    expect(formatTokens(tokens)).toBe(expected)
  })
})

describe('formatPercent', () => {
  it.each<[string, string]>([
    ['0.861635220126', '86.2%'],
    ['-0.874367881547', '-87.4%'],
    ['0.8', '80%'],
  ])('비율 %s를 백분율로 표기한다', (ratio, expected) => {
    expect(formatPercent(ratio)).toBe(expected)
  })
})

describe('상태와 사유 표기', () => {
  it('비용 상태마다 다른 라벨을 사용한다', () => {
    expect(['calculated', 'unknown', 'not_applicable'].map(costStatusLabel)).toEqual([
      '산정',
      '미산정',
      '적용 불가',
    ])
  })

  it.each<[Parameters<typeof reasonText>[0], string]>([
    [
      { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] },
      '단가 없음: GPU 단가',
    ],
    [
      { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerSeat'] },
      '단가 없음: 좌석당 월 단가',
    ],
    [
      {
        status: 'unknown',
        reasonCode: 'INCOMPLETE_COMPONENTS',
        missingFields: ['inputPrice', 'throughputPerGpu'],
      },
      '일부 비용 미산정: 입력 토큰 단가, GPU당 월 처리량',
    ],
    [{ status: 'not_applicable', reasonCode: 'ZERO_ALLOCATION_WEIGHT' }, '배분할 사용량 없음'],
    [{ status: 'unknown', reasonCode: 'NEW_CODE', missingFields: [] }, 'NEW_CODE'],
  ])('미산정과 적용 불가 사유를 설명한다: %#', (cost, expected) => {
    expect(reasonText(cost)).toBe(expected)
  })

  it.each<[Parameters<typeof violationText>[0], string]>([
    [
      { code: 'TIER_INSUFFICIENT', required: 'flagship', offered: 'balanced' },
      '모델 등급 부족(Balanced)',
    ],
    [
      { code: 'DATA_CONSTRAINT', required: 'self_managed', offered: 'provider_managed' },
      '자체 관리 환경 필요',
    ],
    [
      { code: 'RESPONSE_SPEED_INSUFFICIENT', required: '50', offered: '42.857142857143' },
      '응답 속도 부족(최대 42.9 토큰/초)',
    ],
    [
      { code: 'USAGE_MODE_UNSUPPORTED', required: 'automated', offered: 'interactive' },
      '자동 실행 업무에 적용 불가',
    ],
    [
      { code: 'WORKLOAD_CURVE_MISSING', required: 'productivity', offered: 'research' },
      '해당 업무에 적용하지 않은 하드웨어',
    ],
  ])('조건 불충족 사유를 설명한다: %#', (violation, expected) => {
    expect(violationText(violation)).toBe(expected)
  })

  it.each([
    [{ code: 'RESPONSE_SPEED_UNCONFIRMED', required: '50' }, '응답 속도 확인 필요'],
    [{ code: 'SEAT_USAGE_LIMIT' }, '사용량 한도 초과분 제외'],
  ])('확인하지 못한 조건을 설명한다: %#', (condition, expected) => {
    expect(unconfirmedText(condition)).toBe(expected)
  })

  it('기간 범위는 첫 기간과 마지막 기간으로 표기한다', () => {
    expect(periodRangeLabel([{ label: '1년차' }, { label: '2년차' }, { label: '3년차' }])).toBe(
      '1년차~3년차 누적',
    )
    expect(periodRangeLabel([{ label: '1년차' }])).toBe('1년차')
  })
})

describe('requiredTierText', () => {
  it('최상위 등급은 등급 이름만 표시하고, 나머지 등급은 이상을 붙여 표시한다', () => {
    // Act
    const texts = ['basic', 'balanced', 'flagship'].map(requiredTierText)

    // Assert
    expect(texts).toEqual(['Basic 이상', 'Balanced 이상', 'Flagship'])
  })
})

describe('원화 금액 형식', () => {
  const krw = (amount: string) => ({ amount, currency: 'KRW' })

  it.each<[string, string]>([
    ['123000000', '₩1.23억'],
    ['46176000', '₩4620만'],
    ['1355050000000', '₩1.36조'],
    ['1.62606', '₩1.63'],
    ['-5824000', '-₩582만'],
  ])('원화 금액 %s를 ko-KR 형식의 세 자리 유효숫자로 줄여 표기한다', (amount, expected) => {
    expect(formatMoney(krw(amount))).toBe(expected)
  })

  it('원화 전체 금액은 원 단위로 표기하고, 100원 미만의 금액만 소수 둘째 자리까지 표기한다', () => {
    expect(formatMoneyFull(krw('30353120.525'))).toBe('₩30,353,121')
    expect(formatMoneyFull(krw('46176000'))).toBe('₩46,176,000')
    expect(formatMoneyFull(krw('1.62606'))).toBe('₩1.63')
    // 유효숫자 3자리로 반올림하면 1원이 되는 금액도 1원 이상 금액과 같은 형식으로 표기한다.
    expect(formatMoneyFull(krw('0.9995'))).toBe('₩1.00')
  })

  it.each<[string, string]>([
    ['1564.2', '₩1,564'],
    ['9999.4', '₩9,999'],
    ['-2500', '-₩2,500'],
  ])('1만 원 미만의 원화 금액 %s는 줄이지 않고 원 단위로 표기한다', (amount, expected) => {
    expect(formatMoney(krw(amount))).toBe(expected)
  })

  it('원화 차이 금액에 증감 부호를 붙인다', () => {
    expect(formatDelta(krw('21372000'))).toBe('+₩2140만')
  })
})

describe('formatLocalDateTime', () => {
  it('ISO 시각을 사용자 시간대의 연월일과 시분으로 표기한다', () => {
    // Arrange: 사용자 시간대의 2026-09-05 08:05를 ISO 문자열로 만든다.
    const iso = new Date(2026, 8, 5, 8, 5).toISOString()

    // Act & Assert
    expect(formatLocalDateTime(iso)).toBe('2026-09-05 08:05')
  })

  it('해석할 수 없는 시각은 받은 문자열을 그대로 표시한다', () => {
    expect(formatLocalDateTime('저장 시각 없음')).toBe('저장 시각 없음')
  })
})
