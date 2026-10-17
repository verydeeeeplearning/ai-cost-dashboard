import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterpriseEvidenceRef,
  type EnterpriseQuantityUnit,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { TCA_CATEGORIES, type TcaCategory } from './cost-boundary-revision'

export const DECISION_MODEL_COST_POLICY = 'decision-model-costs/1' as const
export const DECISION_MODEL_ROLE_LABOR_COST_POLICY = 'decision-model-costs/3' as const
export const DECISION_MODEL_LABOR_COST_POLICY = 'decision-model-costs/2' as const
export const DECISION_MODEL_COST_ROW_KINDS = [
  'input_tokens',
  'output_tokens',
  'personnel',
  'fixed_cost',
] as const
export type DecisionModelCostRowKind = (typeof DECISION_MODEL_COST_ROW_KINDS)[number]
/** 분류는 명시 가정이며 근거 원문의 사실로 단정하지 않습니다. */
export interface DecisionModelFixedCostClassification {
  readonly categoryId: TcaCategory
  readonly policyVersion: string
  readonly reason: string
  readonly evidence: EnterpriseEvidenceRef
}
export interface DecisionModelCostSource {
  readonly format: 'ai-cost-dashboard/decision-model-cost-source'
  readonly version: 1 | 2 | 3
  readonly model: {
    readonly id: string
    readonly hash: string
    readonly sourceManifestHash: string
  }
  readonly sourceEvaluation: { readonly id: string; readonly fingerprint: string }
  readonly case: { readonly id: string; readonly revisionId: string }
  readonly alternativeRevisionId: string
  readonly projectionPolicyVersion:
    | typeof DECISION_MODEL_COST_POLICY
    | typeof DECISION_MODEL_LABOR_COST_POLICY
    | typeof DECISION_MODEL_ROLE_LABOR_COST_POLICY
  readonly analysisEngineArtifactHash: string
  readonly projectionHash: string
  readonly rowKind: DecisionModelCostRowKind
  readonly baseDemand: {
    readonly value: string
    readonly multiplier: string
    readonly total: string
    readonly unit: EnterpriseQuantityUnit
    readonly populationId: string
  }
  readonly costScope: 'direct_only'
  readonly recognitionBasis: 'period_cost'
  readonly purpose: 'conditional_operating_estimate'
  readonly fixedCostClassification: DecisionModelFixedCostClassification | null
}
export function assertDecisionModelCostSource(
  source: DecisionModelCostSource,
  scope: EnterpriseScope,
): void {
  const fail = (field: string): never => {
    throw new InvalidInputError(field, '고정 운영 모델의 직접비 추정 원천을 확인해야 합니다.')
  }
  for (const id of [
    source.model.id,
    source.sourceEvaluation.id,
    source.case.id,
    source.case.revisionId,
    source.alternativeRevisionId,
  ])
    assertEnterpriseUuid(id)
  for (const hash of [
    source.model.hash,
    source.model.sourceManifestHash,
    source.sourceEvaluation.fingerprint,
    source.analysisEngineArtifactHash,
    source.projectionHash,
  ])
    if (!/^[a-f0-9]{64}$/.test(hash)) fail('sourceDecisionModel.hash')
  if (
    source.format !== 'ai-cost-dashboard/decision-model-cost-source' ||
    !(
      (source.version === 1 && source.projectionPolicyVersion === DECISION_MODEL_COST_POLICY) ||
      (source.version === 2 &&
        source.projectionPolicyVersion === DECISION_MODEL_LABOR_COST_POLICY) ||
      (source.version === 3 &&
        source.projectionPolicyVersion === DECISION_MODEL_ROLE_LABOR_COST_POLICY)
    ) ||
    source.costScope !== 'direct_only' ||
    source.recognitionBasis !== 'period_cost' ||
    source.purpose !== 'conditional_operating_estimate' ||
    !DECISION_MODEL_COST_ROW_KINDS.includes(source.rowKind)
  )
    fail('sourceDecisionModel')
  const demand = source.baseDemand,
    value = parseEnterpriseDecimal(demand.value),
    multiplier = parseEnterpriseDecimal(demand.multiplier),
    total = parseEnterpriseDecimal(demand.total)
  if (
    value.isNegative() ||
    !multiplier.isPositive() ||
    !value.times(multiplier).equals(total) ||
    !['item', 'request'].includes(demand.unit) ||
    !demand.populationId.trim() ||
    demand.populationId.length > 200
  )
    fail('sourceDecisionModel.baseDemand')
  const classification = source.fixedCostClassification
  if (source.rowKind === 'fixed_cost' && classification === null)
    fail('sourceDecisionModel.fixedCostClassification')
  if (classification) {
    if (
      !TCA_CATEGORIES.includes(classification.categoryId) ||
      !classification.policyVersion.trim() ||
      classification.policyVersion.length > 200 ||
      !classification.reason.trim() ||
      classification.reason.length > 2000
    )
      fail('sourceDecisionModel.fixedCostClassification')
    assertEnterpriseEvidenceRef(classification.evidence, scope)
  }
}
