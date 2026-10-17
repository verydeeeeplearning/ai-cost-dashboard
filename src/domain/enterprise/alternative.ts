import { InvalidInputError } from '@/domain/errors/domain-error'
import { type CostValue } from '@/domain/value-objects/cost-value'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseQuantity,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseQuantity,
  type EnterpriseRecognitionBasis,
  type EnterpriseScope,
  ENTERPRISE_RECOGNITION_BASES,
} from './context'
import {
  assertEnterpriseProvenance,
  assertEnterpriseRevision,
  type EnterpriseProvenance,
  type EnterpriseRevision,
} from './revision'
import { assertEnterpriseText, assertOptionalEnterpriseUuid } from './business-service'
import { assertWorkloadResultBinding, type WorkloadResultBinding } from './workload-result-binding'
import { assertDecisionTarget, type DecisionTarget } from './decision-case'
import {
  assertPublicEvidenceTransfer,
  type PublicEvidenceTransfer,
} from './public-evidence-selection'
import {
  assertAppliedEffectsOnce,
  nonnegativeOperatingDecimal,
  operatingFraction,
  type AppliedEffectRef,
} from './operating-model'

export type FixedEvaluationRunRef =
  | {
      readonly kind: 'calculation_run'
      readonly calculationRunId: string
      readonly scenarioRevisionId: string
      readonly resultHash: string
      readonly classificationBindingRevisionIds?: readonly string[]
    }
  | {
      readonly kind: 'economic_evaluation_run'
      readonly economicEvaluationRunId: string
      readonly resultHash: string
    }

export interface EnterpriseEconomicCostLine {
  readonly id: string
  readonly economicEventId: string
  readonly sourceLineKey: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly period: EnterprisePeriod
  readonly inclusion: 'included' | 'excluded' | 'unknown'
  readonly exclusionReason: string | null
  readonly includedInEconomicEventId: string | null
  readonly cost: CostValue
  readonly provenance: EnterpriseProvenance
}

export interface AlternativeComponent {
  readonly id: string
  readonly target: DecisionTarget | null
  readonly execution: FixedEvaluationRunRef | null
  readonly period: EnterprisePeriod
  readonly humanMinutes: string | null
  readonly appliedEffectRefs: readonly AppliedEffectRef[]
  readonly costLines: readonly EnterpriseEconomicCostLine[]
}

export type OutcomeDenominator =
  | {
      readonly status: 'calculated'
      readonly quantity: EnterpriseQuantity
      readonly definitionRevisionId: string
      readonly cohortComplete: boolean
      readonly measurementKind: 'joint_quality_slo' | 'completion' | 'draft_acceptance'
      readonly confidence: 'assumed' | 'observed'
    }
  | { readonly status: 'unknown' | 'not_applicable'; readonly reasonCode: string }

export interface AlternativeResponseTime {
  readonly valueMs: string
  readonly statistic: 'p95' | 'p99' | 'maximum' | 'mean' | 'median'
  readonly coverage: 'complete_lifecycle' | 'next_attempt_only' | 'unknown'
}

export interface AlternativeRevision extends EnterpriseScope, EnterpriseRevision {
  readonly caseRevisionId: string
  readonly name: string
  readonly changeType:
    | 'status_quo'
    | 'human'
    | 'saas'
    | 'api'
    | 'managed'
    | 'self_hosted'
    | 'hybrid'
    | 'reduce'
    | 'terminate'
    | 'defer'
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly outcomeDefinitionRevisionId: string | null
  readonly requirementRevisionId: string | null
  readonly costCoverage: 'direct_only' | 'full_tca' | 'unknown'
  readonly missingCostFields: readonly string[]
  readonly qualityRatio: string | null
  readonly responseTime?: AlternativeResponseTime
  readonly outcome: OutcomeDenominator
  readonly components: readonly AlternativeComponent[]
  readonly assumptions: readonly { readonly field: string; readonly statement: string }[]
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly syntheticDependency: boolean
  readonly workloadResultBindings?: readonly WorkloadResultBinding[]
  readonly publicEvidenceTransfer?: PublicEvidenceTransfer
}

export function assertFixedEvaluationRunRef(ref: FixedEvaluationRunRef): void {
  if (ref.kind === 'calculation_run') {
    assertEnterpriseUuid(ref.calculationRunId, 'calculationRunId')
    assertEnterpriseUuid(ref.scenarioRevisionId, 'scenarioRevisionId')
    const bindings = ref.classificationBindingRevisionIds ?? []
    const ids = new Set<string>()
    for (const id of bindings) {
      assertEnterpriseUuid(id, 'classificationBindingRevisionIds')
      if (ids.has(id.toLowerCase()))
        throw new InvalidInputError(
          'classificationBindingRevisionIds',
          '분류 근거 개정을 중복 참조할 수 없다.',
        )
      ids.add(id.toLowerCase())
    }
  } else if (ref.kind === 'economic_evaluation_run')
    assertEnterpriseUuid(ref.economicEvaluationRunId, 'economicEvaluationRunId')
  else
    throw new InvalidInputError(
      'execution.kind',
      '과거 계산 실행 또는 경제성 평가 실행을 명시해야 한다.',
    )
  if (!/^[a-f0-9]{64}$/.test(ref.resultHash))
    throw new InvalidInputError('resultHash', '고정 실행의 SHA-256 결과 해시가 필요하다.')
}

