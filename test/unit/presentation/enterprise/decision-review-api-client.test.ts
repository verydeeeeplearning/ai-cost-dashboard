import { describe, expect, it, vi } from 'vitest'
import { DecisionReviewApiClient } from '@/infrastructure/api-client/decision-review-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const id = '00000000-0000-4000-8000-000000000001'
const scope = { organizationId: id, dataMode: 'demo' as const }
describe('검토 요청 API client', () => {
  it('고정 평가 조회와 전이 기대 개정·기존 요청 head·멱등키를 전달합니다', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    )
    const client = new DecisionReviewApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    const controller = new AbortController()
    await client.list(scope, id, id, controller.signal)
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(
      `review-requests?dataMode=demo&evaluationRunId=${id}`,
    )
    await client.transition(
      {
        scope,
        caseId: id,
        requestId: id,
        expectedRevisionId: id,
        expectedGeneration: 2,
        state: 'submitted',
        reason: '재검토',
        supersededRequestExpectedHead: { revisionId: id, generation: 3 },
      },
      'same-command',
      controller.signal,
    )
    const init = fetcher.mock.calls[1]?.[1] as RequestInit
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('same-command')
    expect(JSON.parse(String(init.body))).toMatchObject({
      expectedGeneration: 2,
      supersededRequestExpectedHead: { revisionId: id, generation: 3 },
      dataMode: 'demo',
    })
  })
  it('잘못된 자료 모드와 원시 식별자를 보내지 않습니다', () => {
    const client = new DecisionReviewApiClient(
      new PlatformApiClient({ getToken: async () => null }),
    )
    expect(() => client.list(scope, 'not-a-uuid', id)).toThrow()
    expect(() => client.list({ ...scope, dataMode: 'other' as 'demo' }, id, id)).toThrow()
  })
})
