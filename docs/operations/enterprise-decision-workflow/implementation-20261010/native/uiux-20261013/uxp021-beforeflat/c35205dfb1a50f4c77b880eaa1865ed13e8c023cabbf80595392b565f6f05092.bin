import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import { PortfolioChoiceSelector } from '@/presentation/enterprise/portfolio-choice-selector'
import {
  emptyPortfolioChoiceDraft,
  type PortfolioChoiceDraft,
} from '@/presentation/enterprise/portfolio-choice-draft'
import { useState } from 'react'
import type { DecisionEvaluationOption } from '@/application/enterprise/dtos/decision-evaluation-options'
import { PortfolioChoiceEditor } from '@/app/enterprise/server/portfolio-choice-editor'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
const evaluation: DecisionEvaluationOption = {
  evaluationRunId: '00000000-0000-4000-8000-000000000001',
  evaluationFingerprint: 'a'.repeat(64),
  caseRevisionId: '00000000-0000-4000-8000-000000000002',
  caseName: '고정 당시 업무 안건',
  format: 'ai-cost-dashboard/decision-evaluation',
  version: 1,
  engineVersion: 'fixed-v1',
  createdAt: '2026-10-13T00:00:00Z',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  currency: 'KRW',
  sourceState: 'readable',
  alternatives: [
    {
      alternativeRevisionId: '00000000-0000-4000-8000-000000000003',
      alternativeName: '고정 당시 대안 이름',
      period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    },
  ],
}
describe('이름으로 고정 후보 선택', () => {
  it('평가 선택을 해제할 때 이전 고정 이름이 다시 표시되지 않습니다', async () => {
    function Harness() {
      const [draft, setDraft] = useState<PortfolioChoiceDraft>({
        ...emptyPortfolioChoiceDraft('row', evaluation.period.start),
        caseId: '00000000-0000-4000-8000-000000000004',
        reference: evaluation,
        alternativeRevisionId: evaluation.alternatives[0]!.alternativeRevisionId,
        originalAuthorized: true,
        frozenCaseName: '이전 개정 안건',
        frozenAlternativeName: '이전 선택 대안',
      })
      return (
        <PortfolioChoiceSelector
          draft={draft}
          index={0}
          cases={[]}
          evaluations={[evaluation]}
          busy={false}
          onChange={setDraft}
          onCaseChange={vi.fn()}
        />
      )
    }
    render(<Harness />)
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' }), '')
    expect(screen.queryByText('이전 개정 안건')).not.toBeInTheDocument()
    expect(screen.queryByText('이전 선택 대안')).not.toBeInTheDocument()
    expect(screen.queryByText('연결한 고정 근거')).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toHaveValue('')
  })
  it('이름·개정·시각이 같은 평가도 충돌하지 않는 평가 참조로 구분합니다', () => {
    const items = [
      evaluation,
      { ...evaluation, evaluationRunId: '00000000-0000-4000-8000-000000000009' },
    ]
    render(
      <PortfolioChoiceSelector
        draft={{
          ...emptyPortfolioChoiceDraft('row', evaluation.period.start),
          caseId: '00000000-0000-4000-8000-000000000004',
        }}
        index={0}
        cases={[]}
        evaluations={items}
        busy={false}
        onChange={vi.fn()}
        onCaseChange={vi.fn()}
      />,
    )
    const options = within(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' }))
      .getAllByRole('option')
      .slice(1)
    expect(new Set(options.map((item) => item.textContent)).size).toBe(2)
    expect(options[0]).toHaveTextContent(items[0]!.evaluationRunId)
    expect(options[1]).toHaveTextContent(items[1]!.evaluationRunId)
  })
  it('후보가 없는 조합에서도 이전 참조를 복제하지 않는 빈 편집 행을 추가합니다', async () => {
    const read = vi
      .spyOn(EnterpriseDecisionApiClient.prototype, 'list')
      .mockResolvedValue({ items: [], nextCursor: null })
    function Harness() {
      const [choices, setChoices] = useState<readonly PortfolioChoiceDraft[]>([])
      return (
        <PortfolioChoiceEditor
          scope={{ organizationId: '00000000-0000-4000-8000-000000000004', dataMode: 'demo' }}
          sessionKey="session"
          choices={choices}
          startsAt={evaluation.period.start}
          busy={false}
          onChange={setChoices}
        />
      )
    }
    render(<Harness />)
    await userEvent.setup().click(screen.getByRole('button', { name: '후보 추가' }))
    expect(await screen.findByText('현재 권한으로 조회할 수 있는 안건이 없습니다.')).toBeVisible()
    expect(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toHaveValue('')
    expect(screen.queryByText('연결한 고정 근거')).toBeNull()
    read.mockRestore()
  })
  it('평가가 하나여도 선택 전에는 대안이나 참조를 채우지 않습니다', async () => {
    const onChange = vi.fn()
    render(
      <PortfolioChoiceSelector
        draft={emptyPortfolioChoiceDraft('row', '2026-10-01T00:00:00Z')}
        index={0}
        cases={[]}
        evaluations={[]}
        busy={false}
        onChange={onChange}
        onCaseChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('combobox', { name: '안건 선택 · 후보 1' })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toBeDisabled()
    expect(screen.queryByRole('textbox', { name: /평가 지문/ })).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: '안건 선택 · 후보 1' }), '')
  })
  it('이름으로 평가와 대안을 각각 고른 뒤 정확한 고정 참조를 표시합니다', async () => {
    function Harness() {
      const [draft, setDraft] = useState<PortfolioChoiceDraft>({
        ...emptyPortfolioChoiceDraft('row', evaluation.period.start),
        caseId: '00000000-0000-4000-8000-000000000004',
      })
      return (
        <PortfolioChoiceSelector
          draft={draft}
          index={0}
          cases={[]}
          evaluations={[evaluation]}
          busy={false}
          onChange={setDraft}
          onCaseChange={vi.fn()}
        />
      )
    }
    render(<Harness />)
    const user = userEvent.setup()
    await user.selectOptions(
      screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' }),
      evaluation.evaluationRunId,
    )
    expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toHaveValue('')
    await user.selectOptions(
      screen.getByRole('combobox', { name: '대안 선택 · 후보 1' }),
      evaluation.alternatives[0]!.alternativeRevisionId,
    )
    expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toHaveDisplayValue(
      '고정 당시 대안 이름',
    )
    await user.click(screen.getByText('연결한 고정 근거'))
    expect(screen.getByText(evaluation.evaluationFingerprint)).toBeVisible()
    expect(screen.getByText(evaluation.caseRevisionId)).toBeVisible()
    expect(screen.queryByRole('textbox', { name: /평가 실행|평가 지문/ })).toBeNull()
  })
})
