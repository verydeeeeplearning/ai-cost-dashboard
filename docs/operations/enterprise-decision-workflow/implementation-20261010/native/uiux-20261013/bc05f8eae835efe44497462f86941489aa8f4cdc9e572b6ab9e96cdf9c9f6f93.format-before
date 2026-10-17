import { useState } from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PortfolioChoiceEditor } from '@/app/enterprise/server/portfolio-choice-editor'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import {
  portfolioChoiceDraft,
  portfolioChoiceFromDraft,
  type PortfolioChoiceDraft,
} from '@/presentation/enterprise/portfolio-choice-draft'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { caseRevision } from '../../domain/enterprise/decision-fixtures'
afterEach(() => vi.restoreAllMocks())
it('한 후보의 평가 403은 같은 조직의 다른 후보 안건 이름·선택·다음 목록도 함께 제거합니다', async () => {
  const dto = decisionPortfolioUiFixture()
  const original = dto.evaluation!.choices.slice(0, 2).map((row) =>
    portfolioChoiceDraft(row, true, {
      choiceId: row.id,
      caseId: row.display.caseId,
      caseRevisionId: row.caseRevisionId,
      alternativeRevisionId: row.alternativeRevisionId,
      evaluationRunId: row.evaluationRunId,
      evaluationFingerprint: row.evaluationFingerprint,
      frozenCaseName: row.display.caseName,
      frozenAlternativeName: row.display.alternativeName,
    }),
  )
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'list').mockResolvedValue({
    items: original.map((row) => ({
      decisionCase: { ...dto.portfolio.identity, id: row.caseId! },
      revision: {
        ...caseRevision,
        organizationId: dto.organizationId,
        dataMode: dto.dataMode,
        name: row.frozenCaseName!,
      },
      alternatives: [],
      currentDecisionRecordId: null,
    })),
    nextCursor: 'next-private-page',
  })
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'listEvaluationOptions').mockRejectedValue(
    new PlatformApiError(403, { code: 'FORBIDDEN' }),
  )
  function Harness() {
    const [choices, setChoices] = useState<readonly PortfolioChoiceDraft[]>(original)
    return (
      <>
        <PortfolioChoiceEditor
          scope={{ organizationId: dto.organizationId, dataMode: dto.dataMode }}
          sessionKey="session"
          choices={choices}
          startsAt={dto.portfolio.revision.period.start}
          busy={false}
          onChange={setChoices}
        />
        <output data-testid="references">
          {JSON.stringify(choices.map((row) => row.originalAuthorized))}
        </output>
      </>
    )
  }
  render(<Harness />)
  const reload = screen.getByRole('button', { name: '고정 평가 다시 조회 · 후보 1' })
  await waitFor(() => expect(reload).toBeEnabled())
  fireEvent.click(reload)
  await screen.findByText(
    '현재 권한으로 후보 자료를 확인할 수 없습니다. 조합의 현재 조회 권한을 다시 확인하세요.',
  )
  expect(document.body.textContent).not.toContain(original[0]!.frozenCaseName)
  expect(document.body.textContent).not.toContain(original[1]!.frozenCaseName)
  expect(screen.queryByRole('button', { name: '안건 다음 목록 · 후보 2' })).toBeNull()
  expect(screen.getByTestId('references')).toHaveTextContent('[false,false]')
  const again = screen.getByRole('button', { name: '안건 다시 조회 · 후보 2' })
  expect(again).toBeDisabled()
  expect(document.getElementById(again.getAttribute('aria-describedby')!)).toHaveTextContent(
    '현재 조회 권한을 다시 확인하세요.',
  )
})
it('두 후보의 동시 조회 실패를 모두 누적하고 한 후보만 다시 선택해도 숨겨진 원참조를 저장하지 않습니다', async () => {
  const dto = decisionPortfolioUiFixture()
  const original = dto.evaluation!.choices.slice(0, 2).map((row) =>
    portfolioChoiceDraft(row, true, {
      choiceId: row.id,
      caseId: row.display.caseId,
      caseRevisionId: row.caseRevisionId,
      alternativeRevisionId: row.alternativeRevisionId,
      evaluationRunId: row.evaluationRunId,
      evaluationFingerprint: row.evaluationFingerprint,
      frozenCaseName: row.display.caseName,
      frozenAlternativeName: row.display.alternativeName,
    }),
  )
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'list').mockRejectedValue(
    new TypeError('network failure'),
  )
  function Harness() {
    const [choices, setChoices] = useState<readonly PortfolioChoiceDraft[]>(original)
    return (
      <>
        <PortfolioChoiceEditor
          scope={{ organizationId: dto.organizationId, dataMode: dto.dataMode }}
          sessionKey="session"
          choices={choices}
          startsAt={dto.portfolio.revision.period.start}
          busy={false}
          onChange={setChoices}
        />
        <output data-testid="references">
          {JSON.stringify(choices.map((row) => row.originalAuthorized))}
        </output>
        <output data-testid="ready">
          {String(choices.every((row) => portfolioChoiceFromDraft(row) !== null))}
        </output>
        <button
          onClick={() =>
            setChoices((rows) => rows.map((row, index) => (index === 1 ? original[1]! : row)))
          }
        >
          두번째 후보만 재선택
        </button>
      </>
    )
  }
  render(<Harness />)
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
  expect(screen.getByTestId('references')).toHaveTextContent('[false,false]')
  fireEvent.click(screen.getByRole('button', { name: '두번째 후보만 재선택' }))
  expect(screen.getByTestId('ready')).toHaveTextContent('false')
})
