import { describe, expect, it } from 'vitest'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { snapshotInput } from '../../../../support/budget-domain'

describe('승인 금액 스냅숏', () => {
  it('계산 통화의 기간·누적 금액과 승인 당시 표시 통화·환율을 고정한다', () => {
    const source = structuredClone(snapshotInput),
      snapshot = createBaselineSnapshot(source)
    expect(snapshot).toMatchObject({
      calculationCurrency: 'USD',
      periods: [{ periodId: 'Y1', amount: '100' }],
      cumulative: '100',
      display: {
        currency: 'KRW',
        exchangeRate: '1400',
        periods: [{ periodId: 'Y1', amount: '140000' }],
      },
    })
    Object.assign(source.periods[0]!, { amount: '999' })
    Object.assign(source.display.periods[0]!, { amount: '999' })
    expect(snapshot.periods[0]!.amount).toBe('100')
    expect(snapshot.display.periods[0]!.amount).toBe('140000')
  })
  it.each(['period', 'cumulative', 'display'] as const)(
    '%s에 미산정 금액이 있으면, 스냅숏을 만들지 않는다',
    (kind) => {
      const input = {
        ...snapshotInput,
        ...(kind === 'period'
          ? { periods: [{ periodId: 'Y1', label: '1년차', amount: null }] }
          : {}),
        ...(kind === 'cumulative' ? { cumulative: null } : {}),
        ...(kind === 'display' ? { display: { ...snapshotInput.display, cumulative: null } } : {}),
      }
      expect(() => createBaselineSnapshot(input)).toThrow(
        expect.objectContaining({ code: 'RUN_INCOMPLETE' }),
      )
    },
  )
})
