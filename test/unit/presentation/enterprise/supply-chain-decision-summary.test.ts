import { describe, expect, it } from 'vitest'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { buildSupplyChainDecisionSummary } from '@/presentation/enterprise/supply-chain-decision-summary'

type Row = SupplyChainComparisonDto['rows'][number]
const row = (overrides: Partial<Row> = {}): Row => ({
  alternativeRevisionId: 'alternative-a',
  name: '합성 대안',
  cost: { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
  costCoverage: 'full_tca',
  providedCosts: null,
  quality: null,
  resultBinding: null,
  counts: null,
  checks: [],
  requiredConstraints: [],
  eligibility: 'eligible',
  executionEligible: false,
  unitCost: null,
  rank: null,
  missingEvidence: [],
  capacity: [],
  ...overrides,
})
const projection = (rows: readonly Row[]) => ({
  projectionHash: 'b'.repeat(64),
  selectionRecommended: false as const,
  rows,
})

describe('D02 표시 전용 판단 요약', () => {
  it('세 서버 판정과 순위 미제공·실제 0·부분 원가를 그대로 보존합니다', () => {
    const rows = [
      row(),
      row({ alternativeRevisionId: 'b', eligibility: 'excluded', rank: 4 }),
      row({
        alternativeRevisionId: 'c',
        eligibility: 'pending_validation',
        costCoverage: 'direct_only',
        cost: {
          status: 'unknown',
          reasonCode: 'MISSING',
          missingFields: ['human_review'],
          knownPartial: { amount: '10', currency: 'KRW' },
        },
      }),
    ]
    const input = projection(rows)
    const before = structuredClone(input)
    const summary = buildSupplyChainDecisionSummary(input)
    expect(summary.projectionHash).toBe(input.projectionHash)
    expect(summary.selectionRecommended).toBe(false)
    expect(summary.items.map((item) => item.source)).toEqual(rows)
    expect(summary.items[0]!.source.unitCost).toBeNull()
    expect(summary.items[0]!.source.rank).toBeNull()
    expect(summary.items[2]!.source.cost).toEqual(rows[2]!.cost)
    expect(input).toEqual(before)
  })

  it('필수 미충족과 미확인 신호를 대안별로 구분합니다', () => {
    const mixed = row({
      eligibility: 'excluded',
      checks: [
        { condition: 'quality', state: 'fail', basis: 'synthetic', reason: '품질 기준 미충족' },
        { condition: 'slo', state: 'unknown', basis: 'synthetic', reason: '지연 근거 없음' },
      ],
      requiredConstraints: [
        { constraintId: 'budget', kind: 'budget', status: 'violated', required: true },
        { constraintId: 'quality', kind: 'quality', status: 'undetermined', required: true },
      ],
      missingEvidence: ['registered_result'],
    })
    const summary = buildSupplyChainDecisionSummary(
      projection([mixed, row({ alternativeRevisionId: 'other' })]),
    )
    expect(summary.items[0]!.failedChecks).toEqual([mixed.checks[0]])
    expect(summary.items[0]!.unknownChecks).toEqual([mixed.checks[1]])
    expect(summary.items[0]!.violatedConstraints).toEqual([mixed.requiredConstraints[0]])
    expect(summary.items[0]!.undeterminedConstraints).toEqual([mixed.requiredConstraints[1]])
    expect(summary.items[0]!.missingEvidence).toEqual(['registered_result'])
    expect(summary.items[1]!.missingEvidence).toEqual([])
  })

  it('checks가 모두 통과해도 missingEvidence만 있는 대안의 확인 요청을 유지합니다', () => {
    const source = row({
      checks: [{ condition: 'quality', state: 'pass', basis: 'synthetic', reason: '확인' }],
      missingEvidence: ['same_population_cost'],
    })
    const item = buildSupplyChainDecisionSummary(projection([source])).items[0]!
    expect(item.source.eligibility).toBe('eligible')
    expect(item.missingEvidence).toEqual(['same_population_cost'])
    expect(item.failedChecks).toEqual([])
    expect(item.unknownChecks).toEqual([])
  })

  it('빈 결과에 후보나 금액을 만들지 않습니다', () => {
    expect(buildSupplyChainDecisionSummary(projection([])).items).toEqual([])
  })

  it('공동 충족 분모가 0이어도 단위 원가를 0이나 새 금액으로 계산하지 않습니다', () => {
    const source = row({
      counts: { evaluated: '10', jointPassed: '0', missing: '0' },
      unitCost: null,
      missingEvidence: ['joint_denominator_zero'],
    })
    const item = buildSupplyChainDecisionSummary(projection([source])).items[0]!
    expect(item.source.counts).toEqual(source.counts)
    expect(item.source.unitCost).toBeNull()
    expect(item.missingEvidence).toEqual(['joint_denominator_zero'])
  })
})
