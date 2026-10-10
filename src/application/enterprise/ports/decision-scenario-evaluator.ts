import type {
  DecisionEstimationPolicy,
  DecisionScenarioResult,
  ResolvedDecisionScenario,
} from '@/domain/enterprise/decision-estimation-policy'

/** 모든 지점에 같은 고정 입력과 엔진을 사용합니다. 가격·품질의 현재 접근 확인은 호출자가 담당합니다. */
export interface DecisionScenarioEvaluator {
  evaluate(
    policy: DecisionEstimationPolicy,
    scenarios: readonly ResolvedDecisionScenario[],
  ): Promise<readonly DecisionScenarioResult[]>
}
