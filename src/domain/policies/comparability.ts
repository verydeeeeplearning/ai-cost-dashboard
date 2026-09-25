import {
  costBoundaryOf,
  type DeploymentOption,
  type GpuDeploymentOption,
} from '@/domain/entities/deployment-option'
import { COMPARABILITY_ISSUE_CODES } from '@/domain/shared/reason-codes'
import {
  COST_COMPONENTS,
  type CostBoundary,
  type CostComponent,
} from '@/domain/value-objects/cost-boundary'
import type { PricingCondition } from '@/domain/value-objects/pricing-condition'

/** 비교 조건 점검에 사용하는 대안의 계산 조건이다. */
export interface ComparisonSubject {
  readonly optionId: string
  /** GPU 대안의 단가 조건이다. API 대안은 GPU 단가 조건이 없다. */
  readonly pricingCondition?: PricingCondition
  readonly boundary: CostBoundary
  /** 비용 계산에 사용한 수요 기준의 ID다. 같은 수요량으로 계산한 대안은 같은 ID를 사용한다. */
  readonly demandBasisId: string
}

export interface ConditionEntry {
  readonly optionId: string
  readonly value: string
}

export interface PricingConditionIssue {
  readonly code: typeof COMPARABILITY_ISSUE_CODES.pricingCondition
  readonly entries: readonly ConditionEntry[]
}

export interface CostBoundaryIssue {
  readonly code: typeof COMPARABILITY_ISSUE_CODES.costBoundary
  readonly optionId: string
  /** 다른 대안은 포함하지만 이 대안의 비용에는 포함되지 않은 비용 요소다. */
  readonly missingComponents: readonly CostComponent[]
}

export interface DemandBasisIssue {
  readonly code: typeof COMPARABILITY_ISSUE_CODES.demandBasis
  readonly entries: readonly ConditionEntry[]
}

export type ComparabilityIssue = PricingConditionIssue | CostBoundaryIssue | DemandBasisIssue

export interface Comparability {
  readonly comparable: boolean
  readonly issues: readonly ComparabilityIssue[]
}

/** 배포 방식의 단가 조건과 비용 포함 범위를 비교 대상 형식으로 변환한다. */
export function comparisonSubjectOf(
  option: DeploymentOption,
  demandBasisId: string,
): ComparisonSubject {
  const subject: ComparisonSubject = {
    optionId: option.id,
    ...(option.kind === 'gpu' ? { pricingCondition: pricingConditionOf(option) } : {}),
    boundary: costBoundaryOf(option),
    demandBasisId,
  }
  return Object.freeze(subject)
}

/**
 * 대안들이 같은 조건으로 계산되었는지 점검한다. GPU 임대 단가 조건, 비용 포함 범위, 수요 기준을
 * 순서대로 확인하고, 다른 조건을 모두 반환한다. 구매 대안과 API 대안은 임대 단가 조건 비교에서 제외한다.
 */
export function checkComparability(subjects: readonly ComparisonSubject[]): Comparability {
  const issues: ComparabilityIssue[] = [
    ...pricingConditionIssues(subjects),
    ...costBoundaryIssues(subjects),
    ...demandBasisIssues(subjects),
  ]
  return Object.freeze({ comparable: issues.length === 0, issues: Object.freeze(issues) })
}

function pricingConditionOf(option: GpuDeploymentOption): PricingCondition {
  return option.acquisition.kind === 'rental' ? option.acquisition.pricingCondition : 'purchase'
}

function pricingConditionIssues(subjects: readonly ComparisonSubject[]): PricingConditionIssue[] {
  const entries = subjects.flatMap(({ optionId, pricingCondition }) =>
    pricingCondition === undefined || pricingCondition === 'purchase'
      ? []
      : [{ optionId, value: pricingCondition }],
  )
  return hasDifferentValues(entries)
    ? [
        Object.freeze({
          code: COMPARABILITY_ISSUE_CODES.pricingCondition,
          entries: freezeEntries(entries),
        }),
      ]
    : []
}

function costBoundaryIssues(subjects: readonly ComparisonSubject[]): CostBoundaryIssue[] {
  const coveredComponents = COST_COMPONENTS.filter((component) =>
    subjects.some(({ boundary }) => boundary[component] !== 'excluded'),
  )
  return subjects.flatMap(({ optionId, boundary }) => {
    const missingComponents = coveredComponents.filter(
      (component) => boundary[component] === 'excluded',
    )
    return missingComponents.length === 0
      ? []
      : [
          Object.freeze({
            code: COMPARABILITY_ISSUE_CODES.costBoundary,
            optionId,
            missingComponents: Object.freeze(missingComponents),
          }),
        ]
  })
}

function demandBasisIssues(subjects: readonly ComparisonSubject[]): DemandBasisIssue[] {
  const entries = subjects.map(({ optionId, demandBasisId }) => ({
    optionId,
    value: demandBasisId,
  }))
  return hasDifferentValues(entries)
    ? [
        Object.freeze({
          code: COMPARABILITY_ISSUE_CODES.demandBasis,
          entries: freezeEntries(entries),
        }),
      ]
    : []
}

function hasDifferentValues(entries: readonly ConditionEntry[]): boolean {
  return new Set(entries.map(({ value }) => value)).size > 1
}

function freezeEntries(entries: readonly ConditionEntry[]): readonly ConditionEntry[] {
  return Object.freeze(entries.map((entry) => Object.freeze(entry)))
}
