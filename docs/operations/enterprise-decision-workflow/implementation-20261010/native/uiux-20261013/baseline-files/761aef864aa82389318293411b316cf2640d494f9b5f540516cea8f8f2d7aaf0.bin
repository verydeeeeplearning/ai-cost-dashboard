import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DecisionWorkspaceReviewRequests } from '@/app/enterprise/decision-workspace-review-requests'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const requestId = '00000000-0000-4000-8000-000000099001'

async function setup(
  writeStatus = 201,
  wrongEvaluation = false,
  replacementState?: 'draft' | 'submitted',
) {
  const view = await decisionWorkspaceScreenFixture()
  const writes: { body: unknown; key: string | null }[] = []
  let readDenied = false
  let saved: unknown = null
  const item = {
    ...view.context,
    requestId,
    revisionId: requestId,
    generation: 1,
    evaluationFingerprint: view.basis.fingerprint,
    state: replacementState ?? 'draft',
    ownerRole: 'editor',
    assigneeUserId: null,
    reason: '검토 사유',
    supersedesRequestId: null,
    workItemId: null,
    syntheticDependency: true,
    reviewedMeans: 'review_only',
    availableTransitions:
      replacementState === 'submitted' ? ['withdrawn', 'reviewed'] : ['submitted'],
    canAssign: true,
    nextActionOwner: { kind: 'author', userId: null, role: 'editor' },
    supersededRequestExpectedHead: replacementState
      ? { revisionId: requestId, generation: 2 }
      : null,
  }
  const list = {
    ...view.context,
    evaluationFingerprint: view.basis.fingerprint,
    canCreate: true,
    items: [],
    reviewerOptions: {
      roles: ['editor', 'admin'],
      users: [{ userId: requestId, displayName: '합성 검토자', roles: ['editor'] }],
    },
    reviewedMeans: 'review_only',
  }
  if (replacementState) saved = item
  const fetcher = vi.fn(async (url, init) => {
    if (init?.method === 'POST') {
      writes.push({
        body: JSON.parse(String(init.body)),
        key: new Headers(init.headers).get('Idempotency-Key'),
      })
      if (writes.length === 1 && writeStatus !== 201)
        return json({ code: writeStatus === 409 ? 'CONFLICT' : 'INTERNAL_ERROR' }, writeStatus)
      saved = item
      return json(
        {
          item: wrongEvaluation
            ? { ...item, evaluationRunId: requestId, evaluationFingerprint: 'f'.repeat(64) }
            : item,
          assigneeOptions: list.reviewerOptions,
        },
        201,
      )
    }
    if (readDenied) return json({ code: 'FORBIDDEN' }, 403)
    if (String(url).includes(`/${requestId}?`))
      return json({ item, assigneeOptions: list.reviewerOptions })
    return json({ ...list, items: saved ? [item] : [] })
  })
  const api = new PlatformApiClient({ getToken: async () => 'synthetic', fetcher })
  const denied = vi.fn()
  render(
    <StrictMode>
      <DecisionWorkspaceReviewRequests
        api={api}
        view={view}
        identityKey="session"
        onDenied={denied}
      />
    </StrictMode>,
  )
  await screen.findByText(replacementState ? '저장된 검토 요청' : '아직 검토 요청이 없습니다.')
  return {
    view,
    writes,
    denied,
    deny: () => {
      readDenied = true
    },
  }
}
describe('고정 평가 검토 요청', () => {
  it('저장 뒤에는 기존 요청의 행동만 표시하고 새 작성 전환 때 입력을 초기화합니다', async () => {
    await setup()
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.change(screen.getByLabelText('검토 담당자'), { target: { value: requestId } })
    fireEvent.click(screen.getByRole('button', { name: '검토 초안 저장' }))
    await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
    expect(screen.queryByRole('button', { name: '검토 초안 저장' })).toBeNull()
    expect(screen.queryByRole('button', { name: '검토 요청 제출' })).toBeNull()
    expect(screen.queryByLabelText('대체할 이전 검토 요청')).toBeNull()
    expect(screen.getByRole('button', { name: '이 요청 제출' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('처리 사유'), {
      target: { value: '기존 요청 처리 사유' },
    })
    fireEvent.change(screen.getByLabelText('담당 역할'), { target: { value: 'admin' } })
    fireEvent.click(screen.getByRole('button', { name: '새 검토 요청 작성' }))
    expect((screen.getByLabelText('처리 사유') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByLabelText('담당 역할') as HTMLSelectElement).value).toBe('editor')
    expect((screen.getByLabelText('검토 담당자') as HTMLSelectElement).value).toBe('')
    expect((screen.getByLabelText('대체할 이전 검토 요청') as HTMLSelectElement).value).toBe('')
    expect(screen.queryByRole('button', { name: '이 요청 제출' })).toBeNull()
    expect(screen.getByRole('button', { name: '검토 초안 저장' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: '검토 요청 상세' })).toBeNull()
  })
  it('StrictMode의 초기 cleanup 뒤에도 조회를 다시 시작하고 입력을 엽니다', async () => {
    await setup()
    expect(screen.getByLabelText('처리 사유').closest('fieldset')?.disabled).toBe(false)
    expect(
      (screen.getByRole('button', { name: '검토 요청 다시 조회' }) as HTMLButtonElement).disabled,
    ).toBe(false)
  })
  it.each([
    ['withdrawn', '철회'],
    ['reviewed', '검토 완료'],
  ])('대체 요청의 %s에는 이전 요청 head를 보내지 않습니다', async (state, label) => {
    const { writes } = await setup(201, false, 'submitted')
    fireEvent.click(screen.getByRole('button', { name: '검토 제출 · 현재 고정 평가' }))
    await screen.findByText('상태: 검토 제출')
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.click(screen.getByRole('button', { name: `${label} 기록` }))
    await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
    expect(writes[0]?.body).toMatchObject({ state, supersededRequestExpectedHead: null })
  })
  it('대체 초안을 제출할 때는 이전 요청의 기대 head를 보냅니다', async () => {
    const { writes } = await setup(201, false, 'draft')
    fireEvent.click(screen.getByRole('button', { name: '초안 · 현재 고정 평가' }))
    await screen.findByText('상태: 초안')
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.click(screen.getByRole('button', { name: '이 요청 제출' }))
    await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
    expect(writes[0]?.body).toMatchObject({
      state: 'submitted',
      supersededRequestExpectedHead: { revisionId: requestId, generation: 2 },
    })
  })
  it('다른 평가의 저장 응답에서는 내용과 초안을 지우고 재전송하지 않습니다', async () => {
    const { denied } = await setup(201, true)
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.click(screen.getByRole('button', { name: '검토 요청 제출' }))
    await waitFor(() => expect(denied).toHaveBeenCalled())
    expect(screen.queryByLabelText('처리 사유')).toBeNull()
    expect(screen.queryByRole('button', { name: '같은 요청 다시 보내기' })).toBeNull()
  })
  it('고정 평가와 활성 담당자만 전송하고 최신 상세를 다시 엽니다', async () => {
    const { writes, view } = await setup()
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.change(screen.getByLabelText('검토 담당자'), { target: { value: requestId } })
    fireEvent.click(screen.getByRole('button', { name: '검토 초안 저장' }))
    await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
    expect(writes[0]?.body).toMatchObject({
      evaluationRunId: view.context.evaluationRunId,
      evaluationFingerprint: view.basis.fingerprint,
      assigneeUserId: requestId,
      reason: '검토 사유',
      initialState: 'draft',
    })
    expect(screen.getByText(/검토 완료는 투자 승인/)).toBeTruthy()
    expect(screen.getByText('다음 행동: 작성자')).toBeTruthy()
  })
  it('미확정 저장은 초안을 잠그고 같은 키와 본문으로 재전송합니다', async () => {
    const { writes } = await setup(500)
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '검토 사유' } })
    fireEvent.click(screen.getByRole('button', { name: '검토 요청 제출' }))
    await screen.findByRole('button', { name: '같은 요청 다시 보내기' })
    expect(screen.getByLabelText('처리 사유').closest('fieldset')?.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '같은 요청 다시 보내기' }))
    await screen.findByText('검토 요청을 저장하고 최신 상태를 조회했습니다.')
    expect(writes).toHaveLength(2)
    expect(writes[1]).toEqual(writes[0])
  })
  it('409에서는 사유를 보존하고 권한이 없어진 GET에서는 초안을 지웁니다', async () => {
    const { denied, deny } = await setup(409)
    fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: '보존 사유' } })
    fireEvent.click(screen.getByRole('button', { name: '검토 요청 제출' }))
    await screen.findByText(/검토 요청이 변경되었습니다/)
    expect((screen.getByLabelText('처리 사유') as HTMLTextAreaElement).value).toBe('보존 사유')
    deny()
    fireEvent.click(screen.getByRole('button', { name: '검토 요청 다시 조회' }))
    await waitFor(() => expect(denied).toHaveBeenCalled())
    expect(screen.queryByLabelText('처리 사유')).toBeNull()
  })
})
