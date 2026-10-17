import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { usePortfolioChoiceOptions } from '@/app/enterprise/server/use-portfolio-choice-options'
import { caseRevision, uid } from '../../domain/enterprise/decision-fixtures'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
describe('투자 후보 조회 문맥', () => {
  it('목록을 읽은 뒤 평가 조회에서 조직 읽기 권리가 회수되면 이전 안건 이름과 cursor도 제거합니다', async () => {
    const client = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            decisionCase: { ...scope, id: uid(100) },
            revision: { ...caseRevision, ...scope, name: '회수된 조직 안건 이름' },
            alternatives: [],
            currentDecisionRecordId: null,
          },
        ],
        nextCursor: 'old-cursor',
      }),
      listEvaluationOptions: vi
        .fn()
        .mockRejectedValue(new PlatformApiError(403, { code: 'FORBIDDEN' })),
    }
    const { result } = renderHook(() => usePortfolioChoiceOptions(scope, 'session', client))
    await waitFor(() => expect(result.current.cases.items).toHaveLength(1))
    act(() => result.current.selectCase(uid(100)))
    await waitFor(() => expect(result.current.evaluations.error).not.toBeNull())
    expect(result.current.cases.items).toEqual([])
    expect(result.current.cases.nextCursor).toBeNull()
    expect(result.current.caseId).toBeNull()
  })
  it('지원하지 않는 평가 형식의 422는 권한 회수와 구분하여 설명합니다', async () => {
    const client = {
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      listEvaluationOptions: vi.fn().mockRejectedValue(
        new PlatformApiError(422, {
          code: 'UNSUPPORTED_EVALUATION_FORMAT',
          message: 'restricted source identifier',
        }),
      ),
    }
    const { result } = renderHook(() => usePortfolioChoiceOptions(scope, 'session', client))
    act(() => result.current.selectCase(uid(100)))
    await waitFor(() => expect(result.current.evaluations.error).not.toBeNull())
    expect(result.current.evaluations.error).toContain('형식')
    expect(result.current.evaluations.error).not.toContain('권한')
    expect(result.current.evaluations.error).not.toContain('restricted source identifier')
  })
  it('다른 조직의 안건 응답은 이름을 표시하거나 선택 가능한 목록으로 받지 않습니다', async () => {
    const identity = {
      ...scope,
      organizationId: uid(999),
      id: uid(100),
      currentRevisionId: caseRevision.id,
      generation: 1,
      createdAt: caseRevision.createdAt,
      updatedAt: caseRevision.createdAt,
      createdBy: uid(1),
      archivedAt: null,
    }
    const client = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            decisionCase: identity,
            revision: { ...caseRevision, name: '다른 조직 제한 이름', organizationId: uid(999) },
            alternatives: [],
            currentDecisionRecordId: null,
          },
        ],
        nextCursor: 'restricted',
      }),
      listEvaluationOptions: vi.fn(),
    }
    const { result } = renderHook(() => usePortfolioChoiceOptions(scope, 'session', client))
    await waitFor(() => expect(result.current.cases.error).toContain('다시 조회'))
    expect(client.list).toHaveBeenCalledOnce()
    expect(result.current.cases.loading).toBe(false)
    expect(result.current.cases.items).toEqual([])
    expect(result.current.cases.nextCursor).toBeNull()
    expect(result.current.cases.error).toContain('다시 조회')
  })
  it('조직과 세션 변경 뒤 도착한 이전 목록을 버립니다', async () => {
    let resolve!: (value: { items: readonly never[]; nextCursor: string | null }) => void
    const client = {
      list: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolve = r
            }),
        )
        .mockResolvedValue({ items: [], nextCursor: null }),
      listEvaluationOptions: vi.fn(),
    }
    const { result, rerender } = renderHook(
      ({ sessionKey }) => usePortfolioChoiceOptions(scope, sessionKey, client),
      { initialProps: { sessionKey: 'old-session' } },
    )
    await waitFor(() => expect(client.list).toHaveBeenCalledOnce())
    rerender({ sessionKey: 'new-session' })
    await waitFor(() => expect(client.list).toHaveBeenCalledTimes(2))
    await act(async () => resolve({ items: [], nextCursor: 'old-cursor' }))
    expect(result.current.cases.nextCursor).toBeNull()
    expect(result.current.caseId).toBeNull()
  })
  it('안건 변경 직전의 실패는 새 안건의 오류로 표시하지 않습니다', async () => {
    let reject!: (error: Error) => void
    const client = {
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      listEvaluationOptions: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((_, r) => {
              reject = r
            }),
        )
        .mockResolvedValue({ ...scope, caseId: 'new', items: [], nextCursor: null }),
    }
    const { result } = renderHook(() => usePortfolioChoiceOptions(scope, 'session', client))
    act(() => result.current.selectCase('old'))
    await waitFor(() => expect(client.listEvaluationOptions).toHaveBeenCalledOnce())
    act(() => result.current.selectCase('new'))
    await waitFor(() => expect(client.listEvaluationOptions).toHaveBeenCalledTimes(2))
    await act(async () => reject(new Error('old sensitive name')))
    expect(result.current.evaluations.error).toBeNull()
    expect(result.current.caseId).toBe('new')
  })
})
