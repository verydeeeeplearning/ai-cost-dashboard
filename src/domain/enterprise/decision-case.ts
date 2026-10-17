import { InvalidInputError } from '@/domain/errors/domain-error'
import { isCurrencyCode } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  type EnterpriseRevision,
} from './revision'
import {
  assertBusinessService,
  assertEnterpriseText,
  assertOptionalEnterpriseUuid,
  assertUniqueEnterpriseUuids,
  type BusinessService,
} from './business-service'
import { nonnegativeOperatingDecimal, operatingFraction } from './operating-model'

export type DecisionCase = BusinessService

export type DecisionTarget = EnterpriseScope &
  (
    | { readonly type: 'service'; readonly serviceId: string; readonly serviceRevisionId: string }
    | {
        readonly type: 'resource'
        readonly resourceId: string
        readonly resourceRevisionId: string
      }
    | {
        readonly type: 'contract'
        readonly contractId: string
        readonly contractRevisionId: string
      }
    | {
        readonly type: 'portfolio'
        readonly portfolioId: string
        readonly portfolioRevisionId: string
      }
  )

export type DecisionConstraint =
  | {
      readonly id: string
      readonly kind: 'response_time_ms'
      readonly statistic: 'p95' | 'p99' | 'maximum'
      readonly threshold: string
      readonly operator: 'lte'
      readonly required: boolean
    }
  | {
      readonly id: string
      readonly kind: 'budget'
      /** 생략하면 전체 TCA 한도다. 직접비 한도는 명시적으로 지정해야 한다. */
      readonly costScope?: 'full_tca' | 'direct_only'
      readonly threshold: string
      readonly operator: 'lte' | 'gte'
      readonly required: boolean
    }
  | {
      readonly id: string
      readonly kind: 'human_minutes'
      readonly threshold: string
      readonly operator: 'lte' | 'gte'
      readonly required: boolean
    }
  | {
      readonly id: string
      readonly kind: 'quality'
      readonly threshold: string
      readonly operator: 'lte' | 'gte'
      readonly required: boolean
    }

export interface DecisionCaseRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly purpose: string
  readonly decisionType:
    | 'operating_model'
    | 'provider'
    | 'resource'
    | 'contract'
    | 'portfolio'
    | 'demand'
    | 'investment'
    | 'termination'
  readonly ownerRole: string
  readonly state: 'draft' | 'reviewing' | 'closed'
  readonly targets: readonly DecisionTarget[]
  readonly baselineAlternativeRevisionId: string | null
  readonly alternativeRevisionIds: readonly string[]
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly costBasis: 'cash' | 'period_cost'
  readonly outcomeDefinitionRevisionId: string | null
  readonly requirementRevisionId: string | null
  readonly costBoundaryRevisionId: string | null
  readonly deadline: string | null
  readonly reviewPolicyRevisionId: string | null
  readonly constraints: readonly DecisionConstraint[]
}

export const assertDecisionCase = assertBusinessService

/** 대안 평가와 별개로 사용자가 기록하는 불변 선택 사건이다. 예산·계약 집행을 뜻하지 않는다. */
export interface DecisionRecord extends EnterpriseScope {
  readonly id: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationContractVersion?: 'token-supply-chain/1'
  readonly selectionType: 'select' | 'defer' | 'reject'
  readonly selectedAlternativeRevisionId: string | null
  readonly reason: string
  readonly conditions: readonly string[]
  readonly recordedAt: string
  readonly recordedBy: string
  readonly supersedesRecordId: string | null
}

export interface DecisionRecordEvaluationRef extends EnterpriseScope {
  readonly evaluationRunId: string
  readonly caseRevisionId: string
  readonly alternativeRevisionIds: readonly string[]
  readonly evaluationContractVersion?: 'token-supply-chain/1'
  readonly executionEligibleAlternativeRevisionIds?: readonly string[]
}

