import {
  createArchivedDecisionCostGraphs as createF999CostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as DemandF999Evaluator,
  evaluateArchivedDecisionSensitivity as evaluateF999Sensitivity,
  projectArchivedDecisionModelCandidateCosts as projectF999ModelCosts,
} from './archives/decision-analysis-f999.mjs'
import 'server-only'
import {
  createArchivedDecisionCostGraphs as create042230CostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as Demand042230Evaluator,
  evaluateArchivedDecisionSensitivity as evaluate042230Sensitivity,
  projectArchivedDecisionModelCandidateCosts as project042230ModelCosts,
} from './archives/decision-analysis-042230.mjs'
import {
  createArchivedDecisionCostGraphs as createB7b562CostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as DemandB7b562Evaluator,
  evaluateArchivedDecisionSensitivity as evaluateB7b562Sensitivity,
  projectArchivedDecisionModelCandidateCosts as projectB7b562ModelCosts,
} from './archives/decision-analysis-b7b562.mjs'
import {
  createArchivedDecisionCostGraphs as createE6eaCostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as DemandE6eaEvaluator,
  evaluateArchivedDecisionSensitivity as evaluateE6eaSensitivity,
  projectArchivedDecisionModelCandidateCosts as projectE6eaModelCosts,
} from './archives/decision-analysis-e6ea.mjs'
import {
  createArchivedDecisionCostGraphs as create2bfeCostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as Demand2bfeEvaluator,
  evaluateArchivedDecisionSensitivity as evaluate2bfeSensitivity,
  projectArchivedDecisionModelCandidateCosts as project2bfeModelCosts,
} from './archives/decision-analysis-2bfe.mjs'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import {
  createDecisionCostGraphs,
  type DecisionCostGraphInput,
  type DecisionCostGraphsDto,
} from '@/application/enterprise/decision-cost-graphs'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'
import type { DecisionDemandModel } from '@/domain/enterprise/decision-sensitivity-economics'
import type { DecisionSensitivityOptions } from '@/domain/enterprise/decision-sensitivity'
import {
  createArchivedDecisionCostGraphs,
  ArchivedDecisionDemandScenarioEvaluator,
  evaluateArchivedDecisionSensitivity,
} from './archives/decision-analysis-b03f.mjs'
import {
  createArchivedDecisionCostGraphs as createF411CostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as F411DemandEvaluator,
  evaluateArchivedDecisionSensitivity as evaluateF411Sensitivity,
} from './archives/decision-analysis-f411.mjs'
import {
  createArchivedDecisionCostGraphs as create72a3CostGraphs,
  ArchivedDecisionDemandScenarioEvaluator as Demand72a3Evaluator,
  evaluateArchivedDecisionSensitivity as evaluate72a3Sensitivity,
  projectArchivedDecisionModelCandidateCosts,
} from './archives/decision-analysis-72a3.mjs'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CostValue } from '@/domain/value-objects/cost-value'

