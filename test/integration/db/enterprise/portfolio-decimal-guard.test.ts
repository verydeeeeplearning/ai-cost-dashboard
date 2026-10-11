import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, sumCosts } from '@/domain/value-objects/cost-value'
import { enterpriseCostToDto } from '@/application/enterprise/mappers/alternative'

describe('portfolio legacy 규모의 SQL·Decimal 반올림 대사', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>
  beforeAll(async () => {
    fixture = await createInvestmentFixture('KRW', 'demo')
  }, 60_000)
  afterAll(async () => fixture?.database.close())
  it.each(['0.000000000001', '0.000000000003'])(
    '각 %s 두행×0.5를 먼저 half-even12로 처리한 뒤 합산합니다',
    async (amount) => {
      const raw = { status: 'calculated', value: { amount, currency: 'KRW' } }
      const scaled = calculatedCost(
        Money.of(Decimal.parse(amount), 'KRW').times(Decimal.parse('0.5')),
      )
      const actual = await fixture.database.client.query<{ result: unknown }>(
        "select portfolio_v2_sum_costs(jsonb_build_array(portfolio_v2_scaled_cost($1::jsonb,0.5,'KRW'),portfolio_v2_scaled_cost($1::jsonb,0.5,'KRW')),'KRW') result",
        [JSON.stringify(raw)],
      )
      expect(actual.rows[0]!.result).toEqual(enterpriseCostToDto(sumCosts([scaled, scaled])))
    },
  )
})
