import { describe, expect, it } from 'vitest'
import { calculateChargeAmount, type ChargeAmountInput } from '@/domain/tca/charge-units'
import { assertCostLineRevision } from '@/domain/tca/cost-line'
import {
  costLineRevisionSchema,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { fixture, money } from './ledger-fixture'

const input: ChargeAmountInput = {
  quantity: { value: '2000000', unit: { id: 'token', dimension: 'tokens' } },
  rate: {
    price: money('1200'),
    per: { quantity: '1000000', unit: { id: 'token', dimension: 'tokens' } },
  },
  currency: 'KRW',
  unitConversion: null,
  fxConversion: null,
}
function line(charge = input) {
  const calculation = calculateChargeAmount(charge)
  return {
    ...fixture().ledger.lines[0]!,
    schemaVersion: 2,
    originalAmount: calculation.cost,
    unitCharge: {
      format: 'ai-cost-dashboard/unit-charge' as const,
      version: 1 as const,
      input: charge,
      calculation,
      conversionFacts: [],
    },
  }
}
describe('단위 청구 비용행 v2의 서버 계산·불변 strict 계약', () => {
  it('명시 토큰 분모로 계산한 2400원을 v2로 strict 복원하고 기존 v1은 그대로 읽는다', () => {
    const value = line()
    expect(() => assertCostLineRevision(value)).not.toThrow()
    const saved = costLineRevisionSchema.parse(toTcaRevisionPayload(value))
    expect(saved.originalAmount).toEqual(calculatedCost(money('2400')))
    expect(
      costLineRevisionSchema.parse(toTcaRevisionPayload(fixture().ledger.lines[0]!)),
    ).not.toHaveProperty('unitCharge')
  })
  it.each([
    ['CHARGE_QUANTITY_MISSING', { ...input, quantity: null }],
    [
      'CHARGE_DENOMINATOR_INVALID',
      { ...input, rate: { ...input.rate!, per: { ...input.rate!.per!, quantity: '0' } } },
    ],
    [
      'CHARGE_DIMENSION_MISMATCH',
      { ...input, quantity: { value: '2', unit: { id: 'hour', dimension: 'duration' } } },
    ],
    [
      'CHARGE_UNIT_CONVERSION_REQUIRED',
      { ...input, quantity: { value: '2', unit: { id: 'million-token', dimension: 'tokens' } } },
    ],
    ['CHARGE_FX_REQUIRED', { ...input, currency: 'USD' }],
  ] as const)('누락·불일치 %s는 0원 대신 원래 사유를 저장한다', (reason, charge) => {
    const parsed = costLineRevisionSchema.parse(toTcaRevisionPayload(line(charge)))
    expect(parsed.originalAmount).toMatchObject({ status: 'unknown', reasonCode: reason })
  })
  it('계산 금액·exact rational·분모를 함께 검증하여 자기일치 외관의 다른 금액을 거부한다', () => {
    const value = line()
    expect(() =>
      assertCostLineRevision({ ...value, originalAmount: calculatedCost(money('2401')) }),
    ).toThrow()
    const raw = toTcaRevisionPayload(value) as {
      unitCharge: { calculation: { exactAmount: { numerator: string } } }
    }
    raw.unitCharge.calculation.exactAmount.numerator = '2401'
    expect(costLineRevisionSchema.safeParse(raw).success).toBe(false)
  })
  it('v1에 v2 자료를 주입하거나 레거시 FX·사용량을 동시에 지정할 수 없다', () => {
    expect(
      costLineRevisionSchema.safeParse(toTcaRevisionPayload({ ...line(), schemaVersion: 1 }))
        .success,
    ).toBe(false)
    expect(() =>
      assertCostLineRevision({
        ...line(),
        quantity: { value: '2', unit: 'token' },
        rate: money('1200'),
        rateUnitQuantity: '1',
      }),
    ).toThrow()
  })
})
