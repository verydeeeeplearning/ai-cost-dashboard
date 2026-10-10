import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import { assertActualBasis, type ActualCostBasis } from '@/domain/enterprise/actuals-comparison'
import {
  DECISION_COST_DRIVER_POLICY,
  assertDecisionCostGraphPins,
  decomposeDecisionCostDrivers,
  decisionCostTrend,
  type DecisionCostDriverInput,
  type DecisionCostGraphPin,
  type DecisionCostTrendPoint,
} from '@/domain/enterprise/decision-cost-drivers'
import { FORMULA_IDS } from '@/domain/services/formula-ids'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from './decision-analysis-engine-artifact'

export const DECISION_COST_GRAPH_ENGINE = 'decision-cost-graphs/1'
export interface DecisionCostGraphInput {
  readonly before: ActualCostBasis
  readonly after: ActualCostBasis
  readonly periodPolicy: 'same_period' | 'sequential_periods'
  readonly openingPins: readonly DecisionCostGraphPin[]
  readonly closingPins: readonly DecisionCostGraphPin[]
  readonly reconciliationPolicy: string | null
  readonly syntheticDependency: boolean
  readonly trend: readonly DecisionCostTrendPoint[]
  readonly waterfall: DecisionCostDriverInput
}
const basisMatches = (a: ActualCostBasis, b: ActualCostBasis) =>
  a.organizationId === b.organizationId &&
  a.dataMode === b.dataMode &&
  a.serviceId === b.serviceId &&
  a.currency === b.currency &&
  a.recognitionBasis === b.recognitionBasis &&
  a.scopeKey === b.scopeKey &&
  a.period.timeZone === b.period.timeZone
/** 순수 고정 mapper입니다. 호출자는 저장 근거를 hydrate하고 그 전체 현재 권한을 별도로 검사해야 합니다. */
export async function createDecisionCostGraphs(raw: DecisionCostGraphInput, hasher: Hasher) {
  const input = structuredClone(raw)
  assertActualBasis(input.before)
  assertActualBasis(input.after)
  if (
    typeof input.syntheticDependency !== 'boolean' ||
    !['same_period', 'sequential_periods'].includes(input.periodPolicy)
  )
    throw new PlatformError('MALFORMED_REQUEST')
  const samePeriod =
    Date.parse(input.before.period.start) === Date.parse(input.after.period.start) &&
    Date.parse(input.before.period.end) === Date.parse(input.after.period.end)
  const comparable =
    basisMatches(input.before, input.after) &&
    input.waterfall.currency === input.before.currency &&
    (input.periodPolicy === 'same_period'
      ? samePeriod
      : Date.parse(input.before.period.end) <= Date.parse(input.after.period.start))
  if (input.trend.some((v) => !basisMatches(input.after, v)))
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const sourcePins = [
    ...input.openingPins,
    ...input.closingPins,
    ...input.trend.flatMap((v) => v.pins),
    ...input.waterfall.groups.flatMap((v) => Object.values(v.factorSources).flat()),
  ]
  const unique = new Map<string, DecisionCostGraphPin>()
  for (const pin of sourcePins) {
    const key = `${pin.kind}:${pin.id}`
    if (
      !/^[a-f0-9]{64}$/.test(pin.payloadHash) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(pin.id) ||
      (unique.has(key) && unique.get(key)!.payloadHash !== pin.payloadHash)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    unique.set(key, pin)
  }
  assertDecisionCostGraphPins([...unique.values()])
  if (
    (input.waterfall.opening.amount !== null && input.openingPins.length === 0) ||
    (input.waterfall.closing.amount !== null && input.closingPins.length === 0) ||
    (sourcePins.some((v) => v.kind === 'reconciliation') && !input.reconciliationPolicy?.trim())
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const trend = decisionCostTrend(input.trend)
  const computed = decomposeDecisionCostDrivers(input.waterfall)
  const waterfall = comparable
    ? computed
    : {
        ...computed,
        opening: null,
        closing: null,
        openingKnownPartial: input.waterfall.opening.amount,
        closingKnownPartial: input.waterfall.closing.amount,
        steps: [],
        knownContribution: null,
        residual: null,
        reconstructedClosing: null,
        comparisonAvailable: false,
      }
  const inputManifest = {
    ...input,
    engineVersion: DECISION_COST_GRAPH_ENGINE,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    policyVersion: DECISION_COST_DRIVER_POLICY,
    formulaIds: [FORMULA_IDS.apiTokenCost, FORMULA_IDS.apiTokenCostDiscounted],
    pins: [...unique.values()].sort((a, b) =>
      `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`),
    ),
  }
  const result = {
    beforeBasis: input.before,
    afterBasis: input.after,
    trend,
    waterfall,
    comparisonRestriction: comparable ? null : 'COMPARISON_SCOPE_MISMATCH',
    syntheticDependency: input.syntheticDependency,
    causalAttribution: false as const,
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-cost-graphs' as const,
    version: 1 as const,
    engineVersion: DECISION_COST_GRAPH_ENGINE,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    inputManifest,
    inputManifestHash,
    resultHash,
    fingerprint: await hasher.sha256Hex(canonicalJson({ inputManifestHash, resultHash })),
    result,
    accessValidation: 'required_at_hydration_and_return' as const,
    persisted: false as const,
  }
}
export type DecisionCostGraphsDto = Awaited<ReturnType<typeof createDecisionCostGraphs>>
