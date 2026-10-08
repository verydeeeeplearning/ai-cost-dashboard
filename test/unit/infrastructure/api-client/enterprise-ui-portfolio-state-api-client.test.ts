import { describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const },
  portfolioId = '00000000-0000-4000-8000-000000000901'
const create = (value: unknown, status = 200) => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(value, { status }))
  return {
    fetcher,
    client: new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    ),
  }
}
describe('기존 portfolio-state GET 소비', () => {
  it('현재 승인 또는 null을 기존 authorizations GET에서 그대로 읽는다', async () => {
    const empty = create(null),
      head = {
        id: '00000000-0000-4000-8000-000000000902',
        limit: { amount: '4000000', currency: 'KRW' },
      },
      fixed = create(head),
      signal = new AbortController().signal
    expect(await empty.client.currentAuthorization(scope, portfolioId, signal)).toBeNull()
    expect(await fixed.client.currentAuthorization(scope, portfolioId, signal)).toEqual(head)
    expect(fixed.fetcher.mock.calls[0]).toEqual([
      `/api/organizations/${scope.organizationId}/enterprise/portfolios/${portfolioId}/authorizations?dataMode=demo`,
      expect.objectContaining({ method: 'GET', signal }),
    ])
  })
  it('현재 link·과거 superseded·고정 mapping projection과 지급 별도 summary를 바꾸지 않는다', async () => {
    const state = {
        authorization: { id: '00000000-0000-4000-8000-000000000902' },
        links: [
          {
            id: 'old',
            status: 'superseded',
            baselineMappingRevisionId: null,
            mappingRevision: null,
          },
          {
            id: 'fixed',
            status: 'linked',
            baselineMappingRevisionId: 'mapping-fixed',
            mappingRevision: { id: 'mapping-fixed', payloadHash: 'a'.repeat(64) },
          },
        ],
        summary: {
          limit: { amount: '5000000', currency: 'KRW' },
          limitUsed: { amount: '4000000', currency: 'KRW' },
          cashPaid: { amount: '1000000', currency: 'KRW' },
          remaining: { amount: '1000000', currency: 'KRW' },
        },
      },
      { client, fetcher } = create(state)
    expect(await client.budgetLinks(scope, portfolioId)).toEqual(state)
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/portfolios/${portfolioId}/budget-links?dataMode=demo`,
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('현재 권리 거부를 승인 POST나 로컬 금액으로 대체하지 않는다', async () => {
    const { client, fetcher } = create(
      { error: { code: 'EVIDENCE_ACCESS_REVOKED', message: 'blocked', requestId: 'fixture' } },
      403,
    )
    await expect(client.budgetLinks(scope, portfolioId)).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' })
  })
})
