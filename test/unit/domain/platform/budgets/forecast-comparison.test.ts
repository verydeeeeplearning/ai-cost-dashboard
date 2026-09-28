import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareForecast, forecastChangeKind } from '@/domain/platform/budgets/forecast-comparison'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { Decimal } from '@/domain/value-objects/decimal'
import { comparisonInputs, snapshotInput } from '../../../../support/budget-domain'

const inputs = () => comparisonInputs(createBaselineSnapshot(snapshotInput))
describe('승인 예산과 전망 비교', () => {
  it.each([
    'INCOMPLETE_RESULT',
    'CURRENCY_MISMATCH',
    'HORIZON_MISMATCH',
    'WORKLOAD_SCOPE_MISMATCH',
  ])('%s이면, 차단 사유만 반환하고 금액을 반환하지 않는다', (code) => {
    const { baseline, forecast } = inputs()
    const basis = forecast.basis!
    const changed = {
      ...forecast,
      ...(code === 'INCOMPLETE_RESULT' ? { completeness: 'incomplete' as const } : {}),
      basis: {
        ...basis,
        ...(code === 'CURRENCY_MISMATCH' ? { calculationCurrency: 'EUR' } : {}),
        ...(code === 'HORIZON_MISMATCH' ? { periods: [{ ...basis.periods[0]!, months: 6 }] } : {}),
        ...(code === 'WORKLOAD_SCOPE_MISMATCH' ? { workloadIds: ['other'] } : {}),
      },
    }
    const result = compareForecast(baseline, changed)
    expect(result.comparable).toBe(false)
    expect(result.issues).toContainEqual(expect.objectContaining({ code }))
    expect(result).not.toHaveProperty('periods')
    expect(result).not.toHaveProperty('cumulative')
  })
  it('비용 포함 범위나 단가 조건이 바뀌면, 금액과 바뀐 배포 방식·비용 항목을 함께 반환한다', () => {
    const { baseline, forecast } = inputs()
    const result = compareForecast(baseline, {
      ...forecast,
      basis: {
        ...forecast.basis!,
        pricingCondition: 'reserved_1_year',
        selection: { chat: 'gpu' },
        costScope: { chat: { token: 'calculated', software: 'calculated' } },
      },
    })
    expect(result.comparable).toBe(true)
    expect(result.notes).toContainEqual(
      expect.objectContaining({
        code: 'COST_SCOPE_CHANGED',
        details: expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              workloadId: 'chat',
              forecastOptionId: 'gpu',
              components: ['software'],
            }),
          ]),
        }),
      }),
    )
  })
  it.each([
    ['no_change', false, false, false],
    ['assumption_change', true, false, false],
    ['price_refresh', false, true, false],
    ['engine_change', false, false, true],
    ['mixed_change', true, true, true],
  ] as const)(
    '%s는 가정 해시·가격 릴리스·엔진 버전의 차이로 정한다',
    (kind, assumption, price, engine) => {
      const { baseline, forecast } = inputs()
      expect(
        forecastChangeKind(baseline, {
          ...forecast,
          basis: {
            ...forecast.basis!,
            assumptionHash: assumption ? 'changed' : forecast.basis!.assumptionHash,
          },
          catalogReleaseId: price ? 'release-two' : forecast.catalogReleaseId,
          engineVersion: engine ? 'engine-two' : forecast.engineVersion,
        }),
      ).toBe(kind)
    },
  )
  it('기간과 누적 금액의 차이는 전망에서 승인 스냅숏 금액을 뺀 값이다', () => {
    const { baseline, forecast } = inputs(),
      result = compareForecast(baseline, forecast)
    expect(result.comparable).toBe(true)
    if (!result.comparable) return
    expect(result.cumulative.difference).toMatchObject({
      status: 'calculated',
      value: { amount: Decimal.parse('10') },
    })
    expect(result.cumulative.changeRate).toMatchObject({
      status: 'calculated',
      value: Decimal.parse('0.1'),
    })
  })
  it('승인 금액이 0이면, 증감률은 적용 불가이며, 절대 차이는 계산한다', () => {
    const { baseline, forecast } = comparisonInputs(
      createBaselineSnapshot({
        ...snapshotInput,
        cumulative: '0',
        periods: [{ ...snapshotInput.periods[0]!, amount: '0' }],
      }),
    )
    const result = compareForecast(baseline, forecast)
    if (!result.comparable) throw new Error('비교할 수 있어야 한다')
    expect(result.cumulative.changeRate.status).toBe('not_applicable')
    expect(result.periods[0]!.changeRate.status).toBe('not_applicable')
  })
  it('10진 차이를 승인 금액에 더하면, 전망 금액과 같다', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        (approved, projected) => {
          const { baseline, forecast } = comparisonInputs(
            createBaselineSnapshot({
              ...snapshotInput,
              cumulative: String(approved),
              periods: [{ ...snapshotInput.periods[0]!, amount: String(approved) }],
            }),
          )
          const result = compareForecast(baseline, {
            ...forecast,
            cumulative: String(projected),
            periods: [{ periodId: 'Y1', amount: String(projected) }],
          })
          if (
            !result.comparable ||
            result.cumulative.difference.status !== 'calculated' ||
            result.cumulative.changeRate.status !== 'calculated'
          )
            throw new Error('산정 값이어야 한다')
          expect(
            Decimal.fromInteger(approved)
              .plus(result.cumulative.difference.value.amount)
              .toString(),
          ).toBe(String(projected))
          expect(result.cumulative.changeRate.value.toString()).toBe(
            Decimal.fromInteger(projected - approved)
              .dividedBy(Decimal.fromInteger(approved))
              .toString(),
          )
        },
      ),
    )
  })
})
