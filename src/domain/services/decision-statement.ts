import { InvalidArgumentError } from '@/domain/errors/domain-error'
import type {
  DecisionGate,
  DecisionGateReason,
  DecisionStatus,
} from '@/domain/policies/decision-gate'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { Money } from '@/domain/value-objects/money'
import type { BaselineComparison } from './baseline-comparison'

/** 결정 질문이다. 필요 예산, 배포 방식 선택, 비용 절감 기회 순서다. */
export const DECISION_QUESTION_TYPES = Object.freeze([
  'budget',
  'deployment_mix',
  'savings',
] as const)

export type DecisionQuestionType = (typeof DECISION_QUESTION_TYPES)[number]

/** 결론 문장과 화면 문구에 사용하지 않는 표현이다. */
export const FORBIDDEN_EXPRESSIONS = Object.freeze(['최적', '정확', '실시간', '검증 완료'] as const)

export interface WorkloadSelection {
  readonly workloadId: string
  readonly optionId: string
}

/** 결론이 유지되는 조건이다. 예를 들어 THROUGHPUT_AT_LEAST는 GPU당 월 처리량의 하한이다. */
export interface DecisionCondition {
  readonly code: string
  readonly subjectId: string
  /** 조건 값의 정규 문자열이다. */
  readonly value: string
}

export interface DecisionStatementInput {
  readonly questionType: DecisionQuestionType
  readonly gate: DecisionGate
  readonly selection: readonly WorkloadSelection[]
  readonly total: CostValue
  readonly conditions: readonly DecisionCondition[]
  readonly baseline?: BaselineComparison
}

export interface BaselineDifference {
  readonly difference: Money
  /** 기준안이 0이면 증감률이 없다. */
  readonly changeRate?: Decimal
}

export interface Recommendation {
  readonly selection: readonly WorkloadSelection[]
  readonly total: Money
  /** 기준안 비교 결과가 산정 값일 때만 포함한다. */
  readonly baseline?: BaselineDifference
}

/**
 * 결론은 문장 문자열이 아니라 구조화된 항목으로 구성한다. 화면은 규칙 템플릿으로 문장을 만든다.
 * comparison_only 상태에는 권장 조합이 없다.
 */
export interface DecisionStatement {
  readonly questionType: DecisionQuestionType
  readonly status: DecisionStatus
  readonly recommendation?: Recommendation
  readonly conditions: readonly DecisionCondition[]
  readonly reasons: readonly DecisionGateReason[]
}

/**
 * 결론 표시 조건 점검 결과에 따라 결론을 구성한다. 결론을 표시하는 상태이면 권장 조합과 총비용을
 * 포함하고, 결론을 표시하지 않는 상태이면 사유만 포함한다.
 */
export function composeDecisionStatement(input: DecisionStatementInput): DecisionStatement {
  const statement: DecisionStatement = {
    questionType: input.questionType,
    status: input.gate.status,
    ...(input.gate.status === 'comparison_only' ? {} : { recommendation: recommendationOf(input) }),
    conditions: Object.freeze([...input.conditions]),
    reasons: input.gate.reasons,
  }
  return Object.freeze(statement)
}

function recommendationOf(input: DecisionStatementInput): Recommendation {
  if (input.total.status !== 'calculated') {
    throw new InvalidArgumentError(
      `결론을 표시하는 상태에서는 총비용이 산정 값이어야 한다: ${input.total.status}`,
    )
  }
  const baseline = baselineDifferenceOf(input.baseline)
  const recommendation: Recommendation = {
    selection: Object.freeze([...input.selection]),
    total: input.total.value,
    ...(baseline === undefined ? {} : { baseline }),
  }
  return Object.freeze(recommendation)
}

function baselineDifferenceOf(
  comparison: BaselineComparison | undefined,
): BaselineDifference | undefined {
  if (comparison?.difference.status !== 'calculated') {
    return undefined
  }
  const { changeRate } = comparison
  const difference: BaselineDifference = {
    difference: comparison.difference.value,
    ...(changeRate.status === 'calculated' ? { changeRate: changeRate.value } : {}),
  }
  return Object.freeze(difference)
}
