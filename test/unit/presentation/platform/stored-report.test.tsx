import { cleanup, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { toResultDocument } from '@/application/mappers/result-document'
import {
  StoredReport,
  StoredReportDocument,
} from '@/presentation/components/platform/stored-report'
import { ReportView } from '@/presentation/components/report-view'
import { hardwareScenario } from '../../../support/hardware-options'
import { platformProjectViews } from '../../../support/platform-project-views'
import { reportFixture } from '../../../support/presentation'

describe('저장한 보고서', () => {
  it('고정 실행은 같은 저장 금액의 임원 요약으로 시작하고 내부 링크와 전체 보고를 제공한다', async () => {
    const f = await platformProjectViews()
    const user = userEvent.setup()
    const clipboard = vi.spyOn(navigator.clipboard, 'writeText')
    render(<StoredReport report={f.storedReport} />)
    expect(screen.getByRole('heading', { name: '임원 요약' })).toBeInTheDocument()
    expect(screen.getByText(/저장한 실행의 결과/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '내부 검토 링크 복사' }))
    expect(clipboard).toHaveBeenCalledWith(
      `${window.location.origin}/calculations/${f.run.id}/report`,
    )
    await user.click(screen.getByRole('button', { name: '전체 보고서 보기' }))
    expect(screen.getByRole('heading', { name: '저장한 계산 보고서' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'JSON 내려받기' })).toHaveAttribute(
      'href',
      `/api/calculations/${f.run.id}/export?format=json`,
    )
  })
  it('저장 문서의 금액과 계산 기준을 표시하고, 근거 버튼을 표시하지 않는다', async () => {
    const f = await platformProjectViews()
    const document = {
      ...f.storedReport.resultDocument,
      selected: {
        ...f.storedReport.resultDocument.selected,
        cumulative: {
          ...f.storedReport.resultDocument.selected.cumulative,
          status: 'calculated' as const,
          amount: '987654',
          currency: 'USD',
        },
      },
    }
    render(
      <StoredReport report={{ ...f.storedReport, resultDocument: document }} onPrint={vi.fn()} />,
    )
    await userEvent.click(screen.getByRole('button', { name: '전체 보고서 보기' }))
    expect(screen.getByText(/저장한 결과로 만든 보고서다/)).toBeInTheDocument()
    expect(screen.getByText('당시 성능 근거 미보존')).toBeInTheDocument()
    expect(screen.getAllByText(/987,654/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /근거/ })).not.toBeInTheDocument()
    for (const name of ['결론', '핵심 지표', '기간별 비용', '업무별 선택', '확인이 필요한 가정'])
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'JSON 내려받기' })).toHaveAttribute(
      'href',
      `/api/calculations/${f.run.id}/export?format=json`,
    )
  })
})

describe('저장한 보고서 하드웨어 대안', () => {
  it('저장 보고서와 공개 링크는 브라우저 보고서와 같은 규칙으로 하드웨어 대안의 출처와 전환 조건을 표시한다', async () => {
    // Arrange
    const scenario = hardwareScenario(undefined, {
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })
    const { report } = await reportFixture(scenario)
    const hardwareText = () => ({
      sources: screen.getByRole('group', { name: '하드웨어 대안: NeoCloud GPU · B200' })
        .textContent,
      tipping: screen.getByRole('list', { name: '하드웨어 대안별 전환 조건' }).textContent,
    })
    render(<ReportView report={report} />)
    const browser = hardwareText()
    cleanup()

    // Act
    render(
      <StoredReportDocument
        document={toResultDocument(report, scenario)}
        record={{
          calculationKey: report.record.runId,
          engineVersion: report.record.engineVersion,
          createdAt: '2026-09-29T00:00:00.000Z',
          resultHash: null,
        }}
        publicView
      />,
    )

    // Assert
    expect(hardwareText()).toEqual(browser)
    expect(
      within(screen.getByRole('region', { name: '계산 기준' })).getByRole('group', {
        name: '하드웨어 대안: NeoCloud GPU · B200',
      }),
    ).toBeInTheDocument()
  })
})
