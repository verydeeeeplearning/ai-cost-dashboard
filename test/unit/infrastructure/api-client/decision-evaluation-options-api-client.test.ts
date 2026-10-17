import { describe, expect, it, vi } from 'vitest'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { uid } from '../../domain/enterprise/decision-fixtures'

const scope = { organizationId: uid(100), dataMode: 'demo' as const }
const caseId = uid(3)

describe('이름으로 선택하는 고정 평가 GET 계약', () => {
  it.each(['demo', 'customer'] as const)(
    '조직과 %s 자료 모드·개정·cursor·취소 신호를 전달합니다',
    async (dataMode) => {
      const api = new PlatformApiClient({ getToken: async () => null })
      const response = { ...scope, dataMode, caseId, items: [], nextCursor: null }
      const request = vi.fn().mockResolvedValue(response)
      api.request = request
      const signal = new AbortController().signal
      const result = await new EnterpriseDecisionApiClient(api).listEvaluationOptions(
        { ...scope, dataMode },
        caseId,
        { caseRevisionId: uid(4), limit: 20, cursor: 'opaque+/=', signal },
      )
      expect(result).toBe(response)
      const [path, options] = request.mock.calls[0]!
      const url = new URL(path, 'http://localhost')
      expect(url.pathname).toBe(
        `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/evaluation-options`,
      )
      expect(Object.fromEntries(url.searchParams)).toEqual({
        dataMode,
        caseRevisionId: uid(4),
        limit: '20',
        cursor: 'opaque+/=',
      })
      expect(options).toEqual({ signal })
      expect(request).toHaveBeenCalledTimes(1)
    },
  )

  it.each([0, 51, 1.5, NaN])('잘못된 목록 한도 %s를 요청 전에 거절합니다', (limit) => {
    const api = new PlatformApiClient({ getToken: async () => null })
    const request = vi.fn()
    api.request = request
    expect(() =>
      new EnterpriseDecisionApiClient(api).listEvaluationOptions(scope, caseId, { limit }),
    ).toThrow(TypeError)
    expect(request).not.toHaveBeenCalled()
  })

  it('다른 안건을 추측하거나 변경 요청으로 대체하지 않습니다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null })
    const request = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'))
    api.request = request
    await expect(
      new EnterpriseDecisionApiClient(api).listEvaluationOptions(scope, caseId),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]![1]).not.toHaveProperty('body')
    expect(request.mock.calls[0]![1]).not.toHaveProperty('idempotencyKey')
  })
})
