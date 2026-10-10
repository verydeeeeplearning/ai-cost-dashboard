import 'server-only'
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

const archivedHash = 'b03f0e7f62405e224888fb751ea330f655775572bc863b31ed85d16296ea085c'
function supported(hash: string) {
  if (hash !== archivedHash && hash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH)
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
    document.engineArtifactHash === archivedHash
      ? createArchivedDecisionCostGraphs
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
    document.engineArtifactHash === archivedHash
      ? await evaluateArchivedDecisionSensitivity(
          document.inputManifest.policy,
          new ArchivedDecisionDemandScenarioEvaluator(model, hasher),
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
