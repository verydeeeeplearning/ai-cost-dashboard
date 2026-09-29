import { describe, expect, it } from 'vitest'
import { InvalidArgumentError } from '@/domain/errors/domain-error'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import {
  FORBIDDEN_EXPRESSIONS,
  composeDecisionStatement,
  type DecisionStatementInput,
} from '@/domain/services/decision-statement'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { usd } from '../../../support/values'

const selection = [
  { workloadId: 'productivity', optionId: 'open-api-basic' },
  { workloadId: 'research', optionId: 'neocloud-a100' },
]

const statementInput = (
  overrides: Partial<DecisionStatementInput> = {},
): DecisionStatementInput => ({
  questionType: 'deployment_mix',
  gate: { status: 'recommend', reasons: [] },
  selection,
  total: calculatedCost(usd('14640')),
  conditions: [],
  ...overrides,
})

describe('composeDecisionStatement', () => {
  it('결론 표시 조건을 충족하면 권장 조합과 총비용을 구조화된 값으로 반환한다', () => {
    expect(composeDecisionStatement(statementInput())).toEqual({
      questionType: 'deployment_mix',
      status: 'recommend',
      recommendation: { selection, total: usd('14640') },
      conditions: [],
      reasons: [],
    })
  })

  it('비교 결과 상태에서는 권장 조합 없이 사유를 반환한다', () => {
    // Act
    const statement = composeDecisionStatement(
      statementInput({
        gate: {
          status: 'comparison_only',
          reasons: [{ code: 'INCOMPLETE_COST', subjects: ['research'] }],
        },
        total: unknownCost('MISSING_PRICE', ['outputPrice']),
      }),
    )

    // Assert
    expect(statement).toEqual({
      questionType: 'deployment_mix',
      status: 'comparison_only',
      conditions: [],
      reasons: [{ code: 'INCOMPLETE_COST', subjects: ['research'] }],
    })
  })

  it('조건부 결론은 권장 조합과 결론이 유지되는 조건을 함께 반환한다', () => {
    // Arrange
    const conditions = [
      { code: 'THROUGHPUT_AT_LEAST', subjectId: 'neocloud-a100', value: '4100000000' },
    ]

    // Act
    const statement = composeDecisionStatement(
      statementInput({
        gate: {
          status: 'conditional',
          reasons: [{ code: 'ESTIMATED_THROUGHPUT', subjects: ['neocloud-a100'] }],
        },
        conditions,
      }),
    )

    // Assert
    expect(statement.status).toBe('conditional')
    expect(statement.recommendation?.selection).toEqual(selection)
    expect(statement.conditions).toEqual(conditions)
  })

  it('가격 검증 전 사유가 있는 조건부 결론은 권장 조합과 PRICE_UNVERIFIED 사유를 함께 반환한다', () => {
    // Act
    const statement = composeDecisionStatement(
      statementInput({
        gate: {
          status: 'conditional',
          reasons: [{ code: 'PRICE_UNVERIFIED', subjects: ['2026-06-workbook'] }],
        },
      }),
    )

    // Assert
    expect(statement).toEqual({
      questionType: 'deployment_mix',
      status: 'conditional',
      recommendation: { selection, total: usd('14640') },
      conditions: [],
      reasons: [{ code: 'PRICE_UNVERIFIED', subjects: ['2026-06-workbook'] }],
    })
  })

  it('기준안 비교 결과가 산정 값이면 권장 조합에 절대 차이와 증감률을 포함한다', () => {
    // Act
    const statement = composeDecisionStatement(
      statementInput({
        baseline: compareWithBaseline(calculatedCost(usd('14640')), calculatedCost(usd('18300'))),
      }),
    )

    // Assert
    expect(statement.recommendation?.baseline?.difference.toString()).toBe('-3660 USD')
    expect(statement.recommendation?.baseline?.changeRate?.toString()).toBe('-0.2')
  })

  it('기준안이 0이면 증감률 없이 절대 차이만 포함한다', () => {
    // Act
    const statement = composeDecisionStatement(
      statementInput({
        baseline: compareWithBaseline(calculatedCost(usd('14640')), calculatedCost(usd('0'))),
      }),
    )

    // Assert
    expect(statement.recommendation?.baseline).toEqual({ difference: usd('14640') })
  })

  it('기준안 비교 결과가 미산정이면 권장 조합에 기준안 비교를 포함하지 않는다', () => {
    // Act
    const statement = composeDecisionStatement(
      statementInput({
        baseline: compareWithBaseline(
          calculatedCost(usd('14640')),
          unknownCost('MISSING_PRICE', ['outputPrice']),
        ),
      }),
    )

    // Assert
    expect(statement.recommendation).toEqual({ selection, total: usd('14640') })
  })

  it('결론은 문장 문자열을 포함하지 않고 구조화된 항목만 반환한다', () => {
    // Act
    const statement = composeDecisionStatement(statementInput())

    // Assert
    expect(Object.keys(statement).sort()).toEqual([
      'conditions',
      'questionType',
      'reasons',
      'recommendation',
      'status',
    ])
    const serialized = JSON.stringify(statement)
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
  })

  it('금지 표현 목록을 상수로 제공한다', () => {
    expect(FORBIDDEN_EXPRESSIONS).toEqual(['최적', '정확', '실시간', '검증 완료'])
  })

  it('결론 표시 상태인데 총비용이 산정 값이 아니면 오류다', () => {
    expect(() =>
      composeDecisionStatement(statementInput({ total: unknownCost('MISSING_PRICE', []) })),
    ).toThrow(InvalidArgumentError)
  })
})
