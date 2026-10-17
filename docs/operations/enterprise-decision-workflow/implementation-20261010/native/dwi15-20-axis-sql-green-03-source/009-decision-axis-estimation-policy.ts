import type {
  DecisionAxisScenario,
  DecisionSensitivityAxis,
} from './decision-multi-axis-sensitivity'
import type { DecisionVerificationCheck } from './decision-estimation-policy'
import { InvalidInputError } from '../errors/domain-error'
import { parseEnterpriseDecimal } from './context'
import { Decimal } from '../value-objects/decimal'

export interface DecisionAxisRange {
  readonly axis: DecisionSensitivityAxis
  readonly interpretation: 'scenario_range'
  readonly low: string | null
  readonly base: string | null
  readonly high: string | null
  readonly validDomain: { readonly min: string | null; readonly max: string | null }
  readonly allowed: boolean
  readonly reasonCode: string | null
}
export interface DecisionAxisScenarioPolicy {
  readonly axes: readonly DecisionAxisRange[]
  readonly scenarios: readonly (DecisionAxisScenario & { readonly label: string })[]
  readonly verificationChecks: readonly DecisionVerificationCheck[]
}
const fail = (field: string): never => {
  throw new InvalidInputError(field, '명시한 가정 범위·허용 조합·필수 확인을 보존해야 합니다.')
}
export function resolveDecisionAxisScenarios(
  policy: DecisionAxisScenarioPolicy,
  scenarioIds: readonly string[],
) {
  if (
    !policy.axes.length ||
    policy.axes.length > 4 ||
    !policy.scenarios.length ||
    policy.scenarios.length > 32 ||
    !scenarioIds.length ||
    scenarioIds.length > 32 ||
    new Set(scenarioIds).size !== scenarioIds.length ||
    new Set(policy.axes.map((a) => a.axis)).size !== policy.axes.length ||
    new Set(policy.scenarios.map((s) => s.id)).size !== policy.scenarios.length
  )
    fail('boundedScenarios')
  for (const axis of policy.axes) {
    if (
      axis.interpretation !== 'scenario_range' ||
      !['wage_multiplier', 'fx_rate', 'gpu_utilization', 'assumption_scenarios'].includes(axis.axis)
    )
      fail('interpretation')
    if (!axis.allowed) {
      if (!axis.reasonCode) fail('blockedReason')
      continue
    }
    if (axis.reasonCode !== null) fail('blockedReason')
    if (axis.axis === 'assumption_scenarios') continue
    const values = [axis.low, axis.base, axis.high]
    if (
      values.some((v) => v === null) ||
      axis.validDomain.min === null ||
      axis.validDomain.max === null
    )
      fail('axisDomain')
    const low = parseEnterpriseDecimal(values[0]!),
      base = parseEnterpriseDecimal(values[1]!),
      high = parseEnterpriseDecimal(values[2]!),
      min = parseEnterpriseDecimal(axis.validDomain.min!),
      max = parseEnterpriseDecimal(axis.validDomain.max!)
    if (
      min.isNegative() ||
      low.compare(base) > 0 ||
      base.compare(high) > 0 ||
      low.compare(min) < 0 ||
      high.compare(max) > 0 ||
      (axis.axis === 'fx_rate' && !min.isPositive()) ||
      (axis.axis === 'gpu_utilization' && max.compare(Decimal.ONE) > 0)
    )
      fail('axisDomain')
  }
  const inDomain = (axis: DecisionSensitivityAxis, raw: string | null) => {
    if (raw === null) return
    const descriptor = policy.axes.find((a) => a.axis === axis),
      v = parseEnterpriseDecimal(raw)
    if (
      !descriptor?.allowed ||
      descriptor.validDomain.min === null ||
      descriptor.validDomain.max === null ||
      v.compare(parseEnterpriseDecimal(descriptor.validDomain.min)) < 0 ||
      v.compare(parseEnterpriseDecimal(descriptor.validDomain.max)) > 0
    )
      fail('scenarioDomain')
  }
  for (const scenario of policy.scenarios) {
    if (
      !scenario.id.trim() ||
      !scenario.label.trim() ||
      parseEnterpriseDecimal(scenario.demand).isNegative()
    )
      fail('scenario')
    inDomain('wage_multiplier', scenario.wageMultiplier)
    inDomain('fx_rate', scenario.usdFxRate)
    inDomain('gpu_utilization', scenario.gpuUtilization)
  }
  const scenarios = scenarioIds.map(
    (id) => policy.scenarios.find((s) => s.id === id) ?? fail('allowedTuple'),
  )
  return {
    interpretation: 'scenario_range' as const,
    selectionRecommended: false as const,
    scenarios,
    verificationChecks: policy.verificationChecks,
  }
}