export function assertDecisionRecord(
  record: DecisionRecord,
  evaluation: DecisionRecordEvaluationRef,
): void {
  assertSameEnterpriseScope(evaluation, record)
  assertEnterpriseUuid(record.id, 'record.id')
  assertEnterpriseUuid(record.caseRevisionId, 'caseRevisionId')
  assertEnterpriseUuid(record.evaluationRunId, 'evaluationRunId')
  if (
    record.evaluationContractVersion !== evaluation.evaluationContractVersion ||
    (record.evaluationContractVersion !== undefined &&
      record.evaluationContractVersion !== 'token-supply-chain/1')
  )
    throw new InvalidInputError(
      'evaluationContractVersion',
      '선택 사건과 고정 평가의 명시 형식이 같아야 합니다.',
    )
  assertUniqueEnterpriseUuids(evaluation.alternativeRevisionIds, 'alternativeRevisionIds')
  if (evaluation.executionEligibleAlternativeRevisionIds !== undefined)
    assertUniqueEnterpriseUuids(
      evaluation.executionEligibleAlternativeRevisionIds,
      'executionEligibleAlternativeRevisionIds',
    )
  if (
    record.caseRevisionId.toLowerCase() !== evaluation.caseRevisionId.toLowerCase() ||
    record.evaluationRunId.toLowerCase() !== evaluation.evaluationRunId.toLowerCase()
  )
    throw new InvalidInputError(
      'evaluationRunId',
      '선택 사건은 같은 안건의 고정 평가를 참조해야 한다.',
    )
  assertOptionalEnterpriseUuid(
    record.selectedAlternativeRevisionId,
    'selectedAlternativeRevisionId',
  )
  if (record.selectionType === 'select') {
    if (
      record.evaluationContractVersion === 'token-supply-chain/1' &&
      !evaluation.executionEligibleAlternativeRevisionIds?.some(
        (id) => id.toLowerCase() === record.selectedAlternativeRevisionId?.toLowerCase(),
      )
    )
      throw new InvalidInputError(
        'selectedAlternativeRevisionId',
        '현재 확인한 실행 적격 대안만 선택할 수 있습니다.',
      )
    if (
      record.selectedAlternativeRevisionId === null ||
      !evaluation.alternativeRevisionIds.some(
        (id) => id.toLowerCase() === record.selectedAlternativeRevisionId?.toLowerCase(),
      )
    )
      throw new InvalidInputError(
        'selectedAlternativeRevisionId',
        '선택한 대안은 고정 평가의 대안이어야 한다.',
      )
  } else if (
    !['defer', 'reject'].includes(record.selectionType) ||
    record.selectedAlternativeRevisionId !== null
  )
    throw new InvalidInputError('selectionType', '보류·거부 사건은 대안을 선택하지 않는다.')
  assertEnterpriseText(record.reason, 'reason', 2000)
  record.conditions.forEach((condition) => assertEnterpriseText(condition, 'condition', 1000))
  assertEnterpriseTimestamp(record.recordedAt, 'recordedAt')
  assertEnterpriseUuid(record.recordedBy, 'recordedBy')
  assertOptionalEnterpriseUuid(record.supersedesRecordId, 'supersedesRecordId')
  if (record.id.toLowerCase() === record.supersedesRecordId?.toLowerCase())
    throw new InvalidInputError('supersedesRecordId', '대체 사건은 자기 자신을 참조할 수 없다.')
}

export function decisionTargetRevision(target: DecisionTarget): {
  readonly entityId: string
  readonly revisionId: string
} {
  switch (target.type) {
    case 'service':
      return { entityId: target.serviceId, revisionId: target.serviceRevisionId }
    case 'resource':
      return { entityId: target.resourceId, revisionId: target.resourceRevisionId }
    case 'contract':
      return { entityId: target.contractId, revisionId: target.contractRevisionId }
    case 'portfolio':
      return { entityId: target.portfolioId, revisionId: target.portfolioRevisionId }
    default:
      throw new InvalidInputError(
        'target.type',
        '서비스·자원·계약·포트폴리오 대상 유형이 필요하다.',
      )
  }
}

export function assertDecisionTarget(target: DecisionTarget, scope: EnterpriseScope): void {
  assertSameEnterpriseScope(scope, target)
  assertEnterpriseRevisionRef(decisionTargetRevision(target))
}

