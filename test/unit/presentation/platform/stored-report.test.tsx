import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StoredReport } from '@/presentation/components/platform/stored-report'
import { platformProjectViews } from '../../../support/platform-project-views'

describe('저장한 보고서', () => {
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
    expect(screen.getByText(/저장한 결과로 만든 보고서다/)).toBeInTheDocument()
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
