import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  evaluateOperatingSensitivity,
  differencePossibleRange,
  type OperatingSensitivityAlternative,
} from '@/domain/enterprise/sensitivity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { workInput } from './operating-fixtures'

const usd = (text: string) => Money.of(Decimal.parse(text), 'USD')
const alternatives: OperatingSensitivityAlternative[] = [
  {
    id: 'A',
    assumptions: { ...workInput },
    inputPricePerMillion: usd('2'),
    outputPricePerMillion: usd('4'),
    humanPricePerMinute: usd('0'),
    additionalCost: usd('0'),
  },
  {
    id: 'B',
    assumptions: { ...workInput, acceptedFraction: '0.6' },
    inputPricePerMillion: usd('3'),
    outputPricePerMillion: usd('4'),
    humanPricePerMinute: usd('0'),
    additionalCost: usd('0'),
  },
]

describe('공통 시나리오 민감도', () => {
  it('같은 수요와 환율에서 모든 대안을 함께 재계산한다', () => {
    const result = evaluateOperatingSensitivity(
      workInput.scope,
      alternatives,
      [
        {
          id: 'low',
          demand: workInput.demand,
          exchangeRate: '1000',
          sourceCurrency: 'USD',
          reportCurrency: 'KRW',
        },
        {
          id: 'high',
          demand: { ...workInput.demand, value: '40000' },
          exchangeRate: '1500',
          sourceCurrency: 'USD',
          reportCurrency: 'KRW',
        },
      ],
      'A',
    )
    expect(result.interpretation).toBe('scenario_range')
    expect(result.scenarios[0]!.alternatives.map((entry) => entry.cost.amount.toString())).toEqual([
      '176000',
      '242000',
    ])
    expect(result.scenarios[1]!.alternatives.map((entry) => entry.cost.amount.toString())).toEqual([
      '528000',
      '726000',
    ])
    expect(
      result.scenarios[1]!.alternatives.map((entry) => entry.operating.inquiries.toString()),
    ).toEqual(['40000', '40000'])
    expect(result.differenceRanges[0]!.minimum.amount.toString()).toBe('66000')
    expect(result.differenceRanges[0]!.maximum.amount.toString()).toBe('198000')
  })

  it('독립 비용 구간의 가능한 차이를 신뢰구간으로 표시하지 않는다', () => {
    const result = differencePossibleRange(
      { minimum: usd('10000000'), maximum: usd('12000000') },
      { minimum: usd('11000000'), maximum: usd('13000000') },
    )
    expect(result.minimum.amount.toString()).toBe('-1000000')
    expect(result.maximum.amount.toString()).toBe('3000000')
    expect(result.interpretation).toBe('possible_range')
    expect('confidence' in result).toBe(false)
    expect('p10' in result).toBe(false)
  })

  it('무효 환율·중복 시나리오·다른 원통화와 누락 기준안을 거부한다', () => {
    const scenario = {
      id: 'one',
      demand: workInput.demand,
      exchangeRate: '1',
      sourceCurrency: 'USD',
      reportCurrency: 'KRW',
    }
    expect(() =>
      evaluateOperatingSensitivity(
        workInput.scope,
        alternatives,
        [{ ...scenario, exchangeRate: '0' }],
        'A',
      ),
    ).toThrow(InvalidInputError)
    expect(() =>
      evaluateOperatingSensitivity(workInput.scope, alternatives, [scenario, scenario], 'A'),
    ).toThrow(InvalidInputError)
    expect(() =>
      evaluateOperatingSensitivity(
        workInput.scope,
        [{ ...alternatives[0]!, additionalCost: Money.zero('EUR') }],
        [scenario],
        'A',
      ),
    ).toThrow(InvalidInputError)
    expect(() =>
      evaluateOperatingSensitivity(workInput.scope, alternatives, [scenario], 'missing'),
    ).toThrow(InvalidInputError)
  })
})
