import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReportBrief } from '@/presentation/components/report-brief'
import {
  reportBrief,
  reportCostText,
  reportStatements,
  briefConfirmItems,
} from '@/presentation/view-models/report-view'
import { syntheticScenario, throughputSensitiveRelease } from '../../../support/application'
import { reportFixture } from '../../../support/presentation'
import { toResultDocument } from '@/application/mappers/result-document'
import { storedReportBrief } from '@/presentation/view-models/stored-report-view'

/** 임원 요약의 이름 있는 절(region)이다. */
const block = (name: string) =>
  within(screen.getByRole('article', { name: '임원 요약' })).getByRole('region', { name })

describe('reportBrief', () => {
  it('선택안 예산을 계산했어도 절감 판단에 남은 기준안 성능 조건을 현재·저장 요약에 표시한다', async () => {
    const { report, scenario } = await reportFixture()
    const changed = {
      ...report,
      record: { ...report.record, verification: 'verified' as const },
      summary: {
        ...report.summary,
        record: { ...report.summary.record, verification: 'verified' as const },
        assumptions: [],
        statements: report.summary.statements.map((statement) => ({
          ...statement,
          status:
            statement.questionType === 'savings'
              ? ('conditional' as const)
              : ('recommend' as const),
          conditions: [],
          reasons:
            statement.questionType === 'savings'
              ? [{ code: 'RESPONSE_SPEED_UNCONFIRMED', subjects: ['chat'] }]
              : [],
        })),
      },
    }
    expect(changed.summary.budget.cumulative.status).toBe('calculated')
    expect(changed.summary.savings.baselineCumulative.status).toBe('calculated')
    expect(reportBrief(changed).toConfirm.some((text) => text.includes('응답 속도'))).toBe(true)
    expect(
      storedReportBrief(toResultDocument(changed, scenario)).toConfirm.some((text) =>
        text.includes('응답 속도'),
      ),
    ).toBe(true)
  })
  it('절감액은 요약 화면과 같이 부호 대신 절감·증가 문구로 표시한다', async () => {
    // Arrange
    const { report, scenario } = await reportFixture()

    // Act
    const current = reportBrief(report).savings.value
    const stored = storedReportBrief(toResultDocument(report, scenario)).savings.value

    // Assert
    for (const value of [current, stored]) {
      expect(value).not.toMatch(/^[-+]/)
      expect(value).toMatch(/절감$|증가$|차이 없음$/)
    }
  })
  it('확인 항목이 1쪽의 한도를 넘으면 남은 항목 수와 전체 근거를 안내한다', () => {
    const items = briefConfirmItems(
      'verified',
      ['가격', '입력', '품질', '속도', '캐시', '범위'],
      ['수요', '환율'],
    )
    expect(items).toHaveLength(5)
    expect(items.at(-1)).toContain('확인 항목 4개')
    expect(items.at(-1)).toContain('전체 보고서')
  })
  it('민감도 확인이 없어도 미검증 가격은 현재·저장 요약의 확인 목록에서 빠지지 않는다', async () => {
    const { report, scenario } = await reportFixture()
    const changed = {
      ...report,
      record: { ...report.record, verification: 'unverified' as const },
      summary: {
        ...report.summary,
        record: { ...report.summary.record, verification: 'unverified' as const },
        assumptions: [],
      },
    }
    const current = reportBrief(changed)
    const stored = storedReportBrief(toResultDocument(changed, scenario))
    expect(current.toConfirm.some((text) => text.includes('가격 근거'))).toBe(true)
    expect(stored.toConfirm.some((text) => text.includes('가격 근거'))).toBe(true)
    render(<ReportBrief brief={current} />)
    expect(block('확정에 필요한 항목')).not.toHaveTextContent('추가로 확인할 항목이 없다')
  })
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

  it('민감도 확인은 가격·성능 조건과 합치며 항목이 많으면 전체 보고를 안내한다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const brief = reportBrief(report)

    // Assert
    const expected = report.summary.assumptions.filter(
      (assumption) => assumption.changesDecision || assumption.base.preferred === 'undetermined',
    )
    expect(brief.toConfirm.length).toBeLessThanOrEqual(5)
    expect(
      expected.every(
        (item) =>
          brief.toConfirm.some((text) => text.includes(item.label)) ||
          brief.toConfirm.some((text) => text.includes('전체 보고서')),
      ),
    ).toBe(true)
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

  it('임원 요약 용지(brief-sheet)는 결론, 필요 예산, 절감액을 앞에 두고 확인 항목을 뒤에 둔다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    render(<ReportBrief brief={reportBrief(report)} />)

    // Assert
    const sheet = screen.getByTestId('brief-sheet')
    expect(sheet).toBe(screen.getByRole('article', { name: '임원 요약' }))
    const names = within(sheet)
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label') ?? region.querySelector('h2')?.textContent)
    expect(names.slice(0, 3)).toEqual(['결론', '필요 예산', '절감액'])
    expect(names.indexOf('확정에 필요한 항목')).toBeGreaterThan(2)
  })

  it('예시 조직으로 계산한 요약은 용지 머리에 예시 표시를, 가격 확인일 옆에 검증 상태를 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const example = {
      ...report,
      summary: { ...report.summary, exampleOrganization: true },
    }

    // Act
    render(<ReportBrief brief={reportBrief(example)} />)

    // Assert
    const sheet = screen.getByTestId('brief-sheet')
    expect(within(sheet).getByText('예시 조직 기준')).toBeInTheDocument()
    expect(sheet).toHaveTextContent(
      `가격 확인일 ${report.record.priceAsOf} · ${report.summary.record.verification === 'verified' ? '가격 확인' : '검증 전'}`,
    )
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
      '현재 보고서에 기록한 추가 확인 항목이 없다.',
    )
  })
})
