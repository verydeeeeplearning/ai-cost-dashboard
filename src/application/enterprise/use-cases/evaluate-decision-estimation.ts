import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseCostToDto } from '@/application/enterprise/mappers/alternative'
import {
  prepareDecisionEstimation,
  assessDecisionEstimation,
  type DecisionEstimationPolicy,
} from '@/domain/enterprise/decision-estimation-policy'
import type { DecisionScenarioEvaluator } from '../ports/decision-scenario-evaluator'
import { decisionScenarioManifest } from '../decision-scenario-manifest'

export async function evaluateDecisionEstimation(
  policy: DecisionEstimationPolicy,
  evaluator: DecisionScenarioEvaluator,
  hasher: Hasher,
) {
  const prepared = prepareDecisionEstimation(policy)
  if (prepared.policy.checks.some((v) => v.resolution === 'restricted'))
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  const ready = prepared.scenarios.filter((v) => v.state === 'ready')
  const evaluated = ready.length
    ? await evaluator.evaluate(structuredClone(prepared.policy), structuredClone(ready))
    : []
  if (evaluated.length !== ready.length) throw new PlatformError('INTEGRITY_VIOLATION')
  for (const row of evaluated) {
    const point = ready.find((v) => v.id === row.scenarioId)
    if (
      !point ||
      row.inputManifestHash !==
        (await hasher.sha256Hex(
          canonicalJson(
            decisionScenarioManifest(
              prepared.policy,
              point,
              row.fixedInputManifestHash,
              row.engineVersion,
            ),
          ),
        ))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const assessed = assessDecisionEstimation(prepared, evaluated)
  const result = {
    ...assessed,
    scenarios: assessed.scenarios.map((scenario) => ({
      ...scenario,
      alternatives: scenario.alternatives.map((row) => ({
        ...row,
        cost: row.cost === null ? null : enterpriseCostToDto(row.cost),
      })),
      differences: scenario.differences.map((row) => ({
        ...row,
        value: { amount: row.value.amount.toString(), currency: row.value.currency },
      })),
    })),
  }
  const engineVersion = assessed.engineVersion
  const inputManifest = {
    engineVersion,
    policy: prepared.policy,
    parameterRangesAreCostConfidenceIntervals: false,
    evaluationEngineVersion: evaluated[0]?.engineVersion ?? null,
    fixedInputManifestHash: evaluated[0]?.fixedInputManifestHash ?? null,
    points: evaluated
      .map((v) => ({ scenarioId: v.scenarioId, inputManifestHash: v.inputManifestHash }))
      .toSorted((a, b) => (a.scenarioId < b.scenarioId ? -1 : a.scenarioId > b.scenarioId ? 1 : 0)),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-estimation' as const,
    version: 1 as const,
    engineVersion,
    accessValidation: 'required_at_caller' as const,
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({ engineVersion, inputManifestHash, resultHash }),
    ),
  }
}
