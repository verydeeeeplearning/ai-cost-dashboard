import { expect, it } from 'vitest'
import {
  resolveDecisionAxisScenarios,
  type DecisionAxisScenarioPolicy,
} from '@/domain/enterprise/decision-axis-estimation-policy'
import { estimationPolicy } from '../../../support/decision-estimation'

const policy: DecisionAxisScenarioPolicy = {
  axes: [
    {
      axis: 'wage_multiplier',
      interpretation: 'scenario_range',
      low: '0.9',
      base: '1',
      high: '1.15',
      validDomain: { min: '0.9', max: '1.15' },
      allowed: true,
      reasonCode: null,
    },
  ],
  scenarios: [
    {
      id: '허용-조합',
      label: '선언한 가정',
      demand: '100',
      wageMultiplier: '1',
      usdFxRate: null,
      gpuUtilization: null,
    },
  ],
  verificationChecks: estimationPolicy().checks,
}
it('명시한 허용 조합만 실행하며 필수 품질 확인은 범위가 작아도 보존합니다', () => {
  const result = resolveDecisionAxisScenarios(policy, ['허용-조합'])
  expect(result.scenarios).toEqual(policy.scenarios)
  expect(result.verificationChecks).toEqual(policy.verificationChecks)
  expect(result.interpretation).toBe('scenario_range')
  expect(result.selectionRecommended).toBe(false)
  expect(() => resolveDecisionAxisScenarios(policy, ['새-극단-조합'])).toThrow()
  expect(() => resolveDecisionAxisScenarios(policy, ['허용-조합', '허용-조합'])).toThrow()
})
it('선언 범위 밖 임금과 이용률 및 잘못된 가정 범위를 거부합니다', () => {
  expect(() =>
    resolveDecisionAxisScenarios(
      { ...policy, scenarios: [{ ...policy.scenarios[0]!, wageMultiplier: '2' }] },
      ['허용-조합'],
    ),
  ).toThrow()
  expect(() =>
    resolveDecisionAxisScenarios(
      { ...policy, scenarios: [{ ...policy.scenarios[0]!, gpuUtilization: '1.1' }] },
      ['허용-조합'],
    ),
  ).toThrow()
  expect(() =>
    resolveDecisionAxisScenarios(
      { ...policy, axes: [{ ...policy.axes[0]!, low: '1.2', high: '1' }] },
      ['허용-조합'],
    ),
  ).toThrow()
})
