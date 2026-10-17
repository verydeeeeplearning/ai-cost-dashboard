import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ServerInvestmentPanel } from '@/app/enterprise/server/server-investment-panel'
import {
  EnterpriseInvestmentApiClient,
  investmentServerDraft,
  type InvestmentServerView,
  type PortfolioServerPreview,
  type PortfolioServerEvaluation,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import type { DecisionEvaluationOption } from '@/application/enterprise/dtos/decision-evaluation-options'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'
import { caseRevision, uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('@/app/enterprise/server/server-workspace-shell-context', () => ({
  useWorkspaceShellContext: () => {},
}))
vi.mock('@/app/enterprise/server/server-investment-workflows-panel', () => ({
  ServerInvestmentWorkflowsPanel: () => null,
}))
vi.mock('@/app/enterprise/server/server-project-budget-panel', () => ({
  ServerProjectBudgetPanel: () => null,
}))
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => vi.restoreAllMocks())

function fixture(linkedResource = false) {
  const dto = decisionPortfolioUiFixture()
  const document = dto.evaluation!.document
  if (document.version !== 2) throw new Error('이 시험은 v2 고정 평가입니다.')
  const sourceChoices = dto.evaluation!.choices
  const view: InvestmentServerView = {
    ...dto.portfolio,
    ...(linkedResource
      ? {
          identity: { ...dto.portfolio.identity, currentRevisionId: uid(502), generation: 2 },
          revision: {
            ...dto.portfolio.revision,
            id: uid(502),
            revisionNo: 2,
            parentRevisionId: dto.portfolio.revision.id,
            choices: dto.portfolio.revision.choices.map((row, index) =>
              index === 0 ? { ...row, resourceUsageRevisionIds: [uid(901)] } : row,
            ),
          },
        }
      : {}),
    choiceDisplays: sourceChoices.map((row) => ({
      choiceId: row.id,
      caseId: row.display.caseId,
      caseRevisionId: row.caseRevisionId,
      alternativeRevisionId: row.alternativeRevisionId,
      evaluationRunId: row.evaluationRunId,
      evaluationFingerprint: row.evaluationFingerprint,
      frozenCaseName: row.display.caseName,
      frozenAlternativeName: row.display.alternativeName,
    })),
  }
  const bootstrap = {
    scenario: { tca: { organizationId: dto.organizationId, dataMode: dto.dataMode } },
    scenarioRevisionId: uid(900),
    portfolioFields: investmentServerDraft(view),
  } as unknown as ServerWorkspaceBootstrap
  sessionStorage.setItem('enterprise-server-ref:portfolio', view.identity.id)
  const frozen: PortfolioServerEvaluation = {
    organizationId: dto.organizationId,
    dataMode: dto.dataMode,
    id: uid(700),
    portfolioRevisionId: dto.portfolio.revision.id,
    createdAt: '2026-10-14T00:00:00Z',
    createdBy: uid(1),
    document,
  }
  if (!linkedResource) {
    sessionStorage.setItem('enterprise-server-ref:portfolioRun', frozen.id)
    sessionStorage.setItem('enterprise-server-ref:portfolioFingerprint', document.fingerprint)
  }
  const api = EnterpriseInvestmentApiClient.prototype
  vi.spyOn(api, 'read').mockResolvedValue(view)
  vi.spyOn(api, 'readEvaluation').mockResolvedValue(frozen)
  vi.spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'currentDecision').mockResolvedValue(
    null,
  )
  const preview = vi.spyOn(api, 'preview').mockResolvedValue(document)
  const freeze = vi.spyOn(api, 'freeze').mockResolvedValue(frozen)
  const select = vi.spyOn(api, 'select')
  const revise = vi.spyOn(api, 'revise')
  const create = vi.spyOn(api, 'create')
  const exportCsv = vi.spyOn(api, 'exportCsv').mockResolvedValue({
    fileName: 'previous.csv',
    mimeType: 'text/csv',
    content: '고정된 이전 평가 CSV',
  })
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'list').mockResolvedValue({
    items: sourceChoices.map((row) => ({
      decisionCase: {
        ...dto.portfolio.identity,
        id: row.display.caseId,
        currentRevisionId: row.caseRevisionId,
      },
      revision: {
        ...caseRevision,
        organizationId: dto.organizationId,
        dataMode: dto.dataMode,
        id: row.caseRevisionId,
        entityId: row.display.caseId,
        name: row.display.caseName,
        period: dto.portfolio.revision.period,
        alternativeRevisionIds: [row.alternativeRevisionId],
      },
      alternatives: [],
      currentDecisionRecordId: null,
    })),
    nextCursor: null,
  })
  const other = sourceChoices[1]!
  const option: DecisionEvaluationOption = {
    evaluationRunId: other.evaluationRunId,
    evaluationFingerprint: other.evaluationFingerprint,
    caseRevisionId: other.caseRevisionId,
    caseName: other.display.caseName,
    format: 'ai-cost-dashboard/decision-evaluation',
    version: 1,
    engineVersion: 'fixed-unit-fixture',
    createdAt: frozen.createdAt,
    period: dto.portfolio.revision.period,
    currency: dto.portfolio.revision.currency,
    sourceState: 'readable',
    alternatives: [
      {
        alternativeRevisionId: other.alternativeRevisionId,
        alternativeName: other.display.alternativeName,
        period: dto.portfolio.revision.period,
      },
    ],
  }
  const evaluationOptions = vi
    .spyOn(EnterpriseDecisionApiClient.prototype, 'listEvaluationOptions')
    .mockResolvedValue({
      organizationId: dto.organizationId,
      dataMode: dto.dataMode,
      caseId: other.display.caseId,
      items: [option],
      nextCursor: null,
    })
  return {
    bootstrap,
    view,
    document,
    frozen,
    other,
    preview,
    freeze,
    select,
    revise,
    create,
    exportCsv,
    evaluationOptions,
  }
}
async function selectOtherCandidate(f: ReturnType<typeof fixture>) {
  const cases = screen.getByRole('combobox', { name: '안건 선택 · 후보 1' })
  await waitFor(() => expect(cases).toBeEnabled())
  fireEvent.change(cases, { target: { value: f.other.display.caseId } })
  const evaluations = screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' })
  await waitFor(() => expect(evaluations).toBeEnabled())
  fireEvent.change(evaluations, { target: { value: f.other.evaluationRunId } })
  fireEvent.change(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' }), {
    target: { value: f.other.alternativeRevisionId },
  })
}
it.each(['이름', '후보', '시작 시각', '준비 시각'] as const)(
  '고정 후 %s 변경은 미리보기·열린 확인을 무효화하고 이전 평가만 명시적으로 출력합니다',
  async (field) => {
    const f = fixture()
    render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" />)
    await screen.findByTestId('portfolio-fingerprint')
    const preview = screen.getByRole('button', { name: '서버 조합 미리보기' })
    await waitFor(() => expect(preview).toBeEnabled())
    fireEvent.click(preview)
    await screen.findByRole('table', { name: '조합 미리보기 비용' })
    fireEvent.click(screen.getByRole('button', { name: '서버 조합 고정 저장' }))
    expect(screen.getByRole('dialog', { name: '조합 고정 저장 확인' })).toBeVisible()
    if (field === '이름')
      fireEvent.change(screen.getByLabelText('조합 이름'), { target: { value: '새 편집 이름' } })
    else if (field === '후보') await selectOtherCandidate(f)
    else {
      const row = f.view.revision
      if (!('choices' in row)) throw new Error('조합 fixture가 필요합니다.')
      const at = new Date(
        Date.parse(row.choices[0]!.startsAt) + (field === '시작 시각' ? -3_600_000 : 3_600_000),
      ).toISOString()
      fireEvent.change(screen.getByLabelText(`${field} · 후보 1`), { target: { value: at } })
    }
    expect(screen.queryByRole('table', { name: '조합 미리보기 비용' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: '조합 고정 저장 확인' })).toBeNull()
    expect(screen.getByRole('button', { name: '서버 조합 고정 저장' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '서버 조합 미리보기' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '고정 조합 선택 기록' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '서버 조합 개정 저장' })).toBeEnabled()
    expect(screen.getByRole('heading', { name: '이전 저장 평가' })).toBeVisible()
    const oldExport = screen.getByRole('button', { name: '이전 저장 평가 CSV 받기' })
    expect(oldExport).toBeEnabled()
    fireEvent.click(oldExport)
    await screen.findByDisplayValue('고정된 이전 평가 CSV')
    expect(f.exportCsv).toHaveBeenCalledWith(
      expect.anything(),
      f.view.identity.id,
      f.frozen.id,
      f.document.fingerprint,
      expect.any(AbortSignal),
    )
    expect(f.freeze).not.toHaveBeenCalled()
    expect(f.select).not.toHaveBeenCalled()
  },
)
it('조회 세대가 바뀐 뒤 늦은 미리보기 응답은 현재 미리보기·고정 확인을 복원하지 않습니다', async () => {
  const f = fixture()
  let resolve!: (value: PortfolioServerPreview) => void
  f.preview.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  const screenView = render(
    <ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" sessionKey="before" />,
  )
  await screen.findByTestId('portfolio-fingerprint')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '서버 조합 미리보기' })).toBeEnabled(),
  )
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 미리보기' }))
  await waitFor(() => expect(f.preview).toHaveBeenCalledOnce())
  expect(screen.getByLabelText('조합 이름')).toBeDisabled()
  const signal = f.preview.mock.calls[0]![3]!
  screenView.rerender(
    <ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" sessionKey="after" />,
  )
  await screen.findByTestId('portfolio-fingerprint')
  await act(async () => resolve(f.document))
  expect(signal.aborted).toBe(true)
  expect(screen.queryByRole('table', { name: '조합 미리보기 비용' })).toBeNull()
  expect(screen.queryByRole('dialog', { name: '조합 고정 저장 확인' })).toBeNull()
  expect(screen.getByRole('button', { name: '서버 조합 고정 저장' })).toBeDisabled()
})
it('같은 조회 세대에서 후보 참조가 무효화되면 취소되지 않은 늦은 미리보기도 복원하지 않습니다', async () => {
  const f = fixture()
  let resolve!: (value: PortfolioServerPreview) => void
  let rejectOptions!: (error: Error) => void
  f.preview.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  f.evaluationOptions.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectOptions = reject
      }),
  )
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" />)
  await screen.findByTestId('portfolio-fingerprint')
  const reload = screen.getByRole('button', { name: '고정 평가 다시 조회 · 후보 1' })
  await waitFor(() => expect(reload).toBeEnabled())
  fireEvent.click(reload)
  await waitFor(() => expect(f.evaluationOptions).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 미리보기' }))
  await waitFor(() => expect(f.preview).toHaveBeenCalledOnce())
  const signal = f.preview.mock.calls[0]![3]!
  await act(async () => rejectOptions(new TypeError('조회 응답 유실')))
  expect(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' })).toHaveValue('')
  await act(async () => resolve(f.document))
  expect(signal.aborted).toBe(false)
  expect(screen.queryByRole('table', { name: '조합 미리보기 비용' })).toBeNull()
  expect(screen.queryByRole('dialog', { name: '조합 고정 저장 확인' })).toBeNull()
  expect(screen.getByRole('button', { name: '서버 조합 고정 저장' })).toBeDisabled()
  expect(screen.getByRole('heading', { name: '이전 저장 평가' })).toBeVisible()
})
it('조회 세대가 바뀐 뒤 늦은 고정 응답은 이전 조회 평가와 저장 참조를 바꾸지 않습니다', async () => {
  const f = fixture()
  let resolve!: (value: PortfolioServerEvaluation) => void
  f.freeze.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  const screenView = render(
    <ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" sessionKey="before" />,
  )
  await screen.findByTestId('portfolio-fingerprint')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '서버 조합 미리보기' })).toBeEnabled(),
  )
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 미리보기' }))
  await screen.findByRole('table', { name: '조합 미리보기 비용' })
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 고정 저장' }))
  fireEvent.click(screen.getByRole('button', { name: '조합 고정 저장 확인' }))
  await waitFor(() => expect(f.freeze).toHaveBeenCalledOnce())
  const signal = f.freeze.mock.calls[0]![4]!
  screenView.rerender(
    <ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" sessionKey="after" />,
  )
  await screen.findByTestId('portfolio-fingerprint')
  await act(async () => resolve({ ...f.frozen, id: uid(799) }))
  expect(signal.aborted).toBe(true)
  expect(screen.getByTestId('portfolio-fingerprint')).toHaveTextContent(f.frozen.id)
  expect(screen.getByTestId('portfolio-fingerprint')).not.toHaveTextContent(uid(799))
  expect(sessionStorage.getItem('enterprise-server-ref:portfolioRun')).toBe(f.frozen.id)
})
it('다른 고정 대안으로 교체한 뒤 이전 자원 연결을 확인하지 않으면 저장을 막고 명시 해제 후에만 복구합니다', async () => {
  const f = fixture(true)
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="portfolio" />)
  await screen.findByTestId('investment-revision')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '서버 조합 개정 저장' })).toBeEnabled(),
  )
  await selectOtherCandidate(f)
  expect(screen.getByRole('combobox', { name: '고정 평가 선택 · 후보 1' })).toHaveValue(
    f.other.evaluationRunId,
  )
  expect(screen.getByRole('combobox', { name: '대안 선택 · 후보 1' })).toHaveValue(
    f.other.alternativeRevisionId,
  )
  expect(
    screen.getByText(
      '이전 대안에 연결한 자원 참조를 확인하지 못했습니다. 자원 참조를 해제한 뒤 다시 연결하세요.',
    ),
  ).toBeVisible()
  expect(screen.getByRole('button', { name: '서버 조합 개정 저장' })).toBeDisabled()
  expect(f.create).not.toHaveBeenCalled()
  expect(f.revise).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '이전 자원 참조 해제 · 후보 1' }))
  expect(screen.getByRole('button', { name: '서버 조합 개정 저장' })).toBeEnabled()
})
