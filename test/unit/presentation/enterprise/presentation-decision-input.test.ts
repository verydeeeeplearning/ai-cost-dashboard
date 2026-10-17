import { describe, it, expect } from 'vitest'
import { presentationDecisionFields } from '@/application/enterprise/presentation-decision-input'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'

describe('초안의 업무 입력', () => {
  it('같은 대상과 기간으로 두 계획을 만들고 과거 초안과 미확인 결과를 보존한다', () => {
    const period = {
      start: '2026-09-01T00:00:00+09:00',
      end: '2026-10-01T00:00:00+09:00',
      timeZone: 'Asia/Seoul',
    }
    const target = {
      type: 'service',
      organizationId: '00000000-0000-4000-8000-000000000201',
      dataMode: 'demo',
      serviceId: '00000000-0000-4000-8000-000000000001',
      serviceRevisionId: '00000000-0000-4000-8000-000000000002',
    }
    const view = {
      revision: {
        name: '초안',
        purpose: '비교',
        decisionType: 'operating_model',
        ownerRole: '담당자',
        targets: [target],
        period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
      },
      alternatives: [],
    } as unknown as DecisionCaseViewDto
    const before = JSON.stringify(view)
    const fields = presentationDecisionFields(view, {
      baselineCost: '1000000',
      alternativeCost: '700000',
      baselineMinutes: '8000',
      alternativeMinutes: '6000',
      quality: '',
    })
    expect(fields.candidates.map((v) => v.components[0]!.costLines[0]!.cost)).toEqual([
      { status: 'calculated', value: { amount: '1000000', currency: 'KRW' } },
      { status: 'calculated', value: { amount: '700000', currency: 'KRW' } },
    ])
    expect(
      fields.candidates.every(
        (v) =>
          v.period === period &&
          JSON.stringify(v.components[0]!.target) === JSON.stringify(fields.targets[0]),
      ),
    ).toBe(true)
    expect(fields.targets[0]).toEqual({
      type: 'service',
      serviceId: target.serviceId,
      serviceRevisionId: target.serviceRevisionId,
    })
    expect(
      fields.candidates.every(
        (v) =>
          v.qualityRatio === null &&
          v.outcome.status === 'unknown' &&
          v.costCoverage === 'direct_only',
      ),
    ).toBe(true)
    expect(fields.candidates.map((v) => v.components[0]!.humanMinutes)).toEqual(['8000', '6000'])
    expect(JSON.stringify(view)).toBe(before)
  })
})
