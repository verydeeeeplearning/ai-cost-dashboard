import { describe, expect, it } from 'vitest'
import {
  prepareDecisionEstimation,
  assessDecisionEstimation,
} from '@/domain/enterprise/decision-estimation-policy'
import { estimationPolicy, scenarioResult } from '../../../support/decision-estimation'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
const results = () => [
  scenarioResult('low', '80'),
  scenarioResult('base', '90'),
  scenarioResult('high', '120'),
]
describe('추정 범위와 추가 확인 우선순위', () => {
  it('DBE-21: 시나리오 우위 전환과 확인 변수를 표시하고 정확한 교차점으로 꾸미지 않습니다', () => {
    const result = assessDecisionEstimation(
      prepareDecisionEstimation(estimationPolicy()),
      results(),
    )
    expect(result.stability.status).toBe('changes_at_evaluated_points')
    expect(
      result.switches.some(
        (v) =>
          v.scenarioIds.includes('low') &&
          v.scenarioIds.includes('high') &&
          v.parameterIds.includes('demand'),
      ),
    ).toBe(true)
    expect(result.switches.every((v) => v.kind === 'observed_scenario_change')).toBe(true)
    expect(result.differenceRanges).toEqual([
      {
        alternativeId: 'candidate',
        minimum: '-20',
        maximum: '20',
        currency: 'KRW',
        interpretation: 'scenario_range',
      },
    ])
    expect(result.selectionRecommended).toBe(false)
    expect(result.parameterInfluence[0]).toMatchObject({
      parameterId: 'demand',
      isolatedSwitch: true,
      maximumDifferenceChange: '40',
    })
  })
  it('모든 계산 지점의 같은 비용 우위도 전체 연속 범위의 증명이나 구매 추천이 아닙니다', () => {
    const result = assessDecisionEstimation(
      prepareDecisionEstimation(estimationPolicy()),
      ['low', 'base', 'high'].map((id) => scenarioResult(id, '80')),
    )
    expect(result.stability).toEqual({
      status: 'same_at_evaluated_points',
      leaderIds: ['candidate'],
      scope: 'configured_scenarios_only',
    })
    expect(result.switches).toHaveLength(0)
    expect(result.verificationPriority[0]).toMatchObject({
      id: 'quality-check',
      priorityReason: 'mandatory_condition',
    })
  })
  it('품질·보안 필수 확인은 비용 영향이 없어도 우선순위에서 제거하지 않습니다', () => {
    const input = estimationPolicy(),
      security = {
        ...input.checks[1]!,
        id: 'security-check',
        category: 'security' as const,
        effort: { days: '0', cost: null },
      }
    const result = assessDecisionEstimation(
      prepareDecisionEstimation({ ...input, checks: [...input.checks, security] }),
      results(),
    )
    expect(result.verificationPriority.slice(0, 2).map((v) => v.id)).toEqual([
      'security-check',
      'quality-check',
    ])
    expect(result.verificationPriority[2]).toMatchObject({
      id: 'demand-check',
      priorityReason: 'isolated_rank_change',
    })
    expect(result.requiredConditionsReady).toBe(false)
  })
  it('출처 없는 범위를 생성하지 않고 미확인 시나리오는 미산정으로 보존합니다', () => {
    const input = estimationPolicy()
    expect(() =>
      prepareDecisionEstimation({
        ...input,
        parameters: [{ ...input.parameters[0]!, basis: null }],
      }),
    ).toThrow()
    const prepared = prepareDecisionEstimation({
      ...input,
      parameters: [
        { ...input.parameters[0]!, values: { low: null, base: null, high: null }, basis: null },
      ],
    })
    expect(prepared.scenarios.every((v) => v.state === 'unknown')).toBe(true)
    const result = assessDecisionEstimation(prepared, [])
    expect(result.stability.status).toBe('unknown')
    expect(result.differenceRanges).toHaveLength(0)
  })
  it('서로 양립할 수 없는 극단 조합을 계산 전에 거부합니다', () => {
    const input = estimationPolicy(),
      fx = {
        ...input.parameters[0]!,
        id: 'fx',
        label: '환율',
        unit: 'KRW_per_USD',
        values: { low: '1000', base: '1200', high: '1400' },
      }
    const combined = {
      ...input,
      parameters: [...input.parameters, fx],
      scenarios: [{ id: 'invalid', selections: { demand: 'low' as const, fx: 'high' as const } }],
      couplingRules: [
        {
          id: 'correlated-case-v1',
          parameterIds: ['demand', 'fx'],
          allowedTuples: [
            ['low', 'low'],
            ['base', 'base'],
            ['high', 'high'],
          ] as const,
        },
      ],
    }
    expect(() => prepareDecisionEstimation(combined)).toThrow()
  })
  it('함께 바뀐 변수는 공동 조건으로 표시하고 개별 효과를 만들어내지 않습니다', () => {
    const input = estimationPolicy(),
      fx = {
        ...input.parameters[0]!,
        id: 'fx',
        label: '환율',
        unit: 'KRW_per_USD',
        values: { low: '1000', base: '1200', high: '1400' },
      }
    const prepared = prepareDecisionEstimation({
      ...input,
      parameters: [...input.parameters, fx],
      scenarios: input.scenarios.map((v) => ({
        ...v,
        selections: { ...v.selections, fx: v.selections.demand! },
      })),
    })
    const result = assessDecisionEstimation(prepared, results())
    expect(
      result.parameterInfluence.every(
        (v) => v.jointSwitch && !v.isolatedSwitch && v.maximumDifferenceChange === null,
      ),
    ).toBe(true)
    expect(result.verificationPriority.find((v) => v.id === 'demand-check')?.priorityReason).toBe(
      'joint_rank_change',
    )
  })
  it('미확인 비용의 낮은 부분합을 최저 비용 대안으로 순위화하지 않습니다', () => {
    const source = results()
    source[0] = {
      ...source[0]!,
      alternatives: [
        source[0]!.alternatives[0]!,
        {
          ...source[0]!.alternatives[1]!,
          cost: unknownCost('MISSING_PRICE', ['price'], Money.of(Decimal.parse('1'), 'KRW')),
        },
      ],
    }
    const result = assessDecisionEstimation(prepareDecisionEstimation(estimationPolicy()), source)
    expect(result.scenarios.find((v) => v.id === 'low')?.leaderIds).toBeNull()
    expect(result.stability.status).toBe('unknown')
  })
  it('부분 비용과 전체 TCA 또는 비교 범위 불일치를 같은 순위로 취급하지 않습니다', () => {
    const source = results()
    source[0] = {
      ...source[0]!,
      alternatives: source[0]!.alternatives.map((v) => ({ ...v, costScope: 'full_tca' })),
    }
    expect(
      assessDecisionEstimation(
        prepareDecisionEstimation(estimationPolicy()),
        source,
      ).scenarios.find((v) => v.id === 'low')?.leaderIds,
    ).toBeNull()
  })
  it('통계 구간의 표본·방법을 요구하고 결과 시나리오 범위를 신뢰구간으로 바꾸지 않습니다', () => {
    const input = estimationPolicy(),
      parameter = input.parameters[0]!
    const basis = {
      ...parameter.basis!,
      kind: 'statistical_interval' as const,
      sampleSize: 100,
      method: 'fixture-bootstrap',
      confidenceLevel: '0.95',
      populationId: 'fixture-population',
    }
    const prepared = prepareDecisionEstimation({ ...input, parameters: [{ ...parameter, basis }] })
    expect(assessDecisionEstimation(prepared, results()).differenceRanges[0]?.interpretation).toBe(
      'scenario_range',
    )
    expect(() =>
      prepareDecisionEstimation({
        ...input,
        parameters: [{ ...parameter, basis: { ...basis, sampleSize: 0 } }],
      }),
    ).toThrow()
  })
  it('확인 항목의 입력 순서와 무관하게 정렬하고 명시적으로 해소된 항목만 제외합니다', () => {
    const input = estimationPolicy()
    const before = assessDecisionEstimation(prepareDecisionEstimation(input), results())
    const after = assessDecisionEstimation(
      prepareDecisionEstimation({ ...input, checks: [...input.checks].reverse() }),
      results(),
    )
    expect(before.verificationPriority).toEqual(after.verificationPriority)
    expect(
      assessDecisionEstimation(
        prepareDecisionEstimation({
          ...input,
          checks: input.checks.map((v) => ({ ...v, resolution: 'satisfied' })),
        }),
        results(),
      ).verificationPriority,
    ).toHaveLength(0)
  })
  it('중복·범위 밖·무효 결과와 서로 다른 고정 평가 엔진을 거부합니다', () => {
    const input = estimationPolicy(),
      prepared = prepareDecisionEstimation(input)
    expect(() =>
      prepareDecisionEstimation({
        ...input,
        parameters: [...input.parameters, input.parameters[0]!],
      }),
    ).toThrow()
    expect(() =>
      prepareDecisionEstimation({
        ...input,
        parameters: [{ ...input.parameters[0]!, validDomain: { min: '90', max: '110' } }],
      }),
    ).toThrow()
    expect(() =>
      assessDecisionEstimation(prepared, [...results(), scenarioResult('high', '5')]),
    ).toThrow()
    expect(() =>
      assessDecisionEstimation(prepared, [
        ...results().slice(0, 2),
        { ...scenarioResult('high', '120'), engineVersion: 'other-engine' },
      ]),
    ).toThrow()
  })
  it('같은 값인데 비용이 달라지거나 고정 입력 묶음이 바뀐 결과를 같은 민감도로 해석하지 않습니다', () => {
    const input = estimationPolicy(),
      prepared = prepareDecisionEstimation({
        ...input,
        parameters: [{ ...input.parameters[0]!, values: { low: '100', base: '100', high: '100' } }],
      })
    expect(() => assessDecisionEstimation(prepared, results())).toThrow()
    expect(() =>
      assessDecisionEstimation(prepareDecisionEstimation(input), [
        ...results().slice(0, 2),
        { ...scenarioResult('high', '120'), fixedInputManifestHash: 'f'.repeat(64) },
      ]),
    ).toThrow()
  })
  it('필수 조건을 하나도 정의하지 않은 상태를 검토 준비 완료로 표시하지 않습니다', () => {
    const result = assessDecisionEstimation(
      prepareDecisionEstimation({ ...estimationPolicy(), checks: [] }),
      results(),
    )
    expect(result.requiredConditionsReady).toBe(false)
    expect(result.requiredConditionsStatus).toBe('not_configured')
  })
})
