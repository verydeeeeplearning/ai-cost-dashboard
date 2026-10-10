import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  evaluateOperatingSensitivity,
  type OperatingSensitivityAlternative,
  type OperatingSensitivityScenario,
} from '@/domain/enterprise/sensitivity'
import type {
  DecisionEstimationPolicy,
  DecisionScenarioResult,
  ResolvedDecisionScenario,
} from '@/domain/enterprise/decision-estimation-policy'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import type { DecisionScenarioEvaluator } from './ports/decision-scenario-evaluator'
import { decisionScenarioManifest } from './decision-scenario-manifest'

/** 기존 운영 계산의 수요·환율 축입니다. GPU 계단·다른 축은 공통 평가 엔진 어댑터에서 연결합니다. */
export class OperatingDecisionScenarioEvaluator implements DecisionScenarioEvaluator {
  private readonly alternatives: readonly OperatingSensitivityAlternative[]
  private readonly template: Omit<OperatingSensitivityScenario, 'id'>
  constructor(
    private readonly d: {
      readonly alternatives: readonly OperatingSensitivityAlternative[]
      readonly template: Omit<OperatingSensitivityScenario, 'id'>
      readonly demandParameterId: string
      readonly fxParameterId: string
      readonly syntheticDependency: boolean
      readonly hasher: Hasher
    },
  ) {
    if (d.demandParameterId === d.fxParameterId || typeof d.syntheticDependency !== 'boolean')
      throw new PlatformError('MALFORMED_REQUEST')
    this.alternatives = d.alternatives.map((v) => ({
      ...v,
      assumptions: structuredClone(v.assumptions),
      inputPricePerMillion: Money.of(
        v.inputPricePerMillion.amount,
        v.inputPricePerMillion.currency,
      ),
      outputPricePerMillion: Money.of(
        v.outputPricePerMillion.amount,
        v.outputPricePerMillion.currency,
      ),
      humanPricePerMinute: Money.of(v.humanPricePerMinute.amount, v.humanPricePerMinute.currency),
      additionalCost: Money.of(v.additionalCost.amount, v.additionalCost.currency),
    }))
    this.template = structuredClone(d.template)
  }
  async evaluate(
    policy: DecisionEstimationPolicy,
    points: readonly ResolvedDecisionScenario[],
  ): Promise<readonly DecisionScenarioResult[]> {
    const { demandParameterId, fxParameterId } = this.d
    if (
      policy.costScope !== 'direct_only' ||
      policy.currency !== this.template.reportCurrency ||
      !sameEnterprisePeriod(policy.period, this.template.demand.period) ||
      policy.parameters.length !== 2 ||
      policy.parameters.find((v) => v.id === demandParameterId)?.unit !==
        this.template.demand.unit ||
      policy.parameters.find((v) => v.id === fxParameterId)?.unit !==
        `${this.template.reportCurrency}/${this.template.sourceCurrency}` ||
      policy.alternativeIds.length !== this.alternatives.length ||
      this.alternatives.some((v) => !policy.alternativeIds.includes(v.id))
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const scenarios = points.map((point) => {
      const demand = point.values[demandParameterId],
        fx = point.values[fxParameterId]
      if (point.state !== 'ready' || typeof demand !== 'string' || typeof fx !== 'string')
        throw new PlatformError('VALIDATION_REQUIRED')
      return {
        ...this.template,
        id: point.id,
        demand: { ...this.template.demand, value: demand },
        exchangeRate: fx,
      }
    })
    const evaluated = evaluateOperatingSensitivity(
      policy,
      this.alternatives,
      scenarios,
      policy.baselineAlternativeId,
    )
    const sourceManifestHash = await this.d.hasher.sha256Hex(
      canonicalJson({
        alternatives: this.alternatives,
        template: this.template,
        baselineAlternativeId: policy.baselineAlternativeId,
      }),
    )
    return Promise.all(
      evaluated.scenarios.map(async (scenario) => ({
        scenarioId: scenario.id,
        engineVersion: 'operating-sensitivity/1',
        fixedInputManifestHash: sourceManifestHash,
        inputManifestHash: await this.d.hasher.sha256Hex(
          canonicalJson(
            decisionScenarioManifest(
              policy,
              points.find((v) => v.id === scenario.id)!,
              sourceManifestHash,
              'operating-sensitivity/1',
            ),
          ),
        ),
        syntheticDependency:
          policy.dataMode === 'demo' || policy.syntheticDependency || this.d.syntheticDependency,
        alternatives: scenario.alternatives.map((row) => ({
          id: row.id,
          cost: calculatedCost(row.cost),
          costScope: 'direct_only' as const,
          costComparison: 'comparable' as const,
        })),
      })),
    )
  }
}