export function assertDecisionCaseRevision(revision: DecisionCaseRevision): void {
  assertEnterpriseRevision(revision)
  assertSameEnterpriseScope(revision, revision)
  assertEnterpriseText(revision.name, 'name', 100)
  assertEnterpriseText(revision.purpose, 'purpose', 2000)
  assertEnterpriseText(revision.ownerRole, 'ownerRole')
  if (
    ![
      'operating_model',
      'provider',
      'resource',
      'contract',
      'portfolio',
      'demand',
      'investment',
      'termination',
    ].includes(revision.decisionType) ||
    !['draft', 'reviewing', 'closed'].includes(revision.state)
  )
    throw new InvalidInputError('decisionType', '안건 유형과 상태가 유효해야 한다.')
  assertEnterprisePeriod(revision.period)
  if (!isCurrencyCode(revision.currency) || !['cash', 'period_cost'].includes(revision.costBasis))
    throw new InvalidInputError('costBasis', '비교 통화와 현금·기간 원가 기준이 필요하다.')
  for (const field of [
    'baselineAlternativeRevisionId',
    'outcomeDefinitionRevisionId',
    'requirementRevisionId',
    'costBoundaryRevisionId',
    'reviewPolicyRevisionId',
  ] as const)
    assertOptionalEnterpriseUuid(revision[field], field)
  assertUniqueEnterpriseUuids(revision.alternativeRevisionIds, 'alternativeRevisionIds')
  if (
    revision.baselineAlternativeRevisionId !== null &&
    !revision.alternativeRevisionIds.some(
      (id) => id.toLowerCase() === revision.baselineAlternativeRevisionId?.toLowerCase(),
    )
  )
    throw new InvalidInputError(
      'baselineAlternativeRevisionId',
      '기준안은 고정 대안 목록에 있어야 한다.',
    )
  if (
    revision.state !== 'draft' &&
    (revision.targets.length === 0 ||
      revision.baselineAlternativeRevisionId === null ||
      revision.alternativeRevisionIds.length < 2)
  )
    throw new InvalidInputError(
      'alternativeRevisionIds',
      '검토 안건에는 대상·기준안과 2개 이상의 고정 대안이 필요하다.',
    )
  const targetIds = new Set<string>()
  for (const target of revision.targets) {
    assertDecisionTarget(target, revision)
    const key = `${target.type}:${decisionTargetRevision(target).entityId.toLowerCase()}`
    if (targetIds.has(key))
      throw new InvalidInputError('targets', '대상 자원을 중복 등록할 수 없다.')
    targetIds.add(key)
  }
  if (revision.deadline !== null) assertEnterpriseTimestamp(revision.deadline, 'deadline')
  const constraintIds = new Set<string>()
  for (const constraint of revision.constraints) {
    if (
      constraint.kind === 'budget'
        ? constraint.costScope !== undefined &&
          !['full_tca', 'direct_only'].includes(constraint.costScope)
        : Object.hasOwn(constraint, 'costScope')
    )
      throw new InvalidInputError(
        'constraint.costScope',
        '비용 범위는 예산 제약에만 지정할 수 있다.',
      )
    assertEnterpriseUuid(constraint.id, 'constraint.id')
    if (
      constraintIds.has(constraint.id.toLowerCase()) ||
      !['budget', 'human_minutes', 'quality', 'response_time_ms'].includes(constraint.kind) ||
      !['lte', 'gte'].includes(constraint.operator) ||
      typeof constraint.required !== 'boolean'
    )
      throw new InvalidInputError('constraints', '제약 유형·연산과 중복 없는 식별자가 필요하다.')
    constraintIds.add(constraint.id.toLowerCase())
    if (constraint.kind === 'response_time_ms') {
      if (
        !['p95', 'p99', 'maximum'].includes(constraint.statistic) ||
        constraint.operator !== 'lte' ||
        !parseEnterpriseDecimal(constraint.threshold).isPositive()
      )
        throw new InvalidInputError(
          'constraint.responseTime',
          '응답시간은 명시 통계와 양수 ms 상한이 필요하다.',
        )
    } else if (Object.hasOwn(constraint, 'statistic'))
      throw new InvalidInputError('constraint.statistic', '응답시간 제약에만 통계를 지정한다.')
    if (constraint.kind === 'quality')
      operatingFraction(constraint.threshold, 'constraint.threshold')
    else nonnegativeOperatingDecimal(constraint.threshold, 'constraint.threshold')
  }
}
