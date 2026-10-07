import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculateAssistedOperatingTime,
  calculateHumanTimeBreakEvenFraction,
  personMinutesToDisplayHours,
} from '@/domain/enterprise/operating-time'
import { workInput } from './operating-fixtures'

describe('사람·AI 업무 원량', () => {
  it('고유 문의와 청구 호출·토큰을 구분한다', () => {
    const result = calculateAssistedOperatingTime(workInput)
    expect(result.inquiries.toString()).toBe('20000')
    expect(result.calls.toString()).toBe('22000')
    expect(result.inputTokens.toString()).toBe('66000000')
    expect(result.outputTokens.toString()).toBe('11000000')
    expect(result.acceptedItems.toString()).toBe('14000')
    expect(result.fallbackItems.toString()).toBe('6000')
  })

  it.each([
    ['0.7', '154800', '5200'],
    ['0.6', '164800', '-4800'],
    ['0.648', '160000', '0'],
  ])(
    '같은 모집단의 q=%s 공수를 분으로 보존한다',
    (acceptedFraction, alternativeMinutes, netMinutes) => {
      const result = calculateAssistedOperatingTime({ ...workInput, acceptedFraction })
      expect(result.baselineMinutes.toString()).toBe('160000')
      expect(result.alternativeMinutes.toString()).toBe(alternativeMinutes)
      expect(result.netMinutes.toString()).toBe(netMinutes)
      expect(result.acceptedItems.plus(result.fallbackItems).equals(result.inquiries)).toBe(true)
    },
  )

  it('사람 시간 임계값을 경제성 손익분기와 구분하고 시간은 마지막에 변환한다', () => {
    const threshold = calculateHumanTimeBreakEvenFraction(workInput)
    expect(threshold.status).toBe('within_range')
    if (threshold.status === 'within_range') expect(threshold.fraction.toString()).toBe('0.648')
    expect(
      personMinutesToDisplayHours(calculateAssistedOperatingTime(workInput).netMinutes).toString(),
    ).toBe('86.666666666667')
  })

  it.each([
    { acceptedFraction: '1.1' },
    { acceptedFraction: '-0.1' },
    { reviewMinutesPerItem: '-1' },
    { inputTokensPerCall: 'NaN' },
    { operationsMinutes: '-1' },
  ])('무효 공수와 채택률을 거부한다: %j', (change) => {
    expect(() => calculateAssistedOperatingTime({ ...workInput, ...change })).toThrow(
      InvalidInputError,
    )
  })

  it('재시도 상한과 고유 문의 단위를 검사한다', () => {
    expect(() =>
      calculateAssistedOperatingTime({
        ...workInput,
        retryPolicy: { ...workInput.retryPolicy, maxAdditionalAttempts: Infinity },
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      calculateAssistedOperatingTime({
        ...workInput,
        demand: { ...workInput.demand, unit: 'token' },
      }),
    ).toThrow(InvalidInputError)
    expect(
      calculateAssistedOperatingTime({
        ...workInput,
        retryPolicy: { ...workInput.retryPolicy, maxAdditionalAttempts: 2 },
      }).calls.toString(),
    ).toBe('22200')
  })

  it('동일 채택 효과를 엔진과 원장에 반복 적용하지 않는다', () => {
    expect(() =>
      calculateAssistedOperatingTime({
        ...workInput,
        appliedEffectRefs: [
          { effectId: 'accepted-editing', appliedBy: 'engine' },
          { effectId: 'accepted-editing', appliedBy: 'ledger' },
        ],
      }),
    ).toThrow(InvalidInputError)
  })

  it('기울기가 없는 공수 함수와 수요 0은 임계값을 만들지 않는다', () => {
    expect(
      calculateHumanTimeBreakEvenFraction({ ...workInput, acceptedAdjustmentMinutesPerItem: '8' })
        .status,
    ).toBe('no_unique_threshold')
    expect(
      calculateHumanTimeBreakEvenFraction({
        ...workInput,
        demand: { ...workInput.demand, value: '0' },
      }).status,
    ).toBe('no_unique_threshold')
  })
})
