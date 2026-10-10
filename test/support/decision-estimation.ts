import type {
  DecisionEstimationPolicy,
  DecisionScenarioResult,
} from '@/domain/enterprise/decision-estimation-policy'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
export const estimationScope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'demo' as const,
}
export function estimationPolicy(): DecisionEstimationPolicy {
  return {
    ...estimationScope,
    id: 'estimation-policy-v1',
    contentHash: 'a'.repeat(64),
    syntheticDependency: true,
    period: {
      start: '2026-10-01T00:00:00+09:00',
      end: '2026-11-01T00:00:00+09:00',
      timeZone: 'Asia/Seoul',
    },
    currency: 'KRW',
    costScope: 'direct_only',
    baselineAlternativeId: 'baseline',
    alternativeIds: ['baseline', 'candidate'],
    parameters: [
      {
        id: 'demand',
        label: '월 수요',
        unit: 'items_per_month',
        values: { low: '80', base: '100', high: '120' },
        validDomain: { min: '0', max: '1000000' },
        reason: '합성 수요 시나리오',
        basis: {
          kind: 'scenario_range',
          referenceId: 'demand-range-v1',
          referenceHash: 'b'.repeat(64),
          sourceRef: 'synthetic://demand/range',
        },
      },
    ],
    scenarios: [
      { id: 'low', selections: { demand: 'low' } },
      { id: 'base', selections: { demand: 'base' } },
      { id: 'high', selections: { demand: 'high' } },
    ],
    couplingRules: [],
    checks: [
      {
        id: 'demand-check',
        question: '자동 수요 집계로 가정을 확인합니다.',
        ownerRole: '업무 책임자',
        method: '자동 집계 갱신',
        parameterIds: ['demand'],
        mandatory: false,
        category: 'cost_input',
        resolution: 'unconfirmed',
        effort: { days: '1', cost: '0' },
      },
      {
        id: 'quality-check',
        question: '최소 품질 조건을 확인합니다.',
        ownerRole: '품질 담당자',
        method: '고정 표본 검증',
        parameterIds: [],
        mandatory: true,
        category: 'quality',
        resolution: 'unconfirmed',
        effort: { days: '2', cost: '100' },
      },
    ],
  }
}
export function scenarioResult(id: string, candidate: string): DecisionScenarioResult {
  return {
    scenarioId: id,
    engineVersion: 'fixture-engine/1',
    fixedInputManifestHash: 'd'.repeat(64),
    inputManifestHash: 'c'.repeat(64),
    syntheticDependency: true,
    alternatives: [
      {
        id: 'baseline',
        cost: calculatedCost(Money.of(Decimal.parse('100'), 'KRW')),
        costScope: 'direct_only',
        costComparison: 'comparable',
      },
      {
        id: 'candidate',
        cost: calculatedCost(Money.of(Decimal.parse(candidate), 'KRW')),
        costScope: 'direct_only',
        costComparison: 'comparable',
      },
    ],
  }
}
