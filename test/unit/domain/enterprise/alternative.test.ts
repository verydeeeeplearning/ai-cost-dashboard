import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertAlternativeRevision } from '@/domain/enterprise/alternative'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { makeAlternative, uid } from './decision-fixtures'

describe('대안의 고정 실행·원천 비용', () => {
  it('고정 개정과 합성 가정을 보존한다', () => {
    expect(() => assertAlternativeRevision(makeAlternative(6))).not.toThrow()
  })
  it('혼합 구성의 같은 원천 사건과 포함 부모·자식의 중복 합산을 거부한다', () => {
    const alternative = makeAlternative(6)
    const component = alternative.components[0]!
    expect(() =>
      assertAlternativeRevision({
        ...alternative,
        components: [component, { ...component, id: uid(99) }],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertAlternativeRevision({
        ...alternative,
        components: [
          {
            ...component,
            costLines: [
              ...component.costLines,
              {
                ...component.costLines[0]!,
                id: uid(99),
                economicEventId: uid(98),
                includedInEconomicEventId: component.costLines[0]!.economicEventId,
              },
            ],
          },
        ],
      }),
    ).toThrow(InvalidInputError)
  })
  it('원통화가 다른 비용과 과거 실행을 가리키지 않는 latest 참조를 거부한다', () => {
    const alternative = makeAlternative(6)
    const component = alternative.components[0]!
    expect(() =>
      assertAlternativeRevision({
        ...alternative,
        components: [
          {
            ...component,
            costLines: [{ ...component.costLines[0]!, cost: calculatedCost(Money.zero('USD')) }],
          },
        ],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertAlternativeRevision({
        ...alternative,
        components: [
          {
            ...component,
            execution: {
              kind: 'calculation_run',
              calculationRunId: 'latest',
              scenarioRevisionId: uid(80),
              resultHash: 'a'.repeat(64),
            },
          },
        ],
      }),
    ).toThrow(InvalidInputError)
    expect(() => assertAlternativeRevision({ ...alternative, syntheticDependency: false })).toThrow(
      InvalidInputError,
    )
  })
})
