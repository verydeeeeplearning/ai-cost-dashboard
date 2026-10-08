import { describe, expect, it } from 'vitest'
import { evaluateOperatingSensitivity } from '@/domain/enterprise/sensitivity'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { workInput } from './operating-fixtures'
import { rational } from '../../../support/enterprise-acceptance/numeric-oracles'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'

describe('G16 독립 금전 C(q) 대사', () => {
  it('[G16] 통과율·검수·재시도·공통 수요마다 비용과 기준안 차이를 다시 계산한다', async () => {
    const usd = (amount: string) => Money.of(Decimal.parse(amount), 'USD')
    const configs = [600n, 648n, 700n, 950n].flatMap((q) =>
      [3n, 5n].flatMap((review) => [1, 2].map((retries) => ({ q, review, retries }))),
    )
    const alternatives = configs.map((c, index) => ({
      id: 'alternative-' + index,
      assumptions: {
        ...workInput,
        acceptedFraction: rational(c.q, 1000n),
        reviewMinutesPerItem: String(c.review),
        retryPolicy: { ...workInput.retryPolicy, maxAdditionalAttempts: c.retries },
      },
      inputPricePerMillion: usd('2'),
      outputPricePerMillion: usd('8'),
      humanPricePerMinute: usd('0.5'),
      additionalCost: usd('100'),
    }))
    const demands = [10_000n, 20_000n, 30_000n]
    const scenarios = demands.map((d, index) => ({
      id: 'demand-' + index,
      demand: { ...workInput.demand, value: String(d) },
      exchangeRate: '1300',
      sourceCurrency: 'USD',
      reportCurrency: 'KRW',
    }))
    const cost = (d: bigint, c: (typeof configs)[number]) => {
      const calls = c.retries === 1 ? (d * 11n) / 10n : (d * 111n) / 100n
      const minutes =
        d * c.review + (d * c.q * 3n) / 1000n + (d * (1000n - c.q) * 8n) / 1000n + 4800n
      // 3000*2/1M + 500*8/1M = 0.01 USD/call; 0.5 USD/min; 공통 FX1300.
      return { calls, minutes, cost: calls * 13n + minutes * 650n + 130_000n }
    }
    const actual = evaluateOperatingSensitivity(
      workInput.scope,
      alternatives,
      scenarios,
      alternatives[0]!.id,
    )
    expect(actual).toMatchObject({
      interpretation: 'scenario_range',
      claimBasis: 'conditional_cost',
    })
    const comparisons: unknown[] = []
    for (const [index, scenario] of actual.scenarios.entries()) {
      const d = demands[index]!,
        baseline = cost(d, configs[0]!)
      for (const [rowIndex, row] of scenario.alternatives.entries()) {
        const expected = cost(d, configs[rowIndex]!)
        expect(row.operating.calls.toString()).toBe(String(expected.calls))
        expect(row.operating.alternativeMinutes.toString()).toBe(String(expected.minutes))
        expect(row.cost.amount.toString()).toBe(String(expected.cost))
        expect(row.cost.currency).toBe('KRW')
        expect(row.differenceFromBaseline.amount.toString()).toBe(
          String(expected.cost - baseline.cost),
        )
        comparisons.push({
          demand: String(d),
          config: {
            q: String(configs[rowIndex]!.q),
            review: String(configs[rowIndex]!.review),
            retries: configs[rowIndex]!.retries,
          },
          expected: {
            calls: String(expected.calls),
            minutes: String(expected.minutes),
            cost: String(expected.cost),
            difference: String(expected.cost - baseline.cost),
          },
          actual: {
            calls: row.operating.calls.toString(),
            minutes: row.operating.alternativeMinutes.toString(),
            cost: row.cost.amount.toString(),
            difference: row.differenceFromBaseline.amount.toString(),
          },
        })
      }
    }
    const q600 = actual.scenarios[1]!.alternatives[0]!,
      q700 = actual.scenarios[1]!.alternatives[8]!
    expect(q600.cost.amount.toString()).not.toBe(q700.cost.amount.toString())
    expect(actual).not.toHaveProperty('fixedCostThreshold')
    await recordFollowup('variable-monetary-cost', {
      criterion: 'G16',
      dataMode: 'synthetic',
      customerObservation: false,
      independentFormula:
        'C(q)=calls(q)*13 KRW + minutes(q)*650 KRW +130000 KRW; calls includes bounded retry; review/fallback depends on q',
      inputs: {
        inputUSDPerMillion: '2',
        outputUSDPerMillion: '8',
        humanUSDPerMinute: '0.5',
        additionalUSD: '100',
        FX: '1300',
        inputTokensPerCall: '3000',
        outputTokensPerCall: '500',
      },
      comparisons,
      claimBasis: actual.claimBasis,
      interpretation: actual.interpretation,
      financialRealized: false,
    })
  })
})