export function assertEnterpriseCostValue(cost: CostValue, currency: string): void {
  if (cost.status === 'calculated') {
    if (!(cost.value instanceof Money) || cost.value.currency !== currency)
      throw new InvalidInputError('cost.currency', '금액은 선언한 비교 통화와 같아야 한다.')
  } else if (cost.status === 'unknown') {
    if (!/^[A-Z][A-Z0-9_]*$/.test(cost.reasonCode) || !Array.isArray(cost.missingFields))
      throw new InvalidInputError('cost', '미확인 사유와 누락 항목이 필요하다.')
    if (
      cost.knownPartial !== undefined &&
      (!(cost.knownPartial instanceof Money) || cost.knownPartial.currency !== currency)
    )
      throw new InvalidInputError('cost.knownPartial', '부분합은 비교 통화의 금액이어야 한다.')
  } else if (cost.status !== 'not_applicable' || !/^[A-Z][A-Z0-9_]*$/.test(cost.reasonCode))
    throw new InvalidInputError('cost.status', '비용의 상태와 사유가 유효해야 한다.')
}

export function sameEnterprisePeriod(left: EnterprisePeriod, right: EnterprisePeriod): boolean {
  return (
    left.timeZone === right.timeZone &&
    Date.parse(left.start) === Date.parse(right.start) &&
    Date.parse(left.end) === Date.parse(right.end)
  )
}

