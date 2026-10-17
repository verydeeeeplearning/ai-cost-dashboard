import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { ServerInvestmentPanel } from '@/app/enterprise/server/server-investment-panel'
import {
  EnterpriseInvestmentApiClient,
  type InvestmentServerView,
  investmentServerDraft,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import { decisionScope, metadata, uid } from '../../domain/enterprise/decision-fixtures'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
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
it.each([
  ['연결 실패', new TypeError('comparison response lost')],
  ['서버 오류', new PlatformApiError(503, { code: 'INTERNAL_ERROR' })],
])('409 비교 조회의 %s 뒤에도 초안과 비교 재시도를 유지합니다', async (_name, failure) => {
  const f = fixture()
  sessionStorage.setItem('enterprise-server-ref:resource', f.view.identity.id)
  const latest: InvestmentServerView = {
    ...f.view,
    identity: { ...f.view.identity, generation: 2, currentRevisionId: uid(502) },
    revision: { ...f.view.revision, id: uid(502), revisionNo: 2, name: '비교할 최신 이름' },
  }
  vi.mocked(f.api.read)
    .mockResolvedValueOnce(f.view)
    .mockRejectedValueOnce(failure)
    .mockResolvedValue(latest)
  const revise = vi
    .spyOn(f.api, 'revise')
    .mockRejectedValueOnce(new PlatformApiError(409, { code: 'STALE_REVISION' }))
    .mockResolvedValue(latest)
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="resource" />)
  await screen.findByTestId('investment-revision')
  fireEvent.change(screen.getByLabelText('자원 이름'), { target: { value: '보존할 내 초안' } })
  fireEvent.click(screen.getByRole('button', { name: '서버 자원 개정 저장' }))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: '최신 개정과 비교' }))
  await waitFor(() => expect(f.api.read).toHaveBeenCalledTimes(2))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '최신 개정과 비교' })).toBeEnabled(),
  )
  expect(screen.getByLabelText('자원 이름')).toHaveValue('보존할 내 초안')
  expect(screen.getByRole('button', { name: '현재 권한으로 자원 다시 조회' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '최신 개정과 비교' }))
  await screen.findByText(/^최신 개정: 비교할 최신 이름/)
  fireEvent.click(screen.getByRole('button', { name: '최신 개정 기준으로 계속 편집' }))
  fireEvent.click(screen.getByRole('button', { name: '서버 자원 개정 저장' }))
  await waitFor(() => expect(revise).toHaveBeenCalledTimes(2))
  expect(revise.mock.calls[1]![3]).toMatchObject({ name: '보존할 내 초안' })
  expect(revise.mock.calls[1]![4]).toBe(latest.revision.id)
})
it.each([
  ['create', 422],
  ['create', 503],
  ['revise', 422],
  ['revise', 503],
] as const)(
  '조합 %s POST 성공 뒤 GET %i는 쓰기 재전송 없이 알려진 대상·개정의 조회만 재시도합니다',
  async (operation, status) => {
    const dto = decisionPortfolioUiFixture()
    const original: InvestmentServerView = {
      ...dto.portfolio,
      revision: { ...dto.portfolio.revision, choices: [], selectedChoiceIds: [], constraints: [] },
      choiceDisplays: [],
    }
    const known: InvestmentServerView = {
      ...original,
      identity: { ...original.identity, generation: 2, currentRevisionId: uid(502) },
      revision: { ...original.revision, id: uid(502), revisionNo: 2, name: '첫 저장 이름' },
    }
    const bootstrap = {
      scenario: { tca: { organizationId: dto.organizationId, dataMode: dto.dataMode } },
      scenarioRevisionId: uid(900),
      portfolioFields: investmentServerDraft(original),
    } as unknown as ServerWorkspaceBootstrap
    const api = EnterpriseInvestmentApiClient.prototype
    const read = vi.spyOn(api, 'read')
    if (operation === 'revise') {
      sessionStorage.setItem('enterprise-server-ref:portfolio', original.identity.id)
      read.mockResolvedValueOnce(original)
    }
    read
      .mockRejectedValueOnce(
        new PlatformApiError(status, {
          code: status === 422 ? 'UNSUPPORTED_EVALUATION_FORMAT' : 'INTERNAL_ERROR',
        }),
      )
      .mockResolvedValue(known)
    const create = vi.spyOn(api, 'create').mockResolvedValue(known)
    const revise = vi.spyOn(api, 'revise').mockResolvedValue(known)
    render(<ServerInvestmentPanel bootstrap={bootstrap} kind="portfolio" />)
    if (operation === 'revise') await screen.findByTestId('investment-revision')
    const save = screen.getByRole('button', { name: '서버 조합 개정 저장' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.change(screen.getByLabelText('조합 이름'), { target: { value: '첫 저장 이름' } })
    fireEvent.click(save)
    const retry = await screen.findByRole('button', { name: '저장된 개정 자료 다시 조회' })
    expect(screen.getByLabelText('조합 이름')).toHaveValue('첫 저장 이름')
    expect(screen.getByLabelText('조합 이름')).toBeDisabled()
    expect(screen.getByRole('button', { name: '서버 조합 개정 저장' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '같은 요청으로 결과 다시 확인' })).toBeNull()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByLabelText('조합 이름')).toBeEnabled())
    expect(read).toHaveBeenLastCalledWith(
      expect.anything(),
      'portfolio',
      known.identity.id,
      known.revision.id,
      expect.any(AbortSignal),
    )
    expect(create).toHaveBeenCalledTimes(operation === 'create' ? 1 : 0)
    expect(revise).toHaveBeenCalledTimes(operation === 'revise' ? 1 : 0)
    fireEvent.change(screen.getByLabelText('조합 이름'), {
      target: { value: '알려진 개정을 이어 고친 이름' },
    })
    fireEvent.click(screen.getByRole('button', { name: '서버 조합 개정 저장' }))
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(operation === 'revise' ? 2 : 1))
    expect(revise.mock.calls.at(-1)![2]).toBe(known.identity.id)
    expect(revise.mock.calls.at(-1)![4]).toBe(known.revision.id)
    expect(revise.mock.calls.at(-1)![5]).toBe(known.identity.generation)
    expect(create).toHaveBeenCalledTimes(operation === 'create' ? 1 : 0)
  },
)
it('조합 고정 응답이 유실되면 원래 개정·미리보기 지문·요청 키로 다시 확인합니다', async () => {
  const dto = decisionPortfolioUiFixture()
  const document = dto.evaluation!.document
  if (document.version !== 2) throw new Error('이 시험은 v2 고정 평가입니다.')
  const view: InvestmentServerView = {
    ...dto.portfolio,
    choiceDisplays: dto.evaluation!.choices.map((row) => ({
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
    portfolioFields: dto.portfolio.revision,
  } as unknown as ServerWorkspaceBootstrap
  sessionStorage.setItem('enterprise-server-ref:portfolio', view.identity.id)
  const api = EnterpriseInvestmentApiClient.prototype
  vi.spyOn(api, 'read').mockResolvedValue(view)
  vi.spyOn(api, 'preview').mockResolvedValue(document)
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'list').mockResolvedValue({
    items: [],
    nextCursor: null,
  })
  const frozen = {
    organizationId: dto.organizationId,
    dataMode: dto.dataMode,
    id: uid(700),
    portfolioRevisionId: view.revision.id,
    createdAt: '2026-10-14T00:00:00Z',
    createdBy: uid(1),
    document,
  }
  const freeze = vi
    .spyOn(api, 'freeze')
    .mockRejectedValueOnce(new TypeError('response lost'))
    .mockResolvedValue(frozen)
  render(<ServerInvestmentPanel bootstrap={bootstrap} kind="portfolio" />)
  await screen.findByTestId('investment-revision')
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 미리보기' }))
  await screen.findByRole('table', { name: '조합 미리보기 비용' })
  fireEvent.click(screen.getByRole('button', { name: '서버 조합 고정 저장' }))
  fireEvent.click(screen.getByRole('button', { name: '조합 고정 저장 확인' }))
  const retry = await screen.findByRole('button', { name: '같은 요청으로 결과 다시 확인' })
  fireEvent.click(retry)
  await screen.findByTestId('portfolio-fingerprint')
  expect(freeze).toHaveBeenCalledTimes(2)
  expect(freeze.mock.calls[1]![2]).toEqual(freeze.mock.calls[0]![2])
  expect(freeze.mock.calls[1]![3]).toBe(freeze.mock.calls[0]![3])
  expect(freeze.mock.calls[1]![2]).toMatchObject({
    revisionId: view.revision.id,
    expectedGeneration: view.identity.generation,
    previewFingerprint: document.fingerprint,
  })
})
function fixture() {
  const fields: ServerWorkspaceBootstrap['resourceFields'] = {
    name: '기존 합성 자원',
    lifecycle: 'planned',
    kind: 'gpu',
    period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    unit: 'gpu_hour',
    populationId: 'synthetic-population',
    capacity: null,
    currency: 'KRW',
    costLines: [],
  }
  const revision = { ...metadata(501, 500), ...decisionScope, ...fields }
  const view: InvestmentServerView = {
    revision,
    identity: {
      ...decisionScope,
      id: revision.entityId,
      currentRevisionId: revision.id,
      generation: 1,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: revision.createdBy,
      archivedAt: null,
    },
  }
  const bootstrap = {
    scenario: { tca: decisionScope },
    scenarioRevisionId: uid(900),
    resourceFields: fields,
  } as unknown as ServerWorkspaceBootstrap
  const api = EnterpriseInvestmentApiClient.prototype
  vi.spyOn(api, 'read').mockResolvedValue(view)
  return { view, bootstrap, api }
}
it('생성 응답이 유실되면 입력을 잠그고 같은 본문·키로 결과를 다시 확인합니다', async () => {
  const f = fixture()
  const create = vi
    .spyOn(f.api, 'create')
    .mockRejectedValueOnce(new TypeError('response lost'))
    .mockResolvedValue(f.view)
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="resource" />)
  const save = screen.getByRole('button', { name: '서버 자원 개정 저장' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  await waitFor(() => expect(create).toHaveBeenCalledOnce())
  const retry = await screen.findByRole('button', { name: '같은 요청으로 결과 다시 확인' })
  expect(screen.getByLabelText('자원 이름')).toHaveValue('기존 합성 자원')
  expect(screen.getByLabelText('자원 이름')).toBeDisabled()
  fireEvent.click(retry)
  await screen.findByTestId('investment-revision')
  expect(create).toHaveBeenCalledTimes(2)
  expect(create.mock.calls[1]![2]).toEqual(create.mock.calls[0]![2])
  expect(create.mock.calls[1]![3]).toBe(create.mock.calls[0]![3])
})
it('422 뒤 수정한 입력은 원래 대상·CAS를 유지하여 새 키로 개정 저장합니다', async () => {
  const f = fixture()
  sessionStorage.setItem('enterprise-server-ref:resource', f.view.identity.id)
  const revise = vi
    .spyOn(f.api, 'revise')
    .mockRejectedValueOnce(new PlatformApiError(422, { code: 'INVALID_INPUT' }))
    .mockResolvedValue(f.view)
  const create = vi.spyOn(f.api, 'create')
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="resource" />)
  await screen.findByTestId('investment-revision')
  fireEvent.change(screen.getByLabelText('자원 이름'), { target: { value: '첫 수정 이름' } })
  fireEvent.click(screen.getByRole('button', { name: '서버 자원 개정 저장' }))
  await screen.findByRole('alert')
  fireEvent.change(screen.getByLabelText('자원 이름'), {
    target: { value: '검증 오류를 고친 이름' },
  })
  const save = screen.getByRole('button', { name: '서버 자원 개정 저장' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  await waitFor(() => expect(revise).toHaveBeenCalledTimes(2))
  expect(create).not.toHaveBeenCalled()
  expect(revise.mock.calls[1]![2]).toBe(f.view.identity.id)
  expect(revise.mock.calls[1]![3]).toMatchObject({ name: '검증 오류를 고친 이름' })
  expect(revise.mock.calls[1]![4]).toBe(f.view.revision.id)
  expect(revise.mock.calls[1]![6]).not.toBe(revise.mock.calls[0]![6])
})
it('409 뒤 최신 개정을 조회해 비교하더라도 초안을 덮지 않고 명시적 기준 적용 뒤 저장합니다', async () => {
  const f = fixture()
  sessionStorage.setItem('enterprise-server-ref:resource', f.view.identity.id)
  const latest: InvestmentServerView = {
    ...f.view,
    identity: { ...f.view.identity, generation: 2, currentRevisionId: uid(502) },
    revision: { ...f.view.revision, id: uid(502), revisionNo: 2, name: '다른 사용자의 최신 이름' },
  }
  vi.mocked(f.api.read).mockResolvedValueOnce(f.view).mockResolvedValue(latest)
  const revise = vi
    .spyOn(f.api, 'revise')
    .mockRejectedValueOnce(new PlatformApiError(409, { code: 'STALE_REVISION' }))
    .mockResolvedValue(latest)
  render(<ServerInvestmentPanel bootstrap={f.bootstrap} kind="resource" />)
  await screen.findByTestId('investment-revision')
  fireEvent.change(screen.getByLabelText('자원 이름'), { target: { value: '내 편집 초안' } })
  fireEvent.click(screen.getByRole('button', { name: '서버 자원 개정 저장' }))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: '최신 개정과 비교' }))
  await screen.findByText(/^최신 개정: 다른 사용자의 최신 이름/)
  expect(screen.getByLabelText('자원 이름')).toHaveValue('내 편집 초안')
  fireEvent.click(screen.getByRole('button', { name: '최신 개정 기준으로 계속 편집' }))
  fireEvent.click(screen.getByRole('button', { name: '서버 자원 개정 저장' }))
  await waitFor(() => expect(revise).toHaveBeenCalledTimes(2))
  expect(revise.mock.calls[1]![2]).toBe(f.view.identity.id)
  expect(revise.mock.calls[1]![3]).toMatchObject({ name: '내 편집 초안' })
  expect(revise.mock.calls[1]![4]).toBe(latest.revision.id)
  expect(revise.mock.calls[1]![5]).toBe(2)
})
