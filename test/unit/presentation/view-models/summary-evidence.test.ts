import { describe, expect, it } from 'vitest'
import type { BudgetInput } from '@/application/dtos/scenario-input'
import { COPY } from '@/presentation/copy'
import { summaryEvidence, type SummaryLabels } from '@/presentation/view-models/summary-evidence'
import { syntheticScenario } from '../../../support/application'
import { mixFixture, summaryFixture } from '../../../support/presentation'

const labels: SummaryLabels = {
  period: (periodId) => ({ Y1: '1년차', Y2: '2년차' })[periodId] ?? periodId,
  option: (optionId) => optionId,
  range: '1년차~2년차 누적',
  span: '1년차~2년차',
}

async function fixtures(budget?: BudgetInput) {
  const scenario = syntheticScenario(budget === undefined ? {} : { budget })
  const [{ summary }, { view }] = await Promise.all([
    summaryFixture(scenario),
    mixFixture(scenario),
  ])
  return { summary, view }
}

const headings = (view: { readonly sections: readonly { readonly heading: string }[] }) =>
  view.sections.map((section) => section.heading)

describe('summaryEvidence', () => {
  it('1인당 월 비용은 전체 기간 평균을 먼저 두고 기간별 값을 이어서 나열한다', async () => {
    // Arrange
    const { summary, view } = await fixtures()

    // Act
    const result = summaryEvidence(summary, view, 'perUser', labels)

    // Assert
    expect(result.title).toBe(COPY.kpi.perUserTitle)
    expect(headings(result)).toEqual(['1년차~2년차 평균', '1년차', '2년차'])
    expect(result.sections[0]?.cost).toEqual(summary.kpis.costPerUserPerMonth.cost)
    expect(result.sections[0]?.evidence).toEqual([summary.kpis.costPerUserPerMonth.evidence])
  })

  it('요청 1건당 비용도 전체 기간 평균 다음에 기간별 값을 나열한다', async () => {
    // Arrange
    const { summary, view } = await fixtures()

    // Act
    const result = summaryEvidence(summary, view, 'perRequest', labels)

    // Assert
    expect(result.title).toBe(COPY.kpi.perRequestTitle)
    expect(headings(result)).toEqual(['1년차~2년차 평균', '1년차', '2년차'])
    expect(result.sections[2]?.evidence).toEqual([
      summary.budget.periods[1]?.costPerRequest.evidence,
    ])
  })

  it('기간별 예산이면 누적 비교 다음에 기간별 비교를 나열한다', async () => {
    // Arrange
    const { summary, view } = await fixtures({
      mode: 'periods',
      currency: 'USD',
      periods: { Y1: '15000', Y2: '20000' },
    })

    // Act
    const result = summaryEvidence(summary, view, 'budget', labels)

    // Assert
    expect(result.title).toBe(COPY.kpi.budgetTitle)
    expect(headings(result)).toEqual(['1년차~2년차 누적', '1년차', '2년차'])
    expect(result.sections[0]?.cost).toEqual(summary.kpis.budgetVariance?.variance)
  })

  it('누적 예산이면 누적 비교만 보여준다', async () => {
    // Arrange
    const { summary, view } = await fixtures({ mode: 'total', currency: 'USD', total: '40000' })

    // Act
    const result = summaryEvidence(summary, view, 'budget', labels)

    // Assert
    expect(headings(result)).toEqual(['1년차~2년차 누적'])
  })

  it('예산이 없으면 예산 비교 항목이 없다', async () => {
    // Arrange
    const { summary, view } = await fixtures()

    // Act
    const result = summaryEvidence(summary, view, 'budget', labels)

    // Assert
    expect(result.sections).toEqual([])
  })

  it('기간 대상은 그 기간의 대안별 금액 근거만 보여준다', async () => {
    // Arrange
    const { summary, view } = await fixtures()

    // Act
    const result = summaryEvidence(summary, view, { periodId: 'Y2' }, labels)

    // Assert
    expect(result.title).toBe('2년차 선택 조합 비용 근거')
    expect(result.sections.length).toBeGreaterThan(0)
    expect(result.sections.every((section) => section.heading.startsWith('2년차'))).toBe(true)
  })

  it('합계 대상은 합계 근거 보기와 같은 내용을 사용한다', async () => {
    // Arrange
    const { summary, view } = await fixtures()

    // Act
    const result = summaryEvidence(summary, view, 'selected', labels)

    // Assert
    expect(result.title).toBe(COPY.totalsEvidence.selectedTitle())
  })
})
