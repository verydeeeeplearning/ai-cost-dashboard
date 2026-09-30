import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReportBrief } from '@/presentation/components/report-brief'
import {
  reportBrief,
  reportCostText,
  reportStatements,
} from '@/presentation/view-models/report-view'
import { syntheticScenario, throughputSensitiveRelease } from '../../../support/application'
import { reportFixture } from '../../../support/presentation'

/** 임원 요약의 이름 있는 절(region)이다. */
const block = (name: string) =>
  within(screen.getByRole('article', { name: '임원 요약' })).getByRole('region', { name })

describe('reportBrief', () => {
  it('보고서와 같은 결론 문장과 핵심 지표 금액으로 임원 요약을 만든다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const brief = reportBrief(report)

    // Assert
    const statement = reportStatements(report).find(
      ({ questionType }) => questionType === 'deployment_mix',
    )
    expect(brief.conclusion?.text.headline).toBe(statement?.text.headline)
    expect(brief.budget.value).toBe(reportCostText(report.summary.budget.cumulative, 'compact'))
    // 절감액은 큰 글자로 표시하므로 값에는 금액만 두고, 증감률은 설명에 둔다.
    expect(brief.savings.value).not.toContain('%')
    expect(brief.savings.label).toMatch(/%/)
    expect(brief.priceAsOf).toBe(report.record.priceAsOf)
    expect(brief.runId).toBe(report.record.runId)
  })

  it('결론이 달라지는 조건은 4개까지만 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(syntheticScenario(), throughputSensitiveRelease())

    // Act
    const brief = reportBrief(report)

    // Assert
    expect(brief.conditions.length).toBeGreaterThanOrEqual(1)
    expect(brief.conditions.length).toBeLessThanOrEqual(4)
    // 전환 기준은 값만이 아니라 조건과 결과를 설명하는 문장으로 표시한다.
    expect(brief.conditions[0]).toMatch(/다\.$/)
  })

  it('확정에 필요한 항목은 결론을 바꾸거나 우열을 판단할 수 없는 가정이다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const brief = reportBrief(report)

    // Assert
    const expected = report.summary.assumptions.filter(
      (assumption) => assumption.changesDecision || assumption.base.preferred === 'undetermined',
    )
    expect(brief.toConfirm).toHaveLength(Math.min(expected.length, 5))
    brief.toConfirm.forEach((item, index) => {
      expect(item).toContain(expected[index]!.label)
    })
  })
})

describe('ReportBrief', () => {
  it('결론, 필요 예산, 절감액, 조건부 사유, 확정에 필요한 항목, 가격 확인일을 1쪽 문서로 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const brief = reportBrief(report)

    // Act
    render(<ReportBrief brief={brief} />)

    // Assert
    const article = screen.getByRole('article', { name: '임원 요약' })
    expect(article).toHaveAttribute('data-print-document', 'brief')
    expect(block('결론')).toHaveTextContent(brief.conclusion!.text.headline)
    expect(block('필요 예산')).toHaveTextContent(brief.budget.value)
    expect(block('절감액')).toHaveTextContent(brief.savings.value)
    expect(block('조건부 사유')).toBeInTheDocument()
    expect(block('결론이 달라지는 조건')).toBeInTheDocument()
    expect(block('확정에 필요한 항목')).toBeInTheDocument()
    expect(article).toHaveTextContent(`가격 확인일 ${report.record.priceAsOf}`)
    expect(article).toHaveTextContent(report.record.runId)
  })

  it('조건부 사유나 확정에 필요한 항목이 없으면 없다고 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const brief = { ...reportBrief(report), reasons: [], toConfirm: [] }

    // Act
    render(<ReportBrief brief={brief} />)

    // Assert
    expect(block('조건부 사유')).toHaveTextContent('조건부 사유가 없다.')
    expect(block('확정에 필요한 항목')).toHaveTextContent(
      '결론을 바꾸는 가정이 없어 추가로 확인할 항목이 없다.',
    )
  })
})
