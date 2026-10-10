import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { evaluateDecisionEstimation } from '@/application/enterprise/use-cases/evaluate-decision-estimation'
import { OperatingDecisionScenarioEvaluator } from '@/application/enterprise/operating-decision-scenario-evaluator'
import { estimationPolicy } from '../../../support/decision-estimation'
import { workInput } from '../../domain/enterprise/operating-fixtures'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const usd = (value: string) => Money.of(Decimal.parse(value), 'USD')
function setup() {
  const initial = estimationPolicy()
  const parameters = [
    {
      ...initial.parameters[0]!,
      unit: 'item',
      values: { low: '10000', base: '20000', high: '40000' },
    },
    {
      ...initial.parameters[0]!,
      id: 'fx',
      label: '환율',
      unit: 'USD/USD',
      values: { low: '1', base: '1', high: '1' },
      validDomain: { min: '1', max: '1' },
    },
  ]
  const policy = {
    ...initial,
    ...workInput.scope,
    currency: 'USD',
    period: workInput.demand.period,
    parameters,
    scenarios: initial.scenarios.map((v) => ({
      ...v,
      selections: { ...v.selections, fx: 'base' as const },
    })),
  }
  const evaluator = new OperatingDecisionScenarioEvaluator({
    demandParameterId: 'demand',
    fxParameterId: 'fx',
    syntheticDependency: true,
    hasher,
    template: {
      demand: workInput.demand,
      exchangeRate: '1',
      sourceCurrency: 'USD',
      reportCurrency: 'USD',
    },
    alternatives: [
      {
        id: 'baseline',
        assumptions: workInput,
        inputPricePerMillion: usd('2'),
        outputPricePerMillion: usd('4'),
        humanPricePerMinute: usd('0'),
        additionalCost: usd('0'),
      },
      {
        id: 'candidate',
        assumptions: workInput,
        inputPricePerMillion: usd('1'),
        outputPricePerMillion: usd('2'),
        humanPricePerMinute: usd('0'),
        additionalCost: usd('100'),
      },
    ],
  })
  return { policy, evaluator }
}
describe('공통 엔진의 추정 시나리오 실행', () => {
  it('실제 기존 운영 엔진을 모든 지점에 적용하고 조건 전환과 고정 hash를 재현합니다', async () => {
    const { policy, evaluator } = setup()
    const result = await evaluateDecisionEstimation(policy, evaluator, hasher)
    expect(
      result.result.scenarios.find((v) => v.id === 'low')?.alternatives.map((v) => v.cost),
    ).toEqual([
      { status: 'calculated', value: { amount: '88', currency: 'USD' } },
      { status: 'calculated', value: { amount: '144', currency: 'USD' } },
    ])
    expect(result.result.scenarios.find((v) => v.id === 'high')?.leaderIds).toEqual(['candidate'])
    expect(result.result.differenceRanges[0]).toMatchObject({
      minimum: '-76',
      maximum: '56',
      interpretation: 'scenario_range',
    })
    expect(result.inputManifest.evaluationEngineVersion).toBe('operating-sensitivity/1')
    expect(result.inputManifest.parameterRangesAreCostConfidenceIntervals).toBe(false)
    expect(result).toEqual(await evaluateDecisionEstimation(policy, evaluator, hasher))
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
  })
  it('미확인 값은 엔진의 기본값으로 보내지 않고 추정 자료 부족 상태로 남깁니다', async () => {
    const { policy } = setup(),
      evaluate = vi.fn()
    const result = await evaluateDecisionEstimation(
      {
        ...policy,
        parameters: policy.parameters.map((v) => ({
          ...v,
          values: { low: null, base: null, high: null },
          basis: null,
        })),
      },
      { evaluate },
      hasher,
    )
    expect(evaluate).not.toHaveBeenCalled()
    expect(result.result.stability.status).toBe('unknown')
  })
  it('제한된 확인 근거가 있으면 비용·순위 계산을 실행하지 않습니다', async () => {
    const { policy } = setup(),
      evaluate = vi.fn()
    await expect(
      evaluateDecisionEstimation(
        { ...policy, checks: policy.checks.map((v) => ({ ...v, resolution: 'restricted' })) },
        { evaluate },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(evaluate).not.toHaveBeenCalled()
  })
  it('다른 조직·기간·단위와 전체 TCA 요청을 제한된 운영 엔진으로 계산하지 않습니다', async () => {
    const { policy, evaluator } = setup()
    for (const changed of [
      { ...policy, organizationId: '00000000-0000-4000-8000-000000000099' },
      { ...policy, costScope: 'full_tca' as const },
      {
        ...policy,
        parameters: policy.parameters.map((v) =>
          v.id === 'demand' ? { ...v, unit: 'USD/hour' } : v,
        ),
      },
      { ...policy, period: { ...policy.period, timeZone: 'Asia/Seoul' } },
    ])
      await expect(evaluateDecisionEstimation(changed, evaluator, hasher)).rejects.toThrow()
  })
  it('엔진의 일부 결과 누락을 정상 분석 완료로 저장하지 않습니다', async () => {
    const { policy } = setup()
    await expect(
      evaluateDecisionEstimation(policy, { evaluate: async () => [] }, hasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('요청한 지점의 값과 결합하지 않은 결과 hash를 거부합니다', async () => {
    const { policy, evaluator } = setup()
    await expect(
      evaluateDecisionEstimation(
        policy,
        {
          evaluate: async (p, points) =>
            (await evaluator.evaluate(p, points)).map((row, index) =>
              index === 0 ? { ...row, inputManifestHash: '0'.repeat(64) } : row,
            ),
        },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
