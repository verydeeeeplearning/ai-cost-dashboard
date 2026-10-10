import type {
  DecisionEstimationPolicy,
  ResolvedDecisionScenario,
} from '@/domain/enterprise/decision-estimation-policy'

/** 실행기와 소비자가 같은 고정 입력·정책·지점 값을 검증할 때 사용하는 계약입니다. */
export function decisionScenarioManifest(
  policy: DecisionEstimationPolicy,
  point: ResolvedDecisionScenario,
  fixedInputManifestHash: string,
  engineVersion: string,
) {
  return {
    format: 'decision-scenario-input/1' as const,
    engineVersion,
    fixedInputManifestHash,
    policy: {
      id: policy.id,
      contentHash: policy.contentHash,
      organizationId: policy.organizationId,
      dataMode: policy.dataMode,
      period: policy.period,
      currency: policy.currency,
      costScope: policy.costScope,
    },
    scenarioId: point.id,
    values: point.values,
  }
}
