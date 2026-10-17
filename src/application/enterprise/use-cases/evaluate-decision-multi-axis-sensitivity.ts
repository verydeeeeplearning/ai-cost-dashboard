import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { DecisionAnalysisParameters } from '@/domain/enterprise/analysis-job'
import { calculateDecisionAxisSensitivity } from '@/domain/enterprise/decision-axis-sensitivity-search'
import { resolveDecisionAxisScenarios } from '@/domain/enterprise/decision-axis-estimation-policy'
import {
  DECISION_MULTI_AXIS_ENGINE_VERSION,
  type DecisionAxisComponentScope,
} from '@/domain/enterprise/decision-multi-axis-sensitivity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type {
  DecisionMultiAxisSensitivityDocument,
  FixedDecisionAxisPolicy,
} from '../dtos/decision-sensitivity-axes'
import { enterpriseCostToDto } from '../mappers/alternative'
import { DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH } from '../decision-multi-axis-engine-artifact'

/** 고정 자료의 금액 객체를 보존하고 호출 뒤 변경을 반영하지 않습니다. */
function copy<T>(v: T): T {
  if (v === null || typeof v !== 'object' || v instanceof Money || v instanceof Decimal) return v
  if (Array.isArray(v)) return v.map(copy) as T
  return Object.fromEntries(Object.entries(v).map(([k, value]) => [k, copy(value)])) as T
}
export async function evaluateDecisionMultiAxisSensitivity(
  fixed: DecisionAnalysisModel,
  policy: FixedDecisionAxisPolicy,
  components: DecisionAxisComponentScope,
  parameters: DecisionAnalysisParameters,
  hasher: Hasher,
): Promise<DecisionMultiAxisSensitivityDocument> {
  const axis = policy.document.axes.find((v) => v.axis === parameters.axis)
  if (
    !axis?.allowed ||
    policy.document.modelSourceManifestHash !== fixed.sourceManifestHash ||
    policy.document.evaluationRunId !== fixed.selection.evaluationRunId
  )
    throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_AXIS_POLICY_REQUIRED')
  const scenes = resolveDecisionAxisScenarios(
    policy.document,
    parameters.axis === 'assumption_scenarios'
      ? (parameters.scenarioIds ?? [])
      : policy.document.scenarios.map((s) => s.id),
  ).scenarios
  const base = policy.document.scenarios.find((s) => s.id === 'company-axes-base/1')
  if (!base) throw new PlatformError('INTEGRITY_VIOLATION')
  const numericBase = { ...base, wageMultiplier: '1', usdFxRate: null }
  const sourceManifest = {
    format: 'decision-multi-axis-source/1' as const,
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    components: [
      'evaluateOperatingSensitivity',
      'evaluateInvestmentCashFlow',
      'summarizeResourceUsage',
    ],
    model: copy(fixed.model),
    baselineAlternativeId: fixed.policy.baselineAlternativeId,
    componentScope: copy(components),
    accessValidation: 'required_at_caller' as const,
  }
  const sourceManifestHash = await hasher.sha256Hex(
    canonicalJson({
      sourceManifest,
      parentModelSourceManifestHash: fixed.sourceManifestHash,
      fixedPolicy: policy,
      components,
    }),
  )
  const calculated = calculateDecisionAxisSensitivity(
    fixed.model,
    components,
    fixed.policy.baselineAlternativeId,
    {
      axis: axis.axis,
      values: parameters.values,
      searchResolution: parameters.searchResolution,
      min: axis.validDomain.min,
      max: axis.validDomain.max,
      scenarios: scenes,
      baseScenario: numericBase,
    },
  )
  const breakpointPolicy = {
    segments:
      axis.axis === 'assumption_scenarios'
        ? []
        : [
            {
              id: 'fixed-axis',
              min: axis.validDomain.min ?? '0',
              max: axis.validDomain.max ?? String(Math.max(scenes.length - 1, 0)),
              includeMin: true,
              includeMax: true,
            },
          ],
    demandMultiplier: fixed.model.demandMultiplier,
    searchResolution: parameters.searchResolution ?? '1',
    displayPrecision: 2,
    supportLimits: calculated.supportLimits,
  }
  const points = await Promise.all(
    calculated.points.map(async (point) => {
      const scenario =
        axis.axis === 'assumption_scenarios'
          ? scenes[Number(point.value)]!
          : {
              ...numericBase,
              ...(axis.axis === 'wage_multiplier'
                ? { wageMultiplier: point.value }
                : axis.axis === 'fx_rate'
                  ? { usdFxRate: point.value }
                  : { gpuUtilization: point.value }),
            }
      const inputManifest = {
        format: 'decision-multi-axis-point/1' as const,
        engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
        engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
        fixedInputManifestHash: sourceManifestHash,
        policy: {
          id: fixed.policy.id,
          contentHash: fixed.policy.contentHash,
          organizationId: fixed.organizationId,
          dataMode: fixed.dataMode,
          period: fixed.policy.period,
          currency: fixed.policy.currency,
          costScope: fixed.policy.costScope,
        },
        breakpointPolicy,
        values: {
          axisValue: point.value,
          demand: scenario.demand,
          wageMultiplier: scenario.wageMultiplier,
          usdFxRate: scenario.usdFxRate,
          gpuUtilization: scenario.gpuUtilization,
          scenarioId: axis.axis === 'assumption_scenarios' ? scenario.id : null,
        },
        segmentId: point.segmentId,
        pointKind: point.kind,
      }
      return {
        ...point,
        alternatives: point.alternatives.map((a) => ({ ...a, cost: enterpriseCostToDto(a.cost) })),
        inputManifest,
        inputManifestHash: await hasher.sha256Hex(canonicalJson(inputManifest)),
      }
    }),
  )
  const result = {
    ...calculated,
    points,
    axisLabel: axis.label,
    axisUnit: axis.unit,
    rangeInterpretation: 'scenario_range' as const,
    scenarios:
      axis.axis === 'assumption_scenarios'
        ? scenes.map((s, i) => ({
            id: s.id,
            label: policy.document.scenarios.find((v) => v.id === s.id)!.label,
            pointValue: String(i),
          }))
        : [],
    verificationChecks: policy.document.verificationChecks,
  }
  const inputManifest = {
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    evaluationEngineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    policy: copy(fixed.policy),
    sourceManifest,
    sourceManifestHash,
    breakpointPolicy,
    points: points.map((p) => ({
      value: p.value,
      segmentId: p.segmentId,
      pointKind: p.kind,
      inputManifestHash: p.inputManifestHash,
    })),
    axis,
    fixedPolicy: copy(policy),
    parentModelSourceManifestHash: fixed.sourceManifestHash,
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-multi-axis-sensitivity',
    version: 1,
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    accessValidation: 'required_at_caller',
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({
        engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
        inputManifestHash,
        resultHash,
      }),
    ),
  }
}