const archivedHash = 'b03f0e7f62405e224888fb751ea330f655775572bc863b31ed85d16296ea085c'
const f411Hash = 'f411bb7041a360d53e017bc5c2f7becc0036b573dd048d585bc7204e6fd499f4'
const native72a3Hash = '72a3c78ba9f20c4ee9937c2e42553d0c4715097c24c2a3faec38e3e55d2d8ada'
const nativeF999Hash = 'f999b2b86fae790ee6816cb1c06d5a212f4b433277effc0c01038d9c4a3d0d99'
const native2bfeHash = '2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd'
const nativeE6eaHash = 'e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83'
const nativeB7b562Hash = 'b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4'
const native042230Hash = '042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000'
function supported(hash: string) {
  if (
    hash !== archivedHash &&
    hash !== f411Hash &&
    hash !== native72a3Hash &&
    hash !== native2bfeHash &&
    hash !== nativeF999Hash &&
    hash !== nativeE6eaHash &&
    hash !== nativeB7b562Hash &&
    hash !== native042230Hash &&
    hash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}
/** 원본 결과의 재현만 수행합니다. 현재 접근 검사와 저장 결과 읽기는 호출자의 책임입니다. */
export async function reproduceDecisionCostGraphs(document: DecisionCostGraphsDto, hasher: Hasher) {
  supported(document.engineArtifactHash)
  if (
    document.format !== 'ai-cost-dashboard/decision-cost-graphs' ||
    document.version !== 1 ||
    document.engineVersion !== 'decision-cost-graphs/1'
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const fixed = document.inputManifest
  const input: DecisionCostGraphInput = {
    before: fixed.before,
    after: fixed.after,
    periodPolicy: fixed.periodPolicy,
    openingPins: fixed.openingPins,
    closingPins: fixed.closingPins,
    reconciliationPolicy: fixed.reconciliationPolicy,
    syntheticDependency: fixed.syntheticDependency,
    trend: fixed.trend,
    waterfall: fixed.waterfall,
  }
  const reproduced = await (
    document.engineArtifactHash === native042230Hash
      ? create042230CostGraphs
      : document.engineArtifactHash === nativeB7b562Hash
        ? createB7b562CostGraphs
        : document.engineArtifactHash === archivedHash
          ? createArchivedDecisionCostGraphs
          : document.engineArtifactHash === f411Hash
            ? createF411CostGraphs
            : document.engineArtifactHash === native72a3Hash
              ? create72a3CostGraphs
              : document.engineArtifactHash === native2bfeHash
                ? create2bfeCostGraphs
                : document.engineArtifactHash === nativeF999Hash
                  ? createF999CostGraphs
                  : document.engineArtifactHash === nativeE6eaHash
                    ? createE6eaCostGraphs
                    : createDecisionCostGraphs
  )(input, hasher)
  if (canonicalJson(document) !== canonicalJson(reproduced))
    throw new PlatformError('INTEGRITY_VIOLATION')
  return reproduced
}
export async function reproduceDecisionSensitivity(
  document: Awaited<ReturnType<typeof evaluateDecisionSensitivity>>,
  model: DecisionDemandModel,
  options: DecisionSensitivityOptions,
  hasher: Hasher,
) {
  supported(document.engineArtifactHash)
  if (document.format !== 'ai-cost-dashboard/decision-sensitivity' || document.version !== 1)
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const reproduced =
    document.engineArtifactHash === native042230Hash
      ? await evaluate042230Sensitivity(
          document.inputManifest.policy,
          new Demand042230Evaluator(model, hasher),
          options,
          hasher,
        )
      : document.engineArtifactHash === nativeB7b562Hash
        ? await evaluateB7b562Sensitivity(
            document.inputManifest.policy,
            new DemandB7b562Evaluator(model, hasher),
            options,
            hasher,
          )
        : document.engineArtifactHash === archivedHash
          ? await evaluateArchivedDecisionSensitivity(
              document.inputManifest.policy,
              new ArchivedDecisionDemandScenarioEvaluator(model, hasher),
              options,
              hasher,
            )
          : document.engineArtifactHash === f411Hash
            ? await evaluateF411Sensitivity(
                document.inputManifest.policy,
                new F411DemandEvaluator(model, hasher),
                options,
                hasher,
              )
            : document.engineArtifactHash === native72a3Hash
              ? await evaluate72a3Sensitivity(
                  document.inputManifest.policy,
                  new Demand72a3Evaluator(model, hasher),
                  options,
                  hasher,
                )
              : document.engineArtifactHash === native2bfeHash
                ? await evaluate2bfeSensitivity(
                    document.inputManifest.policy,
                    new Demand2bfeEvaluator(model, hasher),
                    options,
                    hasher,
                  )
                : document.engineArtifactHash === nativeF999Hash
                  ? await evaluateF999Sensitivity(
                      document.inputManifest.policy,
                      new DemandF999Evaluator(model, hasher),
                      options,
                      hasher,
                    )
                  : document.engineArtifactHash === nativeE6eaHash
                    ? await evaluateE6eaSensitivity(
                        document.inputManifest.policy,
                        new DemandE6eaEvaluator(model, hasher),
                        options,
                        hasher,
                      )
                    : await evaluateDecisionSensitivity(
                        document.inputManifest.policy,
                        new DecisionDemandScenarioEvaluator(model, hasher),
                        options,
                        hasher,
                      )
  if (canonicalJson(document) !== canonicalJson(reproduced))
    throw new PlatformError('INTEGRITY_VIOLATION')
  return reproduced
}

export async function projectDecisionModelCostsAtArtifact(
  artifactHash: string,
  ...args: Parameters<typeof projectDecisionModelCandidateCosts>
): Promise<Awaited<ReturnType<typeof projectDecisionModelCandidateCosts>>> {
  const archivedProject =
    artifactHash === native042230Hash
      ? project042230ModelCosts
      : artifactHash === nativeB7b562Hash
        ? projectB7b562ModelCosts
        : artifactHash === nativeE6eaHash
          ? projectE6eaModelCosts
          : artifactHash === nativeF999Hash
            ? projectF999ModelCosts
            : artifactHash === native2bfeHash
              ? project2bfeModelCosts
              : artifactHash === native72a3Hash
                ? projectArchivedDecisionModelCandidateCosts
                : null
  if (archivedProject === null) {
    if (artifactHash === DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH)
      return projectDecisionModelCandidateCosts(...args)
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  const raw = await archivedProject(...args)
  const money = (value: Money) => Money.of(Decimal.parse(value.amount.toString()), value.currency)
  const cost = (value: CostValue): CostValue =>
    value.status === 'calculated'
      ? { ...value, value: money(value.value) }
      : value.status === 'unknown' && value.knownPartial !== undefined
        ? { ...value, knownPartial: money(value.knownPartial) }
        : value
  return {
    ...raw,
    alternatives: raw.alternatives.map((value) => ({
      ...value,
      total: cost(value.total),
      oracleTotal: cost(value.oracleTotal),
      unclassifiedFixedCost:
        value.unclassifiedFixedCost === null ? null : money(value.unclassifiedFixedCost),
      rows: value.rows.map((row) => ({ ...row, originalAmount: cost(row.originalAmount) })),
    })),
  }
}
