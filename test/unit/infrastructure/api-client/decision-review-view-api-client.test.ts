import { describe, expect, it, vi } from 'vitest'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { DecisionReviewViewApiClient } from '@/infrastructure/api-client/decision-review-view-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { uid } from '../../domain/enterprise/decision-fixtures'

const scope: EnterpriseScope = { organizationId: uid(100), dataMode: 'demo' }
const caseId = uid(3),
  evaluationRunId = uid(10),
  fingerprint = 'a'.repeat(64)

describe('고정 결정 검토 API client', () => {
  it('같은 조직·안건·고정 평가·지문과 취소 신호를 GET에 전달합니다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null })
    const response = { caseId },
      request = vi.fn().mockResolvedValue(response)
    api.request = request
    const controller = new AbortController()
    const result = await new DecisionReviewViewApiClient(api).read(
      scope,
      caseId,
      evaluationRunId,
      fingerprint,
      controller.signal,
    )
    expect(result).toBe(response)
    const [path, options] = request.mock.calls[0]!
    const url = new URL(path, 'http://localhost')
    expect(url.pathname).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}/review`,
    )
    expect([...url.searchParams]).toEqual([
      ['dataMode', 'demo'],
      ['evaluationRunId', evaluationRunId],
      ['fingerprint', fingerprint],
    ])
    expect(options).toEqual({ signal: controller.signal })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each([
    { organizationId: 'bad-id', caseId, evaluationRunId, fingerprint },
    { organizationId: scope.organizationId, caseId: 'bad-id', evaluationRunId, fingerprint },
    { organizationId: scope.organizationId, caseId, evaluationRunId: '', fingerprint },
    { organizationId: scope.organizationId, caseId, evaluationRunId: 'bad-id', fingerprint },
    { organizationId: scope.organizationId, caseId, evaluationRunId, fingerprint: '' },
    { organizationId: scope.organizationId, caseId, evaluationRunId, fingerprint: 'a'.repeat(63) },
    { organizationId: scope.organizationId, caseId, evaluationRunId, fingerprint: 'g'.repeat(64) },
  ])('잘못되거나 빠진 고정 참조를 요청 전에 거절합니다: %j', (input) => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.fn()
    api.request = request
    expect(() =>
      new DecisionReviewViewApiClient(api).read(
        { ...scope, organizationId: input.organizationId },
        input.caseId,
        input.evaluationRunId,
        input.fingerprint,
      ),
    ).toThrow(TypeError)
    expect(request).not.toHaveBeenCalled()
  })

  it('정의되지 않은 자료 모드는 서버에 전달하지 않습니다', () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.fn()
    api.request = request
    expect(() =>
      new DecisionReviewViewApiClient(api).read(
        { ...scope, dataMode: 'invalid' as EnterpriseScope['dataMode'] },
        caseId,
        evaluationRunId,
        fingerprint,
      ),
    ).toThrow(TypeError)
    expect(request).not.toHaveBeenCalled()
  })
})
