import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertEnterpriseProvenance,
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  type EnterpriseProvenance,
  type EnterpriseRevision,
} from '@/domain/enterprise/revision'
import { type CostComponent } from '@/domain/value-objects/cost-boundary'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { type TcaCategory } from './cost-boundary-revision'
import { assertUnitChargeLine, type UnitChargeLine } from './unit-charge-line'
import {
  assertDecisionFactCostSource,
  type DecisionFactCostSource,
} from './decision-fact-cost-source'
import {
  assertDecisionModelCostSource,
  type DecisionModelCostSource,
} from './decision-model-cost-source'

export const TCA_LEGACY_COMPONENTS = {
  model_api: ['compute'],
  ai_seats: ['software'],
  compute: ['compute'],
  facility_energy: ['facility'],
  data_search: ['compute', 'software'],
  platform: ['software'],
  personnel: ['personnel'],
  security_controls: ['software', 'personnel'],
  model_development: ['compute', 'personnel'],
  change_management: ['personnel', 'software'],
  maintenance_support: ['maintenance'],
} as const satisfies Readonly<Record<TcaCategory, readonly CostComponent[]>>

export interface CostLineRevision extends EnterpriseScope, EnterpriseRevision {
  readonly sourceDecisionModel?: DecisionModelCostSource
  readonly sourceDecisionFact?: DecisionFactCostSource
  readonly unitCharge?: UnitChargeLine
  readonly boundaryRevisionId: string
  readonly economicEventId: string
  readonly sourceLineKey: string
  readonly categoryId: TcaCategory
  readonly legacyComponent: CostComponent
  readonly tags: readonly string[]
  readonly origin:
    'engine_projection' | 'public_rate_estimate' | 'organization_record' | 'manual_assumption'
  readonly provenance: EnterpriseProvenance
  readonly evidenceLevel: 'observed' | 'reported' | 'reference' | 'assumed' | 'mixed'
  readonly chargeType: 'charge' | 'tax' | 'credit' | 'refund' | 'adjustment'
  readonly originalAmount: CostValue
  readonly fx: {
    readonly revisionId: string
    readonly fromCurrency: string
    readonly toCurrency: string
    readonly rate: string
  } | null
  readonly quantity: { readonly value: string; readonly unit: string } | null
  readonly rate: Money | null
  readonly rateUnitQuantity: string | null
  readonly servicePeriod: EnterprisePeriod
  readonly cashDate: string | null
  readonly recognitionPolicy: 'as_reported' | 'calendar_days' | 'equal_months'
  readonly recurrence: 'one_time' | 'recurring' | 'metered'
  readonly inclusion:
    'separate' | 'included_in_other' | 'allocation_decomposition' | 'excluded' | 'unresolved'
  readonly includedInLineId: string | null
  readonly scope:
    | { readonly kind: 'unallocated' }
    | { readonly kind: 'direct_workload'; readonly projectWorkloadId: string }
    | {
        readonly kind: 'shared_pool'
        readonly resourceId: string
        readonly resourceRevisionId: string
      }
  readonly ownerRole: string
  readonly taxRecoverable: boolean | null
  readonly sourceProjection?: { readonly projectionId: string; readonly rowKey: string }
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly assumptions: readonly string[]
}
export function knownLineAmount(value: CostValue): Money | undefined {
  return value.status === 'calculated'
    ? value.value
    : value.status === 'unknown'
      ? value.knownPartial
      : undefined
}
export function assertCostLineRevision(line: CostLineRevision): void {
  assertEnterpriseScope(line)
  assertEnterpriseRevision(line)
  assertEnterpriseProvenance(line.provenance)
  if (![1, 2, 3, 4].includes(line.schemaVersion))
    throw new InvalidInputError('schemaVersion', '지원하지 않는 비용 행 형식이다.')
  if ((line.schemaVersion === 2) !== (line.unitCharge !== undefined))
    throw new InvalidInputError('unitCharge', 'v2에만 명시 단위 계산을 저장한다.')
  if ((line.schemaVersion === 3) !== (line.sourceDecisionFact !== undefined))
    throw new InvalidInputError('sourceDecisionFact', 'v3에만 자동 수집 원천을 고정합니다.')
  if ((line.schemaVersion === 4) !== (line.sourceDecisionModel !== undefined))
    throw new InvalidInputError(
      'sourceDecisionModel',
      'v4에만 고정 운영 모델의 조건부 직접비 원천을 저장합니다.',
    )
  if (line.sourceDecisionModel !== undefined) {
    const source = line.sourceDecisionModel
    assertDecisionModelCostSource(source, line)
    const category =
      source.rowKind === 'personnel'
        ? 'personnel'
        : source.rowKind === 'fixed_cost'
          ? source.fixedCostClassification!.categoryId
          : 'model_api'
    if (
      line.origin !== 'engine_projection' ||
      line.provenance.sourceKind !== 'user_assumption' ||
      line.evidenceLevel !== 'assumed' ||
      line.chargeType !== 'charge' ||
      !(
        line.originalAmount.status === 'calculated' ||
        ((source.version === 2 || source.version === 3) &&
          source.rowKind === 'personnel' &&
          line.originalAmount.status === 'unknown' &&
          ((line.originalAmount.reasonCode === 'EMPLOYER_BURDEN_UNCONFIRMED' &&
            line.originalAmount.missingFields.length === 1 &&
            line.originalAmount.missingFields[0] === 'employerBurden') ||
            (source.version === 3 &&
              line.originalAmount.reasonCode === 'LABOR_ROLE_PHASE_UNCONFIRMED' &&
              line.originalAmount.missingFields.every(
                (field) => field === 'employerBurden' || field.startsWith('rolePhase.'),
              ))) &&
          line.originalAmount.knownPartial !== undefined)
      ) ||
      line.evidence.length !== 0 ||
      line.sourceProjection !== undefined ||
      line.unitCharge !== undefined ||
      line.sourceDecisionFact !== undefined ||
      line.fx !== null ||
      line.quantity !== null ||
      line.rate !== null ||
      line.rateUnitQuantity !== null ||
      line.cashDate !== null ||
      line.recognitionPolicy !== 'as_reported' ||
      line.categoryId !== category ||
      line.inclusion !== 'separate' ||
      line.includedInLineId !== null ||
      line.scope.kind !== 'unallocated' ||
      line.assumptions.length === 0
    )
      throw new InvalidInputError(
        'sourceDecisionModel',
        '모델의 직접비 추정을 청구 원천·현금·재환산·다른 분류와 혼합할 수 없습니다.',
      )
  }
  if (line.sourceDecisionFact !== undefined) {
    assertDecisionFactCostSource(line.sourceDecisionFact)
    if (
      line.origin !== 'organization_record' ||
      line.evidence.length !== 0 ||
      line.sourceProjection !== undefined ||
      line.fx !== null ||
      line.quantity !== null ||
      line.rate !== null ||
      line.rateUnitQuantity !== null ||
      line.recognitionPolicy !== 'as_reported'
    )
      throw new InvalidInputError(
        'sourceDecisionFact',
        '고정 수집 원천과 다른 비용 생성·환산 경로를 혼합할 수 없습니다.',
      )
  }
  if (line.unitCharge !== undefined) {
    if (
      line.quantity !== null ||
      line.rate !== null ||
      line.rateUnitQuantity !== null ||
      line.fx !== null ||
      line.sourceProjection !== undefined
    )
      throw new InvalidInputError('unitCharge', '명시 계산과 구형 계산·환산을 중복 적용할 수 없다.')
    assertUnitChargeLine(line.unitCharge, line.originalAmount)
  }
  assertEnterpriseUuid(line.boundaryRevisionId, 'boundaryRevisionId')
  assertEnterpriseUuid(line.economicEventId, 'economicEventId')
  if (
    typeof line.sourceLineKey !== 'string' ||
    line.sourceLineKey.trim().length === 0 ||
    line.sourceLineKey.length > 200
  )
    throw new InvalidInputError('sourceLineKey', '원천 비용 행 식별자가 필요하다.')
  const components: readonly string[] | undefined = TCA_LEGACY_COMPONENTS[line.categoryId]
  const projectedSeatCompute =
    line.origin === 'engine_projection' &&
    line.sourceProjection !== undefined &&
    line.categoryId === 'ai_seats' &&
    line.legacyComponent === 'compute'
  if (!components?.includes(line.legacyComponent) && !projectedSeatCompute)
    throw new InvalidInputError(
      'legacyComponent',
      '관리 분류에 대응하는 기존 집계 요소 하나를 지정해야 한다.',
    )
  if (
    ![
      'engine_projection',
      'public_rate_estimate',
      'organization_record',
      'manual_assumption',
    ].includes(line.origin) ||
    !['observed', 'reported', 'reference', 'assumed', 'mixed'].includes(line.evidenceLevel) ||
    !['charge', 'tax', 'credit', 'refund', 'adjustment'].includes(line.chargeType) ||
    !['one_time', 'recurring', 'metered'].includes(line.recurrence) ||
    !['as_reported', 'calendar_days', 'equal_months'].includes(line.recognitionPolicy) ||
    ![
      'separate',
      'included_in_other',
      'allocation_decomposition',
      'excluded',
      'unresolved',
    ].includes(line.inclusion)
  )
    throw new InvalidInputError('line', '비용 행의 출처·인식·부호·포함 정책이 유효해야 한다.')
  if (line.originalAmount.status === 'calculated' && !(line.originalAmount.value instanceof Money))
    throw new InvalidInputError('originalAmount', '금액은 Money여야 한다.')
  if (
    line.originalAmount.status === 'unknown' &&
    (!/^[A-Z][A-Z0-9_]*$/.test(line.originalAmount.reasonCode) ||
      !Array.isArray(line.originalAmount.missingFields))
  )
    throw new InvalidInputError('originalAmount', '미산정 사유와 누락 항목이 필요하다.')
  if (!['calculated', 'unknown', 'not_applicable'].includes(line.originalAmount.status))
    throw new InvalidInputError('originalAmount', '금액 상태가 유효하지 않다.')
  const known = knownLineAmount(line.originalAmount)
  if (
    known !== undefined &&
    (!(known instanceof Money) ||
      (['charge', 'tax'].includes(line.chargeType) && known.isNegative()) ||
      (['credit', 'refund'].includes(line.chargeType) && known.amount.isPositive()))
  )
    throw new InvalidInputError(
      'chargeType',
      '금액 부호는 청구·세금·크레딧·환불 유형과 일치해야 한다.',
    )
  assertEnterprisePeriod(line.servicePeriod)
  if (line.cashDate !== null) assertEnterpriseTimestamp(line.cashDate, 'cashDate')
  if (line.includedInLineId !== null)
    assertEnterpriseUuid(line.includedInLineId, 'includedInLineId')
  if (
    ['included_in_other', 'allocation_decomposition'].includes(line.inclusion) !==
    (line.includedInLineId !== null)
  )
    throw new InvalidInputError('includedInLineId', '포함·분해 관계에만 부모 비용 행이 필요하다.')
  if (line.inclusion === 'included_in_other' && line.originalAmount.status !== 'not_applicable')
    throw new InvalidInputError(
      'originalAmount',
      '단가에 포함된 설명 행은 합산 금액 대신 적용 불가 상태를 사용한다.',
    )
  if (line.scope.kind === 'direct_workload')
    assertEnterpriseUuid(line.scope.projectWorkloadId, 'projectWorkloadId')
  else if (line.scope.kind === 'shared_pool')
    assertEnterpriseRevisionRef({
      entityId: line.scope.resourceId,
      revisionId: line.scope.resourceRevisionId,
    })
  else if (line.scope.kind !== 'unallocated')
    throw new InvalidInputError('scope', '비용의 직접·공유·미배분 범위를 지정해야 한다.')
  if (
    typeof line.ownerRole !== 'string' ||
    line.ownerRole.trim().length === 0 ||
    line.ownerRole.length > 200
  )
    throw new InvalidInputError('ownerRole', '담당 역할이 필요하다.')
  if (line.taxRecoverable !== null && typeof line.taxRecoverable !== 'boolean')
    throw new InvalidInputError(
      'taxRecoverable',
      '세금 회수 가능 여부를 명시하거나 미확인으로 둔다.',
    )
  line.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, line))
  if (line.origin === 'manual_assumption' && line.assumptions.length === 0)
    throw new InvalidInputError('assumptions', '수동 가정의 설명이 필요하다.')
  if (line.sourceProjection !== undefined) {
    assertEnterpriseUuid(line.sourceProjection.projectionId, 'sourceProjection.projectionId')
    if (
      line.origin !== 'engine_projection' ||
      !/^[a-f0-9]{64}$/.test(line.sourceProjection.rowKey) ||
      line.evidence.length !== 0 ||
      line.provenance.syntheticDependency !== true ||
      line.evidenceLevel !== 'assumed'
    )
      throw new InvalidInputError(
        'sourceProjection',
        '고정 계획 투영은 등록 proof와 합성 가정 분류가 필요하다.',
      )
  }
  if (
    line.origin !== 'manual_assumption' &&
    line.evidence.length === 0 &&
    line.sourceProjection === undefined &&
    line.sourceDecisionFact === undefined &&
    line.sourceDecisionModel === undefined
  )
    throw new InvalidInputError('evidence', '계산·공시·조직 비용에는 고정 근거가 필요하다.')
  if (
    ['observed', 'reported'].includes(line.evidenceLevel) &&
    ['public_rate_estimate', 'manual_assumption'].includes(line.origin)
  )
    throw new InvalidInputError(
      'evidenceLevel',
      '공개 추정과 수동 가정을 고객 관측·보고 비용으로 바꿀 수 없다.',
    )
  for (const text of [...line.tags, ...line.assumptions])
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > 2000)
      throw new InvalidInputError('assumptions', '태그와 가정 설명은 비어 있을 수 없다.')
  const rateFields = [line.quantity, line.rate, line.rateUnitQuantity]
  if (rateFields.some((value) => value !== null) && !rateFields.every((value) => value !== null))
    throw new InvalidInputError('rate', '사용량·단가·단가 분모를 함께 지정해야 한다.')
  if (
    line.quantity !== null &&
    (parseEnterpriseDecimal(line.quantity.value).isNegative() ||
      line.quantity.unit.trim().length === 0 ||
      !parseEnterpriseDecimal(line.rateUnitQuantity!).isPositive())
  )
    throw new InvalidInputError('quantity', '사용량은 0 이상이며 단가 분모와 단위가 필요하다.')
  if (line.fx !== null) {
    assertEnterpriseUuid(line.fx.revisionId, 'fx.revisionId')
    if (!parseEnterpriseDecimal(line.fx.rate).isPositive())
      throw new InvalidInputError('fx.rate', '환산율은 양수여야 한다.')
  }
}
