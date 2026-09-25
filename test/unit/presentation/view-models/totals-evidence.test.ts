import { describe, expect, it } from 'vitest'
import { totalsEvidence } from '@/presentation/view-models/totals-evidence'
import { mixFixture } from '../../../support/presentation'

async function evidenceOf(target: 'selected' | 'baseline' | 'difference') {
  const { overview, view } = await mixFixture()
  const labels = {
    period: (periodId: string) =>
      overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
    option: (optionId: string) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    range: '1년차~2년차 누적',
  }
  return { view, evidence: totalsEvidence(view, target, labels) }
}

describe('totalsEvidence', () => {
  it('선택 조합 합계는 기간마다 대안별 금액의 근거를 보여주고 마지막에 누적 산식을 둔다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('selected')

    // Assert
    expect(evidence.title).toBe('선택 조합 합계 근거')
    const optionSections = view.selected.periods.flatMap((period) => period.options)
    expect(evidence.sections).toHaveLength(optionSections.length + 1)
    expect(evidence.sections.map(({ heading }) => heading)).toContain('1년차 · GPU 임대')
    const gpu = evidence.sections.find(({ heading }) => heading === '1년차 · GPU 임대')
    expect(gpu?.cost).toEqual(
      view.selected.periods[0]?.options.find((option) => option.optionId === 'gpu-rental')?.cost,
    )
    expect(gpu?.evidence.map(({ formulaId }) => formulaId)).toEqual([
      'capacity.gpu_count',
      'self_host.gpu_rent',
    ])
    const api = evidence.sections.find(({ heading }) => heading === '1년차 · API api-basic')
    expect(api?.evidence.map(({ formulaId }) => formulaId)).toEqual(['api.token_cost'])
    const cumulative = evidence.sections.at(-1)
    expect(cumulative?.heading).toBe('선택 조합 1년차~2년차 누적')
    expect(cumulative?.cost).toEqual(view.selected.cumulative)
    expect(cumulative?.evidence.map(({ formulaId }) => formulaId)).toEqual(['tco.cumulative'])
  })

  it('기준안 합계는 기준안 조합의 금액과 근거를 보여준다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('baseline')

    // Assert
    expect(evidence.title).toBe('기준안 합계 근거')
    expect(evidence.sections.map(({ heading }) => heading)).toContain('2년차 · API api-balanced')
    expect(evidence.sections.at(-1)?.cost).toEqual(view.baseline.cumulative)
  })

  it('기준안 대비 차이는 차이 산식과 두 조합의 누적 근거를 보여준다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('difference')

    // Assert
    expect(evidence.title).toBe('기준안 대비 차이 근거')
    expect(evidence.note).toBe('차이 = 선택 조합 누적 금액 − 기준안 누적 금액')
    expect(evidence.sections.map(({ heading, cost }) => [heading, cost])).toEqual([
      ['선택 조합 1년차~2년차 누적', view.selected.cumulative],
      ['기준안 1년차~2년차 누적', view.baseline.cumulative],
    ])
  })
})
