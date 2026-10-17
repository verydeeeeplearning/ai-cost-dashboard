import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createHash } from 'node:crypto'
import { ServerDecisionPanel } from '@/app/enterprise/server/server-decision-panel'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import {
  caseRevision,
  decisionScope,
  makeAlternative,
  uid,
} from '../../../unit/domain/enterprise/decision-fixtures'

const calls = vi.hoisted(() => ({
  read: vi.fn(),
  preview: vi.fn(),
  freeze: vi.fn(),
  readEvaluation: vi.fn(),
  record: vi.fn(),
}))
vi.mock('@/infrastructure/api-client/enterprise-decision-api-client', () => ({
  EnterpriseDecisionApiClient: class {
    read = calls.read
    preview = calls.preview
    freeze = calls.freeze
    readEvaluation = calls.readEvaluation
    record = calls.record
  },
}))
vi.mock('@/app/enterprise/server/server-workspace-shell-context', () => ({
  useWorkspaceShellContext: () => {},
}))
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))

async function fixture() {
  const revision = {
    ...caseRevision,
    constraints: [
      {
        id: uid(77),
        kind: 'quality' as const,
        threshold: '0.98',
        operator: 'gte' as const,
        required: true,
      },
    ],
  }
  const alternatives = [makeAlternative(6, '10000000'), makeAlternative(8, '20000000')]
  const document = await evaluateDecision(
    { caseRevision: revision, alternatives },
    { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
  )
  const view: DecisionCaseViewDto = {
    decisionCase: {
      ...decisionScope,
      id: revision.entityId,
      currentRevisionId: revision.id,
      generation: 1,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: revision.createdBy,
      archivedAt: null,
    },
    revision,
    alternatives: alternatives.map(alternativeToDto),
    currentDecisionRecordId: null,
  }
  const preview = {
    caseRevisionId: revision.id,
    previewFingerprint: document.fingerprint,
    document,
  }
  const evaluation = {
    ...decisionScope,
    id: uid(90),
    caseRevisionId: revision.id,
    createdAt: revision.createdAt,
    createdBy: revision.createdBy,
    document,
  }
  calls.read.mockResolvedValue(view)
  calls.preview.mockResolvedValue(preview)
  calls.freeze.mockResolvedValue(evaluation)
  calls.readEvaluation.mockResolvedValue(evaluation)
  const bootstrap = {
    scenario: { tca: decisionScope },
    decision: view,
  } as unknown as ServerWorkspaceBootstrap
  return { view, preview, evaluation, bootstrap }
}
async function preview() {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '서버 대안 평가 미리보기' })).not.toBeDisabled(),
  )
  fireEvent.click(screen.getByRole('button', { name: '서버 대안 평가 미리보기' }))
  await waitFor(() => expect(calls.preview).toHaveBeenCalledOnce())
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '서버 대안 평가 고정 저장' })).not.toBeDisabled(),
  )
}
function freeze() {
  fireEvent.click(screen.getByRole('button', { name: '서버 대안 평가 고정 저장' }))
  fireEvent.click(screen.getByRole('button', { name: '대안 평가 고정 저장 확인' }))
}
beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
})
describe('DWI-27 사용자가 본 미리보기의 고정 검토', () => {
  it('응답 통계·ms와 범위 미확인을 후보의 고정 값으로 표시합니다', async () => {
    const f = await fixture()
    const view = {
      ...f.view,
      alternatives: f.view.alternatives.map((a, index) => ({
        ...a,
        ...(index === 0
          ? {
              responseTime: {
                valueMs: '4000',
                statistic: 'p95' as const,
                coverage: 'complete_lifecycle' as const,
              },
            }
          : {}),
      })),
    }
    calls.read.mockResolvedValue(view)
    render(<ServerDecisionPanel bootstrap={{ ...f.bootstrap, decision: view }} review />)
    const table = await screen.findByRole('table', { name: '고정 서버 후보' })
    expect(within(table).getByRole('columnheader', { name: '응답시간' })).toBeInTheDocument()
    expect(within(table).getByText('p95 · 4000ms')).toBeInTheDocument()
    expect(within(table).getByText('미확인')).toBeInTheDocument()
  })
  it('실제 평가 금액과 제약을 표시하고 고정 후 같은 결과를 현재 권한으로 재조회합니다', async () => {
    const f = await fixture()
    render(<ServerDecisionPanel bootstrap={f.bootstrap} review />)
    await preview()
    const table = screen.getByRole('table', { name: '미리보기 평가 금액과 제약' })
    expect(within(table).getByTitle('₩10,000,000')).toBeInTheDocument()
    expect(within(table).getByTitle('₩20,000,000')).toBeInTheDocument()
    expect(within(table).getAllByText(/품질.*충족/)).toHaveLength(2)
    freeze()
    await waitFor(() => expect(calls.readEvaluation).toHaveBeenCalled())
    expect(
      await screen.findByText('화면의 미리보기와 같은 평가를 고정했습니다.'),
    ).toBeInTheDocument()
    expect(calls.freeze.mock.calls[0]![2]).toEqual({
      expectedCaseRevisionId: f.preview.caseRevisionId,
      previewFingerprint: f.preview.previewFingerprint,
    })
  })
  it('stale 충돌에서도 이전 미리보기와 검토 이유를 보존하고 명시적 재미리보기 전 고정을 막습니다', async () => {
    const f = await fixture()
    calls.freeze.mockRejectedValueOnce(
      new PlatformApiError(409, { code: 'STALE_REVISION', message: '안건 변경' }),
    )
    render(<ServerDecisionPanel bootstrap={f.bootstrap} review />)
    await preview()
    fireEvent.change(screen.getByRole('textbox', { name: '검토 기록 사유' }), {
      target: { value: '품질 근거를 추가 검토합니다.' },
    })
    freeze()
    expect(
      await screen.findByText(
        '이전 미리보기와 검토 이유를 보존했습니다. 현재 안건으로 새 미리보기를 확인한 뒤 다시 고정하세요.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '미리보기 평가 금액과 제약' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '검토 기록 사유' })).toHaveValue(
      '품질 근거를 추가 검토합니다.',
    )
    expect(screen.getByRole('button', { name: '서버 대안 평가 고정 저장' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '서버 대안 평가 미리보기' }))
    await waitFor(() => expect(calls.preview).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '서버 대안 평가 고정 저장' })).not.toBeDisabled(),
    )
    expect(calls.freeze).toHaveBeenCalledOnce()
  })
  it('미리보기와 다른 지문의 저장 응답은 일치 완료나 검토 기록으로 표시하지 않습니다', async () => {
    const f = await fixture()
    calls.freeze.mockResolvedValueOnce({
      ...f.evaluation,
      document: { ...f.evaluation.document, fingerprint: 'f'.repeat(64) },
    })
    render(<ServerDecisionPanel bootstrap={f.bootstrap} review />)
    await preview()
    freeze()
    expect(
      await screen.findByText(
        '저장 결과가 화면의 미리보기와 일치하지 않습니다. 새 미리보기를 확인해야 합니다.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('화면의 미리보기와 같은 평가를 고정했습니다.'),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '고정 평가에 보류 기록 저장' })).toBeDisabled()
  })
  it('500 응답 뒤에는 본 미리보기와 같은 명령 키·본문으로만 재시도합니다', async () => {
    const f = await fixture()
    calls.freeze.mockRejectedValueOnce(
      new PlatformApiError(500, {
        code: 'INTERNAL_ERROR',
        message: '응답 미확정',
        retryable: true,
      }),
    )
    render(<ServerDecisionPanel bootstrap={f.bootstrap} review />)
    await preview()
    freeze()
    const retry = await screen.findByRole('button', { name: '같은 요청 재시도 · 같은 입력' })
    expect(screen.getByRole('table', { name: '미리보기 평가 금액과 제약' })).toBeInTheDocument()
    fireEvent.click(retry)
    expect(
      await screen.findByText('화면의 미리보기와 같은 평가를 고정했습니다.'),
    ).toBeInTheDocument()
    expect(calls.freeze.mock.calls[1]![2]).toEqual(calls.freeze.mock.calls[0]![2])
    expect(calls.freeze.mock.calls[1]![3]).toBe(calls.freeze.mock.calls[0]![3])
  })
  it('저장 뒤 현재 조회 권한이 거부되면 미리보기 금액과 고정 완료 표시를 제거합니다', async () => {
    const f = await fixture()
    calls.readEvaluation.mockRejectedValueOnce(
      new PlatformApiError(403, { code: 'FORBIDDEN', message: '조회 권한 없음' }),
    )
    render(<ServerDecisionPanel bootstrap={f.bootstrap} review />)
    await preview()
    freeze()
    await waitFor(() => expect(calls.readEvaluation).toHaveBeenCalledOnce())
    await waitFor(() =>
      expect(
        screen.queryByRole('table', { name: '미리보기 평가 금액과 제약' }),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByText('화면의 미리보기와 같은 평가를 고정했습니다.'),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '고정 평가에 보류 기록 저장' })).toBeDisabled()
  })
})
