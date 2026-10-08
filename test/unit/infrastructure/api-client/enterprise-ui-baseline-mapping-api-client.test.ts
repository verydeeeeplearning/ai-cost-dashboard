import { describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const },
  revisionId = '00000000-0000-4000-8000-000000000909'
describe('기존 baseline mapping GET 소비', () => {
  it('기존 fixed revision 경로·demo query·AbortSignal을 사용하며 승인 POST를 하지 않는다', async () => {
    const fixed = { id: revisionId, baselineId: '00000000-0000-4000-8000-000000000908' },
      fetcher = vi.fn<typeof fetch>(async () => Response.json(fixed)),
      signal = new AbortController().signal,
      client = new EnterpriseInvestmentWorkflowsApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
      )
    expect(await client.readBaselineMapping(scope, revisionId, signal)).toEqual(fixed)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/baseline-mapping-revisions/${revisionId}?dataMode=demo`,
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', signal })
  })
  it('현재 read 거부를 숨기거나 다른 mapping으로 대체하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
        Response.json(
          { error: { code: 'FORBIDDEN', message: 'blocked', requestId: 'fixture' } },
          { status: 403 },
        ),
      ),
      client = new EnterpriseInvestmentWorkflowsApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
      )
    await expect(client.readBaselineMapping(scope, revisionId)).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
