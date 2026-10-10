import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  prepareDecisionEstimation,
  type DecisionEstimationPolicy,
  type DecisionScenarioResult,
  type ResolvedDecisionScenario,
} from '@/domain/enterprise/decision-estimation-policy'
import { assertSameEnterpriseScope, parseEnterpriseDecimal } from '@/domain/enterprise/context'
import {
  assertDecisionDemandModel,
  DECISION_DEMAND_ENGINE_VERSION,
  decisionDemandSegment,
  evaluateDecisionDemandPoint,
  type DecisionDemandModel,
} from '@/domain/enterprise/decision-sensitivity-economics'
import {
  calculateDecisionSensitivity,
  type DecisionSensitivityOptions,
} from '@/domain/enterprise/decision-sensitivity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { DecisionScenarioEvaluator } from '../ports/decision-scenario-evaluator'
import { decisionScenarioManifest } from '../decision-scenario-manifest'
import { enterpriseCostToDto } from '../mappers/alternative'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '../decision-analysis-engine-artifact'

/** 불변 금액 객체를 보존하고 나머지 고정 입력은 호출자의 변경에서 분리합니다. */
function fixedCopy<T>(value: T): T {
  if (
    value instanceof Money ||
    value instanceof Decimal ||
    value === null ||
    typeof value !== 'object'
  )
    return value
  if (Array.isArray(value)) return value.map((v) => fixedCopy(v)) as T
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixedCopy(v)])) as T
}
export class DecisionDemandScenarioEvaluator implements DecisionScenarioEvaluator {
  private readonly model: DecisionDemandModel
  constructor(
    model: DecisionDemandModel,
    private readonly hasher: Hasher,
  ) {
    this.model = fixedCopy(model)
    assertDecisionDemandModel(this.model)
  }
  private prepared(input: DecisionEstimationPolicy) {
    const { policy } = prepareDecisionEstimation(input),
      model = this.model
    assertSameEnterpriseScope(policy, model)
    if (policy.checks.some((v) => v.resolution === 'restricted'))
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const demand = policy.parameters.find((v) => v.id === 'demand'),
      fx = policy.parameters.find((v) => v.id === 'fx')
    if (
      policy.costScope !== 'direct_only' ||
      policy.currency !== model.template.reportCurrency ||
      !sameEnterprisePeriod(policy.period, model.template.demand.period) ||
      policy.parameters.length !== 2 ||
      demand?.unit !== model.axisUnit ||
      fx?.unit !== `${model.template.reportCurrency}/${model.template.sourceCurrency}` ||
      demand.validDomain.min !== model.segments[0]!.min ||
      demand.validDomain.max !== model.segments.at(-1)!.max ||
      policy.alternativeIds.length !== model.segments[0]!.alternatives.length ||
      model.segments[0]!.alternatives.some((v) => !policy.alternativeIds.includes(v.id))
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return policy
  }
  private sourceManifest(policy: DecisionEstimationPolicy) {
    return {
      format: 'decision-demand-source/1' as const,
      engineVersion: DECISION_DEMAND_ENGINE_VERSION,
      engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
      components: [
        'evaluateOperatingSensitivity',
        'evaluateInvestmentCashFlow',
        'summarizeResourceUsage',
      ],
      model: fixedCopy(this.model),
      baselineAlternativeId: policy.baselineAlternativeId,
      accessValidation: 'required_at_caller' as const,
    }
  }
  async evaluate(
    input: DecisionEstimationPolicy,
    scenarios: readonly ResolvedDecisionScenario[],
  ): Promise<readonly DecisionScenarioResult[]> {
    const policy = this.prepared(input),
      points = structuredClone(scenarios)
    if (points.length > 100 || new Set(points.map((v) => v.id)).size !== points.length)
      throw new PlatformError('VALIDATION_REQUIRED')
    const rows = points.map((point) => {
      if (
        point.state !== 'ready' ||
        typeof point.values.demand !== 'string' ||
        typeof point.values.fx !== 'string' ||
        !parseEnterpriseDecimal(point.values.fx).isPositive()
      )
        throw new PlatformError('VALIDATION_REQUIRED')
      return evaluateDecisionDemandPoint(
        this.model,
        decisionDemandSegment(this.model, point.values.demand),
        point.values.demand,
        point.values.fx,
        policy.baselineAlternativeId,
      )
    })
    const sourceText = canonicalJson(this.sourceManifest(policy)),
      fixedInputManifestHash = await this.hasher.sha256Hex(sourceText)
    return Promise.all(
      points.map(async (point, index) => ({
        scenarioId: point.id,
        engineVersion: DECISION_DEMAND_ENGINE_VERSION,
        engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
        fixedInputManifestHash,
        inputManifestHash: await this.hasher.sha256Hex(
          canonicalJson(
            decisionScenarioManifest(
              policy,
              point,
              fixedInputManifestHash,
              DECISION_DEMAND_ENGINE_VERSION,
            ),
          ),
        ),
        syntheticDependency:
          policy.dataMode === 'demo' ||
          policy.syntheticDependency ||
          this.model.syntheticDependency,
        alternatives: rows[index]!,
      })),
    )
  }
  async analyze(input: DecisionEstimationPolicy, options: DecisionSensitivityOptions) {
    const policy = this.prepared(input),
      exchangeRate = this.model.template.exchangeRate
    const fx = policy.parameters.find((v) => v.id === 'fx')!
    if (
      Object.values(fx.values).some(
        (v) =>
          v === null || !parseEnterpriseDecimal(v).equals(parseEnterpriseDecimal(exchangeRate)),
      )
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const calculated = calculateDecisionSensitivity(
      this.model,
      policy.baselineAlternativeId,
      exchangeRate,
      options,
    )
    const sourceManifest = this.sourceManifest(policy),
      sourceText = canonicalJson(sourceManifest)
    const breakpointPolicy = {
      segments: this.model.segments.map(({ id, min, max, includeMin, includeMax }) => ({
        id,
        min,
        max,
        includeMin,
        includeMax,
      })),
      demandMultiplier: this.model.demandMultiplier,
      searchResolution: parseEnterpriseDecimal(options.searchResolution).toString(),
      displayPrecision: 2,
      supportLimits: calculated.supportLimits,
    }
    const sourceManifestHash = await this.hasher.sha256Hex(sourceText)
    const points = await Promise.all(
      calculated.points.map(async (point) => {
        const inputManifest = {
          format: 'decision-sensitivity-point/1' as const,
          engineVersion: DECISION_DEMAND_ENGINE_VERSION,
          engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          fixedInputManifestHash: sourceManifestHash,
          policy: {
            id: policy.id,
            contentHash: policy.contentHash,
            organizationId: policy.organizationId,
            dataMode: policy.dataMode,
            period: policy.period,
            currency: policy.currency,
            costScope: policy.costScope,
          },
          breakpointPolicy,
          values: { demand: point.value, fx: exchangeRate },
          segmentId: point.segmentId,
          pointKind: point.kind,
        }
        return {
          ...point,
          alternatives: point.alternatives.map((v) => ({
            ...v,
            cost: enterpriseCostToDto(v.cost),
          })),
          inputManifest,
          inputManifestHash: await this.hasher.sha256Hex(canonicalJson(inputManifest)),
        }
      }),
    )
    return {
      policy,
      sourceManifest,
      sourceManifestHash,
      breakpointPolicy,
      result: { ...calculated, points },
    }
  }
}
/** 저장·권한 확인은 호출자가 수행합니다. 부분 직접비 분석을 전체 TCA 고정 평가로 바꾸지 않습니다. */
export async function evaluateDecisionSensitivity(
  policy: DecisionEstimationPolicy,
  evaluator: DecisionDemandScenarioEvaluator,
  options: DecisionSensitivityOptions,
  hasher: Hasher,
) {
  const analyzed = await evaluator.analyze(policy, options)
  const inputManifest = {
    engineVersion: analyzed.result.engineVersion,
    evaluationEngineVersion: DECISION_DEMAND_ENGINE_VERSION,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    policy: analyzed.policy,
    sourceManifest: analyzed.sourceManifest,
    sourceManifestHash: analyzed.sourceManifestHash,
    breakpointPolicy: analyzed.breakpointPolicy,
    points: analyzed.result.points.map((v) => ({
      value: v.value,
      segmentId: v.segmentId,
      pointKind: v.kind,
      inputManifestHash: v.inputManifestHash,
    })),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(analyzed.result))
  return {
    format: 'ai-cost-dashboard/decision-sensitivity' as const,
    version: 1 as const,
    engineVersion: analyzed.result.engineVersion,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    accessValidation: 'required_at_caller' as const,
    inputManifest,
    inputManifestHash,
    result: analyzed.result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({
        engineVersion: analyzed.result.engineVersion,
        inputManifestHash,
        resultHash,
      }),
    ),
  }
}
