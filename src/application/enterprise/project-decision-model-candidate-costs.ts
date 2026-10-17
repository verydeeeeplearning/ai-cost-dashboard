import { calculateDecisionRoleLabor } from '@/domain/enterprise/decision-role-labor'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { assertSameEnterpriseScope, parseEnterpriseDecimal } from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { prepareDecisionEstimation } from '@/domain/enterprise/decision-estimation-policy'
import {
  assertDecisionDemandModel,
  decisionDemandSegment,
  evaluateDecisionDemandPoint,
} from '@/domain/enterprise/decision-sensitivity-economics'
import { evaluateOperatingSensitivity } from '@/domain/enterprise/sensitivity'
import { evaluateInvestmentCashFlow } from '@/domain/enterprise/investment-cash-flow'
import {
  DECISION_MODEL_COST_POLICY,
  DECISION_MODEL_LABOR_COST_POLICY,
  DECISION_MODEL_ROLE_LABOR_COST_POLICY,
  assertDecisionModelCostSource,
  type DecisionModelCostSource,
  type DecisionModelCostRowKind,
  type DecisionModelFixedCostClassification,
} from '@/domain/tca/decision-model-cost-source'
import { TCA_LEGACY_COMPONENTS, knownLineAmount } from '@/domain/tca/cost-line'
import type { TcaCategory } from '@/domain/tca/cost-boundary-revision'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { decisionAnalysisLaborCost } from '@/domain/enterprise/decision-analysis-labor-cost'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from './decision-analysis-engine-artifact'
import { operatingToJson } from './dtos/operating-records'
import type {
  DecisionModelAlternativeCostProjection,
  DecisionModelCostProjection,
  DecisionModelCostProjectionSelection,
  DecisionModelCostLineDraft,
} from './dtos/decision-model-cost-projection'

