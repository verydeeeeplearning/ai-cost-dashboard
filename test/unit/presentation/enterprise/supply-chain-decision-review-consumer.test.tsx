import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { DecisionWorkspaceReviewRequests } from '@/app/enterprise/decision-workspace-review-requests'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'
import { uid } from '../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
it('새 고정 원값과 전체 TCA·현금 미확인 사유를 기존 검토·예산 화면에 함께 표시한다', async () => {
  const f = await supplyChainReviewFixture(),
    old = await decisionReviewUiFixture()
  render(
    <DecisionReviewScreen
      view={{
        ...old,
        workspace: null,
        evaluation: f.stored,
        contractVersion: 'token-supply-chain/1',
        supplyChain: f.stored.document.result,
        g06: {
          ...old.g06,
          sourceLedgers: [],
          sourceLedgerReason: 'TCA_SOURCE_UNCONFIRMED',
          alternatives: [],
        },
      }}
      workspaceHref="/fixed"
    />,
  )
  expect(screen.getByRole('table', { name: '공급망 고정 대안과 원가 근거' })).toHaveTextContent(
    '전체 TCA 근거 미확인',
  )
  expect(screen.getByRole('heading', { name: '연결된 투자 선택·승인·예산' })).toBeInTheDocument()
  expect(
    screen.getByText(
      '고정된 공급망 현금 근거가 없습니다. 기간 원가를 현금 지급액으로 환산하지 않습니다.',
    ),
  ).toBeInTheDocument()
})
it('새 검토 제출은 명시 namespace·같은 pin을 보내고 같은 요청 재시도 key를 보존한다', async () => {
  const f = await supplyChainReviewFixture(),
    c = f.stored.document.result.context,
    id = uid(986)
  const list = {
    ...f.scope,
    caseId: c.caseId,
    caseRevisionId: f.stored.caseRevisionId,
    evaluationRunId: f.stored.id,
    evaluationFingerprint: f.stored.document.fingerprint,
    evaluationContractVersion: 'token-supply-chain/1',
    canCreate: true,
    items: [],
    reviewerOptions: { roles: ['editor', 'admin'], users: [] },
    reviewedMeans: 'review_only',
  }
  let saved = false
  const item = {
    ...list,
    requestId: id,
    revisionId: id,
    generation: 1,
    state: 'submitted',
    ownerRole: 'editor',
    assigneeUserId: null,
    reason: '조건을 확인할 검토 요청',
    supersedesRequestId: null,
    workItemId: null,
    syntheticDependency: true,
    availableTransitions: [],
    canAssign: false,
    nextActionOwner: { kind: 'reviewer', userId: null, role: 'editor' },
    supersededRequestExpectedHead: null,
  }
  const writes: { body: Record<string, unknown>; key: string | null }[] = []
  const fetcher = vi.fn(async (url, init) => {
    if (init?.method === 'POST') {
      writes.push({
        body: JSON.parse(String(init.body)),
        key: new Headers(init.headers).get('Idempotency-Key'),
      })
      if (writes.length === 1)
        return new Response(JSON.stringify({ code: 'INTERNAL_ERROR' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      saved = true
      return json({ item, assigneeOptions: list.reviewerOptions })
    }
    return String(url).includes(`/${id}?`)
      ? json({ item, assigneeOptions: list.reviewerOptions })
      : json({ ...list, items: saved ? [item] : [] })
  })
  const api = new PlatformApiClient({ getToken: async () => 'synthetic', fetcher })
  render(
    <DecisionWorkspaceReviewRequests
      api={api}
      view={f.stored}
      identityKey="session"
      onDenied={vi.fn()}
    />,
  )
  await screen.findByText('아직 검토 요청이 없습니다.')
  expect(String(fetcher.mock.calls[0]![0])).toContain('contractVersion=token-supply-chain%2F1')
  fireEvent.change(screen.getByLabelText('처리 사유'), {
    target: { value: '조건을 확인할 검토 요청' },
  })
  fireEvent.click(screen.getByRole('button', { name: '검토 요청 제출' }))
  await screen.findByRole('button', { name: '같은 요청 다시 보내기' })
  fireEvent.click(screen.getByRole('button', { name: '같은 요청 다시 보내기' }))
  await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
  expect(writes).toHaveLength(2)
  expect(writes[0]!.key).toBe(writes[1]!.key)
  expect(writes[0]!.body).toMatchObject({
    contractVersion: 'token-supply-chain/1',
    evaluationRunId: f.stored.id,
    evaluationFingerprint: f.stored.document.fingerprint,
    initialState: 'submitted',
  })
})
it('같은 새 평가 ID에 구형 namespace 요청이 섞인 응답을 숨기고 현재 권리 재조회를 요구한다', async () => {
  const f = await supplyChainReviewFixture(),
    c = f.stored.document.result.context
  const denied = vi.fn()
  const list = {
    ...f.scope,
    caseId: c.caseId,
    caseRevisionId: f.stored.caseRevisionId,
    evaluationRunId: f.stored.id,
    evaluationFingerprint: f.stored.document.fingerprint,
    evaluationContractVersion: 'token-supply-chain/1',
    canCreate: true,
    reviewerOptions: { roles: ['editor'], users: [] },
    reviewedMeans: 'review_only',
    items: [
      {
        ...f.scope,
        caseId: c.caseId,
        caseRevisionId: f.stored.caseRevisionId,
        evaluationRunId: f.stored.id,
        evaluationFingerprint: f.stored.document.fingerprint,
        requestId: uid(987),
        reviewedMeans: 'review_only',
        state: 'draft',
      },
    ],
  }
  const api = new PlatformApiClient({
    getToken: async () => 'synthetic',
    fetcher: async () => json(list),
  })
  render(
    <DecisionWorkspaceReviewRequests
      api={api}
      view={f.stored}
      identityKey="session"
      onDenied={denied}
    />,
  )
  await waitFor(() => expect(denied).toHaveBeenCalledOnce())
  expect(screen.queryByRole('button', { name: '검토 요청 제출' })).not.toBeInTheDocument()
})

it('새 검토 command의 namespace 거부는 브라우저 상세·초안·쓰기 버튼을 비우고 서버 고정을 유지한다', async () => {
  const f = await supplyChainReviewFixture(),
    c = f.stored.document.result.context,
    before = JSON.stringify(f.stored)
  const denied = vi.fn()
  const list = {
    ...f.scope,
    caseId: c.caseId,
    caseRevisionId: f.stored.caseRevisionId,
    evaluationRunId: f.stored.id,
    evaluationFingerprint: f.stored.document.fingerprint,
    evaluationContractVersion: 'token-supply-chain/1',
    canCreate: true,
    reviewerOptions: { roles: ['editor'], users: [] },
    reviewedMeans: 'review_only',
    items: [],
  }
  const fetcher = vi.fn(async (_url, init) =>
    init?.method === 'POST'
      ? new Response(JSON.stringify({ code: 'UNSUPPORTED_SCHEMA_VERSION' }), {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        })
      : json(list),
  )
  const api = new PlatformApiClient({ getToken: async () => 'synthetic', fetcher })
  render(
    <DecisionWorkspaceReviewRequests
      api={api}
      view={f.stored}
      identityKey="session"
      onDenied={denied}
    />,
  )
  await screen.findByText('아직 검토 요청이 없습니다.')
  fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '조건 보완 검토 요청' } })
  fireEvent.click(screen.getByRole('button', { name: '검토 요청 제출' }))
  await waitFor(() => expect(denied).toHaveBeenCalledOnce())
  expect(screen.queryByRole('button', { name: '검토 요청 제출' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('처리 사유')).not.toBeInTheDocument()
  expect(JSON.stringify(f.stored)).toBe(before)
})

it('D03 후보의 비용 범위·기준·필수 조건과 누락 근거를 한국어로 설명합니다', async () => {
  const f = await supplyChainReviewFixture(),
    old = await decisionReviewUiFixture()
  const comparison = {
    ...f.stored.document.result,
    rows: f.stored.document.result.rows.map((row) => ({
      ...row,
      costCoverage: 'direct_only' as const,
      eligibility: 'pending_validation' as const,
      checks: [
        {
          condition: 'quality' as const,
          state: 'unknown' as const,
          basis: 'unknown' as const,
          reason: '등록 조건 미확인',
        },
      ],
      requiredConstraints: [
        {
          constraintId: uid(991),
          kind: 'budget' as const,
          status: 'undetermined' as const,
          required: true,
        },
      ],
      missingEvidence: ['RESULT_BINDING_UNFIXED'],
    })),
  }
  render(
    <DecisionReviewScreen
      view={{
        ...old,
        workspace: null,
        evaluation: f.stored,
        supplyChain: comparison,
        contractVersion: 'token-supply-chain/1',
        g06: { ...old.g06, sourceLedgerReason: 'TCA_SOURCE_UNCONFIRMED' },
      }}
      workspaceHref="/fixed"
    />,
  )
  const table = screen.getByRole('table', { name: '공급망 고정 대안과 원가 근거' })
  const row = within(table).getAllByRole('row')[1]!
  expect(row).toHaveTextContent('직접비 범위 · 기간 원가')
  expect(row).toHaveTextContent('조건 확인 필요')
  expect(row).toHaveTextContent('품질: 미확인')
  expect(row).toHaveTextContent('예산: 미확인')
  expect(row).toHaveTextContent('등록 결과 근거가 아직 고정되지 않았습니다.')
  expect(row).not.toHaveTextContent('pending_validation')
  expect(row).not.toHaveTextContent('RESULT_BINDING_UNFIXED')
})
