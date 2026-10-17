import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DecisionWorkspaceRecord } from '@/app/enterprise/decision-workspace-record'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const recordId = '00000000-0000-4000-8000-000000099001'

describe('고정 평가의 검토 기록 화면', () => {
  it('새 고정 문서의 조건 미확인은 선택할 수 없고 명시 버전으로 보류를 저장합니다', async () => {
    const { stored } = await supplyChainFollowupFixture(),
      legacy = await decisionWorkspaceScreenFixture()
    let current: string | null = null,
      saved: unknown = null
    const writes: Record<string, unknown>[] = []
    const api = new PlatformApiClient({
      getToken: async () => 'fixture',
      fetcher: vi.fn(async (url, init) => {
        if (init?.method === 'POST') {
          const input = JSON.parse(String(init.body)) as Record<string, unknown>
          writes.push(input)
          saved = {
            ...input,
            organizationId: stored.organizationId,
            dataMode: stored.dataMode,
            id: recordId,
            caseRevisionId: stored.caseRevisionId,
            evaluationContractVersion: input.contractVersion,
            supersedesRecordId: current,
            recordedAt: stored.createdAt,
            recordedBy: stored.createdBy,
          }
          current = recordId
          return json(saved, 201)
        }
        return String(url).includes('/decisions/')
          ? json(saved)
          : json({ ...legacy.decisionCase, currentDecisionRecordId: current })
      }),
    })
    render(<DecisionWorkspaceRecord api={api} view={stored} canRecord onDenied={vi.fn()} />)
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    fireEvent.change(screen.getByLabelText('검토 결과'), { target: { value: 'select' } })
    expect(screen.getByRole('option', { name: '대안 6 · 조건 확인 필요' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('선택 대안'), {
      target: { value: stored.document.result.rows[0]!.alternativeRevisionId },
    })
    fireEvent.change(screen.getByLabelText('검토 이유'), {
      target: { value: '업무 QA 등록 후 다시 결정합니다.' },
    })
    expect(screen.getByRole('button', { name: '검토 기록 저장' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('검토 결과'), { target: { value: 'defer' } })
    fireEvent.click(screen.getByRole('button', { name: '검토 기록 저장' }))
    await screen.findByText('검토 기록을 저장하고 서버에서 다시 확인했습니다.')
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({
      contractVersion: 'token-supply-chain/1',
      evaluationRunId: stored.id,
      expectedCaseRevisionId: stored.caseRevisionId,
      selectionType: 'defer',
      selectedAlternativeRevisionId: null,
    })
  })
  it('선택을 고정 평가와 현재 기록에 저장하고 서버 기록을 다시 엽니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    let current: string | null = null
    let saved: unknown = null
    const writes: unknown[] = []
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (url, init) => {
        if (init?.method === 'POST') {
          const input = JSON.parse(String(init.body))
          writes.push(input)
          saved = {
            ...input,
            ...view.context,
            id: recordId,
            recordedAt: '2026-10-11T01:00:00Z',
            recordedBy: recordId,
            supersedesRecordId: current,
          }
          current = recordId
          return json(saved, 201)
        }
        if (String(url).includes('/decisions/')) return json(saved)
        return json({ ...view.decisionCase, currentDecisionRecordId: current })
      }),
    })
    render(<DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={vi.fn()} />)
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    fireEvent.change(screen.getByLabelText('검토 결과'), { target: { value: 'select' } })
    fireEvent.change(screen.getByLabelText('선택 대안'), {
      target: { value: view.table[1]!.alternativeRevisionId },
    })
    fireEvent.change(screen.getByLabelText('검토 이유'), {
      target: { value: '합성 비용의 범위를 확인했습니다.' },
    })
    fireEvent.click(screen.getByRole('button', { name: '검토 기록 저장' }))
    await screen.findByText('저장한 검토 기록')
    expect(writes).toEqual([
      {
        dataMode: view.context.dataMode,
        expectedCaseRevisionId: view.context.caseRevisionId,
        evaluationRunId: view.context.evaluationRunId,
        expectedCurrentDecisionRecordId: null,
        selectionType: 'select',
        selectedAlternativeRevisionId: view.table[1]!.alternativeRevisionId,
        reason: '합성 비용의 범위를 확인했습니다.',
        conditions: [],
      },
    ])
    fireEvent.click(screen.getByRole('button', { name: '저장 기록 다시 열기' }))
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: '저장한 검토 기록' })).getByText(
          '합성 비용의 범위를 확인했습니다.',
        ),
      ).toBeTruthy(),
    )
    expect(writes).toHaveLength(1)
    expect(screen.getByText(/승인·예산·계약·지급/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '이 선택의 실행·성과 확인' })).toHaveAttribute(
      'href',
      `/enterprise/${view.context.organizationId}/decision-cases/${view.context.caseId}/follow-up?dataMode=${view.context.dataMode}&decisionRecordId=${recordId}`,
    )
  })
  it('충돌한 초안을 보존하고 현재 기록을 다시 확인한 뒤에만 새 CAS로 저장합니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    let current: string | null = null
    let count = 0
    const inputs: Record<string, unknown>[] = []
    let record: unknown = null
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (url, init) => {
        if (init?.method === 'POST') {
          const input = JSON.parse(String(init.body))
          inputs.push(input)
          count++
          if (count === 1) {
            current = recordId
            record = {
              ...view.context,
              id: recordId,
              selectionType: 'defer',
              selectedAlternativeRevisionId: null,
              reason: '다른 검토자의 기록',
              conditions: [],
              supersedesRecordId: null,
            }
            return json({ code: 'STALE_REVISION' }, 409)
          }
          record = {
            ...input,
            ...view.context,
            id: '00000000-0000-4000-8000-000000099002',
            supersedesRecordId: current,
          }
          return json(record, 201)
        }
        return json(
          String(url).includes('/decisions/')
            ? record
            : { ...view.decisionCase, currentDecisionRecordId: current },
        )
      }),
    })
    render(<DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={vi.fn()} />)
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    fireEvent.change(screen.getByLabelText('검토 이유'), { target: { value: '보류 초안 유지' } })
    fireEvent.click(screen.getByRole('button', { name: '검토 기록 저장' }))
    await screen.findByText(/초안을 보존했습니다. 저장 기록/)
    expect((screen.getByLabelText('검토 이유') as HTMLTextAreaElement).value).toBe('보류 초안 유지')
    expect(
      (screen.getByRole('button', { name: '검토 기록 저장' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '저장 기록 다시 열기' }))
    await screen.findByText('다른 검토자의 기록')
    fireEvent.click(screen.getByRole('button', { name: '검토 기록 저장' }))
    await screen.findByText('검토 기록을 저장하고 서버에서 다시 확인했습니다.')
    expect(inputs.map((v) => v.expectedCurrentDecisionRecordId)).toEqual([null, recordId])
    expect(inputs[1]!.selectedAlternativeRevisionId).toBeNull()
  })
  it('미확정 저장은 같은 body와 키로만 재확인하고 중복 새 저장을 막습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const inputs: unknown[] = []
    const keys: (string | null)[] = []
    let saved: unknown = null
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (url, init) => {
        if (init?.method === 'POST') {
          const input = JSON.parse(String(init.body))
          inputs.push(input)
          keys.push(new Headers(init.headers).get('Idempotency-Key'))
          if (inputs.length === 1) return json({ code: 'INTERNAL_ERROR', retryable: true }, 500)
          saved = { ...input, ...view.context, id: recordId, supersedesRecordId: null }
          return json(saved, 201)
        }
        return json(
          String(url).includes('/decisions/')
            ? saved
            : { ...view.decisionCase, currentDecisionRecordId: null },
        )
      }),
    })
    render(<DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={vi.fn()} />)
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    fireEvent.change(screen.getByLabelText('검토 결과'), { target: { value: 'reject' } })
    fireEvent.change(screen.getByLabelText('검토 이유'), { target: { value: '제약 확인 전 기각' } })
    const button = screen.getByRole('button', { name: '검토 기록 저장' })
    fireEvent.click(button)
    fireEvent.click(button)
    await screen.findByText(/저장 결과를 확인하지 못했습니다/)
    expect(inputs).toHaveLength(1)
    expect((screen.getByLabelText('검토 이유') as HTMLTextAreaElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '같은 저장 요청 다시 확인' }))
    await screen.findByText('검토 기록을 저장하고 서버에서 다시 확인했습니다.')
    expect(inputs[0]).toEqual(inputs[1])
    expect(keys[0]).toBeTruthy()
    expect(keys[0]).toBe(keys[1])
    expect(
      (screen.getByRole('button', { name: '검토 기록 저장' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })
  it.each([403, 404])(
    '다른 평가의 현재 기록을 구분하고 조회 거부(%s) 시 기록과 초안을 지웁니다',
    async (status) => {
      const view = await decisionWorkspaceScreenFixture(),
        onDenied = vi.fn()
      let forbidden = false
      const record = {
        ...view.context,
        evaluationRunId: '00000000-0000-4000-8000-000000099009',
        id: recordId,
        selectionType: 'defer',
        selectedAlternativeRevisionId: null,
        reason: '권한으로 보호한 검토 내용',
        conditions: [],
      }
      const api = new PlatformApiClient({
        getToken: async () => 'synthetic',
        fetcher: vi.fn(async (url) =>
          forbidden
            ? json({ code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND' }, status)
            : json(
                String(url).includes('/decisions/')
                  ? record
                  : { ...view.decisionCase, currentDecisionRecordId: recordId },
              ),
        ),
      })
      render(<DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={onDenied} />)
      await screen.findByText('다른 고정 평가의 현재 기록')
      fireEvent.change(screen.getByLabelText('검토 이유'), {
        target: { value: '민감한 검토 초안' },
      })
      forbidden = true
      fireEvent.click(screen.getByRole('button', { name: '저장 기록 다시 열기' }))
      await screen.findByText(/검토 자료와 초안을 지웠습니다/)
      expect(screen.queryByText('권한으로 보호한 검토 내용')).toBeNull()
      expect(screen.queryByLabelText('검토 이유')).toBeNull()
      expect(onDenied).toHaveBeenCalledTimes(1)
    },
  )
  it('새 고정 평가로 전환하면 늦은 이전 응답을 표시하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    let resolve: (value: Response) => void = () => {}
    let calls = 0
    const late = new Promise<Response>((done) => {
      resolve = done
    })
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async () =>
        ++calls === 1 ? late : json({ ...view.decisionCase, currentDecisionRecordId: null }),
      ),
    })
    const rendered = render(
      <DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={vi.fn()} />,
    )
    await waitFor(() => expect(calls).toBe(1))
    const next = {
      ...view,
      context: { ...view.context, evaluationRunId: '00000000-0000-4000-8000-000000099008' },
    }
    rendered.rerender(
      <DecisionWorkspaceRecord api={api} view={next} canRecord onDenied={vi.fn()} />,
    )
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    resolve(json({ ...view.decisionCase, currentDecisionRecordId: recordId }))
    await waitFor(() => expect(calls).toBe(2))
    expect((screen.getByLabelText('검토 이유') as HTMLTextAreaElement).value).toBe('')
    expect(screen.queryByText('저장한 검토 기록')).toBeNull()
  })
  it('고정 개정과 현재 안건이 다르거나 별도 기록 권한이 없으면 저장하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const fetcher = vi.fn(async () =>
      json({
        ...view.decisionCase,
        revision: { ...view.decisionCase.revision, id: '00000000-0000-4000-8000-000000099009' },
        currentDecisionRecordId: null,
      }),
    )
    const api = new PlatformApiClient({ getToken: async () => 'synthetic', fetcher })
    render(<DecisionWorkspaceRecord api={api} view={view} canRecord={false} onDenied={vi.fn()} />)
    await screen.findByText(/현재 안건이 고정 평가와 다릅니다/)
    expect(
      (screen.getByRole('button', { name: '검토 기록 저장' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(screen.getByText(/검토 기록 저장 권한이 필요/)).toBeTruthy()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('저장 응답 뒤 근거 조회 권한이 회수되면 응답과 초안을 표시하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      onDenied = vi.fn()
    let writes = 0
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (url, init) => {
        if (init?.method === 'POST') {
          writes++
          return json(
            {
              ...JSON.parse(String(init.body)),
              ...view.context,
              id: recordId,
              supersedesRecordId: null,
            },
            201,
          )
        }
        return String(url).includes('/decisions/')
          ? json({ code: 'FORBIDDEN' }, 403)
          : json({ ...view.decisionCase, currentDecisionRecordId: null })
      }),
    })
    render(<DecisionWorkspaceRecord api={api} view={view} canRecord onDenied={onDenied} />)
    await screen.findByText('아직 저장한 검토 기록이 없습니다.')
    fireEvent.change(screen.getByLabelText('검토 이유'), {
      target: { value: '반환하면 안 되는 초안' },
    })
    fireEvent.click(screen.getByRole('button', { name: '검토 기록 저장' }))
    await screen.findByText(/검토 자료와 초안을 지웠습니다/)
    expect(screen.queryByText('저장한 검토 기록')).toBeNull()
    expect(screen.queryByLabelText('검토 이유')).toBeNull()
    expect(writes).toBe(1)
    expect(onDenied).toHaveBeenCalledTimes(1)
  })
})