/** 고정 입력의 접근 확인은 호출자의 같은 transaction에서 수행합니다. */
export async function projectDecisionModelCandidateCosts(
  fixed: DecisionAnalysisModel,
  selection: DecisionModelCostProjectionSelection,
  hasher: Hasher,
): Promise<DecisionModelCostProjection> {
  if (selection.recognitionBasis !== 'period_cost')
    throw new PlatformError('VALIDATION_REQUIRED', 'MODEL_PERIOD_COST_ONLY')
  assertDecisionDemandModel(fixed.model)
  const { policy } = prepareDecisionEstimation(fixed.policy)
  assertSameEnterpriseScope(fixed, fixed.model)
  assertSameEnterpriseScope(fixed, policy)
  const model = fixed.model,
    demandParameter = policy.parameters.find((p) => p.id === 'demand'),
    base = demandParameter?.values.base
  if (
    !(
      (fixed.version === 1 && fixed.modelPolicy === 'decision-analysis-model/1') ||
      (fixed.version === 2 && fixed.modelPolicy === 'decision-analysis-model/2') ||
      (fixed.version === 3 && fixed.modelPolicy === 'decision-analysis-model/3')
    ) ||
    policy.costScope !== 'direct_only' ||
    base === null ||
    base === undefined ||
    model.template.sourceCurrency !== model.template.reportCurrency ||
    model.template.exchangeRate !== '1' ||
    policy.currency !== model.template.reportCurrency ||
    !sameEnterprisePeriod(policy.period, model.template.demand.period) ||
    demandParameter?.unit !== model.axisUnit ||
    !['item', 'request'].includes(model.template.demand.unit)
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const segment = decisionDemandSegment(model, base)
  if (
    !segment ||
    (fixed.version === 1 && segment.alternatives.some((a) => a.laborBasis)) ||
    canonicalJson(segment.alternatives.map((a) => a.id)) !== canonicalJson(policy.alternativeIds)
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const selected = new Map<string, DecisionModelFixedCostClassification>()
  for (const entry of selection.fixedCostClassifications) {
    const { alternativeRevisionId, ...classification } = entry
    if (
      selected.has(alternativeRevisionId) ||
      !policy.alternativeIds.includes(alternativeRevisionId)
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const alternative = segment.alternatives.find((a) => a.id === alternativeRevisionId)
    if (
      !alternative?.fixedCash?.flows.some((flow) =>
        flow.evidence.some((ref) => canonicalJson(ref) === canonicalJson(classification.evidence)),
      )
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'CLASSIFICATION_EVIDENCE_NOT_IN_MODEL')
    selected.set(alternativeRevisionId, classification)
  }
  const totalDemand = parseEnterpriseDecimal(base)
    .times(parseEnterpriseDecimal(model.demandMultiplier))
    .toString()
  const baseDemand = {
    value: parseEnterpriseDecimal(base).toString(),
    multiplier: model.demandMultiplier,
    total: totalDemand,
    unit: model.template.demand.unit,
    populationId: model.template.demand.populationId,
  }
  const currency = model.template.reportCurrency,
    period = policy.period
  const common = {
    model: { id: fixed.id, hash: fixed.payloadHash, sourceManifestHash: fixed.sourceManifestHash },
    sourceEvaluation: {
      id: fixed.selection.evaluationRunId,
      fingerprint: fixed.evaluationFingerprint,
    },
    case: { id: fixed.selection.caseId, revisionId: fixed.selection.caseRevisionId },
    projectionPolicyVersion:
      fixed.version === 3
        ? DECISION_MODEL_ROLE_LABOR_COST_POLICY
        : fixed.version === 2
          ? DECISION_MODEL_LABOR_COST_POLICY
          : DECISION_MODEL_COST_POLICY,
    analysisEngineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    baseDemand,
    costScope: 'direct_only' as const,
    recognitionBasis: 'period_cost' as const,
    purpose: 'conditional_operating_estimate' as const,
  }
  const hash = (value: unknown) => hasher.sha256Hex(canonicalJson(operatingToJson(value)))
  const point = evaluateDecisionDemandPoint(model, segment, base, '1', policy.baselineAlternativeId)
  const alternatives: DecisionModelAlternativeCostProjection[] = []
  for (const alternative of segment.alternatives) {
    const oracle = point.find((p) => p.id === alternative.id)!.cost,
      classification = selected.get(alternative.id) ?? null
    const source = {
      ...common,
      alternativeRevisionId: alternative.id,
      fixedCostClassification: classification,
    }
    const laborPartial =
      (alternative.laborBasis || alternative.roleLaborBases) &&
      oracle.status === 'unknown' &&
      ['EMPLOYER_BURDEN_UNCONFIRMED', 'LABOR_ROLE_PHASE_UNCONFIRMED'].includes(oracle.reasonCode) &&
      oracle.knownPartial !== undefined
    if (
      (oracle.status !== 'calculated' && !laborPartial) ||
      !alternative.operating ||
      !alternative.fixedCash
    ) {
      const missing = oracle.status === 'unknown' ? oracle.missingFields : ['modelCost']
      const projectionHash = await hash({
        ...source,
        state: 'unknown',
        oracleTotal: oracle,
        missingFields: missing,
      })
      alternatives.push({
        alternativeRevisionId: alternative.id,
        projectionHash,
        status: 'unknown',
        rows: [],
        total: oracle,
        oracleTotal: oracle,
        unclassifiedFixedCost: null,
        missingFields: missing,
        eligibleForMaterialization: false,
      })
      continue
    }
    const fixedExpense = evaluateInvestmentCashFlow(alternative.fixedCash).cashTotal.times(
      Decimal.fromInteger(-1),
    )
    const evaluated = evaluateOperatingSensitivity(
      fixed,
      [
        {
          ...alternative.operating,
          ...(alternative.laborBasis || alternative.roleLaborBases
            ? { humanPricePerMinute: Money.zero(currency) }
            : {}),
          additionalCost: fixedExpense,
        },
      ],
      [
        {
          ...model.template,
          id: 'fixed-model-base',
          demand: { ...model.template.demand, value: totalDemand },
        },
      ],
      alternative.id,
    ).scenarios[0]!.alternatives[0]!
    const roleLabor = alternative.roleLaborBases
      ? calculateDecisionRoleLabor({
          period,
          assisted: {
            ...alternative.operating.assumptions,
            demand: { ...model.template.demand, value: totalDemand },
          },
          declaredRoles: alternative.rolePhaseBinding!.phases.map((item) => item.roleId),
          roles: alternative.roleLaborBases.map((basis) => ({
            basis,
            phases: basis.selection.phases!,
          })),
          syntheticDependency: model.syntheticDependency,
        })
      : null
    const laborCost = roleLabor
      ? roleLabor.total
      : alternative.laborBasis
        ? decisionAnalysisLaborCost(
            alternative.laborBasis,
            period,
            evaluated.operating.alternativeMinutes.toString(),
            model.syntheticDependency,
          )
        : calculatedCost(
            alternative.operating.humanPricePerMinute.times(evaluated.operating.alternativeMinutes),
          )
    const laborAmount = knownLineAmount(laborCost)
    if (!laborAmount) throw new PlatformError('INTEGRITY_VIOLATION')
    const million = Decimal.fromInteger(1000000)
    const amounts: { kind: DecisionModelCostRowKind; categoryId: TcaCategory; amount: Money }[] = [
      {
        kind: 'input_tokens',
        categoryId: 'model_api',
        amount: alternative.operating.inputPricePerMillion.times(
          evaluated.operating.inputTokens.dividedBy(million),
        ),
      },
      {
        kind: 'output_tokens',
        categoryId: 'model_api',
        amount: alternative.operating.outputPricePerMillion.times(
          evaluated.operating.outputTokens.dividedBy(million),
        ),
      },
      {
        kind: 'personnel',
        categoryId: 'personnel',
        amount: laborAmount,
      },
    ]
    const direct = amounts.reduce((sum, row) => sum.plus(row.amount), Money.zero(currency))
    const oracleAmount = knownLineAmount(oracle)
    if (
      !oracleAmount ||
      !direct.plus(fixedExpense).equals(oracleAmount) ||
      (!alternative.laborBasis &&
        !alternative.roleLaborBases &&
        !evaluated.cost.equals(oracleAmount))
    )
      throw new PlatformError('INTEGRITY_VIOLATION', 'MODEL_COMPONENT_SUM_MISMATCH')
    const unclassifiedFixedCost =
      !fixedExpense.isZero() && classification === null ? fixedExpense : null
    if (classification && !fixedExpense.isZero())
      amounts.push({
        kind: 'fixed_cost',
        categoryId: classification.categoryId,
        amount: fixedExpense,
      })
    const missing = [
      ...(laborCost.status === 'unknown' ? laborCost.missingFields : []),
      ...(unclassifiedFixedCost === null ? [] : ['fixedCostClassification']),
    ]
    const total: CostValue =
      alternative.laborBasis || alternative.roleLaborBases
        ? sumCosts([
            ...amounts.map((row) =>
              row.kind === 'personnel' ? laborCost : calculatedCost(row.amount),
            ),
            ...(unclassifiedFixedCost === null
              ? []
              : [
                  unknownCost('FIXED_COST_CLASSIFICATION_UNCONFIRMED', ['fixedCostClassification']),
                ]),
          ])
        : unclassifiedFixedCost === null
          ? calculatedCost(evaluated.cost)
          : unknownCost('FIXED_COST_CLASSIFICATION_UNCONFIRMED', missing, direct)
    const projectionHash = await hash({
      ...source,
      period,
      currency,
      amounts,
      ...(roleLabor ? { roleLaborRows: roleLabor.rows } : {}),
      total,
      oracleTotal: oracle,
      unclassifiedFixedCost,
      missingFields: missing,
    })
    const rows: DecisionModelCostLineDraft[] = amounts.map((row) => {
      const sourceDecisionModel: DecisionModelCostSource = {
        ...source,
        format: 'ai-cost-dashboard/decision-model-cost-source',
        version: fixed.version,
        projectionHash,
        rowKind: row.kind,
      }
      assertDecisionModelCostSource(sourceDecisionModel, fixed)
      return {
        schemaVersion: 4,
        sourceLineKey: `decision-model:${projectionHash}:${row.kind}`,
        categoryId: row.categoryId,
        legacyComponent: TCA_LEGACY_COMPONENTS[row.categoryId][0],
        tags: [`decision-model-cost/${fixed.version}`, 'direct_only', row.kind],
        origin: 'engine_projection',
        provenance: {
          sourceKind: 'user_assumption',
          syntheticDependency: fixed.dataMode === 'demo' || model.syntheticDependency,
        },
        evidenceLevel: 'assumed',
        chargeType: 'charge',
        originalAmount: row.kind === 'personnel' ? laborCost : calculatedCost(row.amount),
        fx: null,
        quantity: null,
        rate: null,
        rateUnitQuantity: null,
        servicePeriod: period,
        cashDate: null,
        recognitionPolicy: 'as_reported',
        recurrence: row.kind === 'fixed_cost' ? 'one_time' : 'metered',
        inclusion: 'separate',
        includedInLineId: null,
        scope: { kind: 'unallocated' },
        taxRecoverable: null,
        evidence: [],
        assumptions: [
          '고정 운영 모델의 기준 수요에 따른 조건부 직접비 추정입니다. 실제 청구·회피현금·실현 절감이 아닙니다.',
          ...(alternative.laborBasis || alternative.roleLaborBases
            ? [
                '공개 임금 참조를 명시적으로 적용했습니다. 확인된 임금 부분만 포함하며 사용자 부담금과 실제 급여는 미확인입니다.',
              ]
            : []),
          ...(classification ? [classification.reason] : []),
        ],
        sourceDecisionModel,
      }
    })
    alternatives.push({
      alternativeRevisionId: alternative.id,
      projectionHash,
      ...(roleLabor ? { roleLaborRows: roleLabor.rows } : {}),
      status: missing.length ? 'incomplete' : 'projected',
      rows,
      total,
      oracleTotal: oracle,
      unclassifiedFixedCost,
      missingFields: missing,
      // 미분류 고정비는 미확인으로 남기고 확인된 행만 부분 원장에 저장합니다.
      eligibleForMaterialization: rows.length > 0,
    })
  }
  const body = {
    organizationId: fixed.organizationId,
    dataMode: fixed.dataMode,
    format: 'ai-cost-dashboard/decision-model-cost-projection' as const,
    version: 1 as const,
    policyVersion: common.projectionPolicyVersion,
    analysisEngineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    model: common.model,
    sourceEvaluation: common.sourceEvaluation,
    case: common.case,
    costScope: 'direct_only' as const,
    recognitionBasis: 'period_cost' as const,
    period,
    currency,
    baseDemand,
    selection: {
      recognitionBasis: 'period_cost' as const,
      fixedCostClassifications: selection.fixedCostClassifications.toSorted(
        (a, b) =>
          policy.alternativeIds.indexOf(a.alternativeRevisionId) -
          policy.alternativeIds.indexOf(b.alternativeRevisionId),
      ),
    },
    alternatives,
    claimEligibility: {
      fullTca: false as const,
      avoidedCash: false as const,
      realizedSavings: false as const,
    },
  }
  return { ...body, projectionHash: await hash(body) }
}