export function assertAlternativeRevision(alternative: AlternativeRevision): void {
  if (alternative.publicEvidenceTransfer !== undefined)
    assertPublicEvidenceTransfer(alternative.publicEvidenceTransfer)
  assertEnterpriseRevision(alternative)
  assertSameEnterpriseScope(alternative, alternative)
  assertEnterpriseUuid(alternative.caseRevisionId, 'caseRevisionId')
  assertEnterpriseText(alternative.name, 'name', 100)
  assertEnterprisePeriod(alternative.period)
  if (
    !isCurrencyCode(alternative.currency) ||
    ![
      'status_quo',
      'human',
      'saas',
      'api',
      'managed',
      'self_hosted',
      'hybrid',
      'reduce',
      'terminate',
      'defer',
    ].includes(alternative.changeType) ||
    !['direct_only', 'full_tca', 'unknown'].includes(alternative.costCoverage)
  )
    throw new InvalidInputError('alternative', '대안의 변경 방식·비용 범위·통화가 유효해야 한다.')
  assertOptionalEnterpriseUuid(
    alternative.outcomeDefinitionRevisionId,
    'outcomeDefinitionRevisionId',
  )
  assertOptionalEnterpriseUuid(alternative.requirementRevisionId, 'requirementRevisionId')
  if (alternative.qualityRatio !== null) operatingFraction(alternative.qualityRatio, 'qualityRatio')
  if (alternative.responseTime !== undefined) {
    const response = alternative.responseTime
    if (
      !response ||
      !['p95', 'p99', 'maximum', 'mean', 'median'].includes(response.statistic) ||
      !['complete_lifecycle', 'next_attempt_only', 'unknown'].includes(response.coverage)
    )
      throw new InvalidInputError(
        'responseTime',
        '응답시간 통계와 전체 생애주기 범위를 명시해야 한다.',
      )
    nonnegativeOperatingDecimal(response.valueMs, 'responseTime.valueMs')
  }
  if (typeof alternative.syntheticDependency !== 'boolean')
    throw new InvalidInputError('syntheticDependency', '합성 의존을 명시해야 한다.')
  alternative.missingCostFields.forEach((field) => assertEnterpriseText(field, 'missingCostFields'))
  for (const assumption of alternative.assumptions) {
    assertEnterpriseText(assumption.field, 'assumption.field')
    assertEnterpriseText(assumption.statement, 'assumption.statement', 2000)
  }
  alternative.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, alternative))
  if (alternative.workloadResultBindings !== undefined) {
    if (alternative.workloadResultBindings.length > 100)
      throw new InvalidInputError('workloadResultBindings', '등록 결과 참조는 100개 이하입니다.')
    const seen = new Set<string>()
    for (const binding of alternative.workloadResultBindings) {
      assertWorkloadResultBinding(binding, alternative)
      const key = `${binding.result.kind}:${binding.result.revisionId.toLowerCase()}`
      if (
        seen.has(key) ||
        binding.definitionRevisionId.toLowerCase() !==
          alternative.outcomeDefinitionRevisionId?.toLowerCase() ||
        binding.requirementRevisionId.toLowerCase() !==
          alternative.requirementRevisionId?.toLowerCase() ||
        !sameEnterprisePeriod(binding.period, alternative.period)
      )
        throw new InvalidInputError(
          'workloadResultBindings',
          '같은 정의·요구·기간의 중복 없는 결과 참조가 필요합니다.',
        )
      seen.add(key)
    }
  }
  if (alternative.outcome.status === 'calculated') {
    const outcome = alternative.outcome
    assertEnterpriseQuantity(outcome.quantity)
    assertEnterpriseUuid(outcome.definitionRevisionId, 'outcome.definitionRevisionId')
    if (
      outcome.definitionRevisionId.toLowerCase() !==
        alternative.outcomeDefinitionRevisionId?.toLowerCase() ||
      !sameEnterprisePeriod(outcome.quantity.period, alternative.period) ||
      !['item', 'request'].includes(outcome.quantity.unit) ||
      typeof outcome.cohortComplete !== 'boolean' ||
      !['joint_quality_slo', 'completion', 'draft_acceptance'].includes(outcome.measurementKind) ||
      !['assumed', 'observed'].includes(outcome.confidence)
    )
      throw new InvalidInputError(
        'outcome',
        '결과는 같은 정의·기간과 명시적 완료 정책을 사용해야 한다.',
      )
  } else if (
    !['unknown', 'not_applicable'].includes(alternative.outcome.status) ||
    !/^[A-Z][A-Z0-9_]*$/.test(alternative.outcome.reasonCode)
  )
    throw new InvalidInputError('outcome', '결과 분모의 미확인·적용 불가 사유가 필요하다.')
  const componentIds = new Set<string>()
  const lineIds = new Set<string>()
  const eventBases = new Set<string>()
  const includedEvents = new Set<string>()
  const lines: EnterpriseEconomicCostLine[] = []
  const effects: AppliedEffectRef[] = []
  let syntheticDependency = false
  for (const component of alternative.components) {
    assertEnterpriseUuid(component.id, 'component.id')
    if (componentIds.has(component.id.toLowerCase()))
      throw new InvalidInputError('components', '구성 요소를 중복 참조할 수 없다.')
    componentIds.add(component.id.toLowerCase())
    assertEnterprisePeriod(component.period)
    if (
      Date.parse(component.period.start) < Date.parse(alternative.period.start) ||
      Date.parse(component.period.end) > Date.parse(alternative.period.end) ||
      component.period.timeZone !== alternative.period.timeZone
    )
      throw new InvalidInputError(
        'component.period',
        '구성 요소는 대안의 비교 기간 안에 있어야 한다.',
      )
    if (component.target !== null) assertDecisionTarget(component.target, alternative)
    if (component.execution !== null) assertFixedEvaluationRunRef(component.execution)
    if (component.humanMinutes !== null)
      nonnegativeOperatingDecimal(component.humanMinutes, 'humanMinutes')
    effects.push(...component.appliedEffectRefs)
    for (const line of component.costLines) {
      assertEnterpriseUuid(line.id, 'line.id')
      assertEnterpriseUuid(line.economicEventId, 'economicEventId')
      assertEnterpriseText(line.sourceLineKey, 'sourceLineKey')
      assertOptionalEnterpriseUuid(line.includedInEconomicEventId, 'includedInEconomicEventId')
      assertEnterprisePeriod(line.period)
      if (
        !sameEnterprisePeriod(line.period, component.period) ||
        !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) ||
        !['included', 'excluded', 'unknown'].includes(line.inclusion)
      )
        throw new InvalidInputError('costLines', '비용 표현의 기간·인식·포함 관계가 유효해야 한다.')
      if (line.inclusion === 'excluded')
        assertEnterpriseText(line.exclusionReason ?? '', 'exclusionReason')
      assertEnterpriseCostValue(line.cost, alternative.currency)
      assertEnterpriseProvenance(line.provenance)
      syntheticDependency ||= line.provenance.syntheticDependency
      if (lineIds.has(line.id.toLowerCase()))
        throw new InvalidInputError('costLines', '원천 비용 행을 중복 포함할 수 없다.')
      lineIds.add(line.id.toLowerCase())
      const key = `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`
      if (line.inclusion !== 'excluded' && eventBases.has(key))
        throw new InvalidInputError(
          'economicEventId',
          '같은 원천 사건의 같은 비용 표현을 여러 구성에 합산할 수 없다.',
        )
      if (line.inclusion !== 'excluded') eventBases.add(key)
      if (line.inclusion === 'included') includedEvents.add(key)
      lines.push(line)
    }
  }
  assertAppliedEffectsOnce(effects)
  for (const line of lines) {
    if (
      line.inclusion === 'included' &&
      line.includedInEconomicEventId !== null &&
      includedEvents.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`)
    )
      throw new InvalidInputError(
        'includedInEconomicEventId',
        '포함 부모 비용과 자식 비용을 동시에 더할 수 없다.',
      )
  }
  if (syntheticDependency && !alternative.syntheticDependency)
    throw new InvalidInputError(
      'syntheticDependency',
      '합성 입력의 의존 표시를 대안에서 제거할 수 없다.',
    )
}
