import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseCustomerReviewApiClient } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
const scope = {
    organizationId: '00000000-0000-4000-8000-000000000201',
    dataMode: 'customer' as const,
  },
  key = '00000000-0000-4000-8000-000000000601'
describe('고객 초기 입력서 strict HTTP client', () => {
  it('fixture/pointer만 보내고 UUID 명령키를 보존해 서버 결과를 그대로 받는다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi
        .spyOn(api, 'request')
        .mockResolvedValue({ id: key, status: 'connection_deferred' })
    const client = new EnterpriseCustomerReviewApiClient(api),
      signal = new AbortController().signal
    expect(await client.create(scope, { fixtureId: 'OPS-MONTH' }, key, signal)).toEqual({
      id: key,
      status: 'connection_deferred',
    })
    expect(request).toHaveBeenCalledWith(
      `/api/organizations/${scope.organizationId}/enterprise/customer-reviews`,
      { method: 'POST', body: { fixtureId: 'OPS-MONTH' }, idempotencyKey: key, signal },
    )
  })
  it('고정 GET의 customer query와 취소 signal을 보존하며 demo mode를 거부한다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({ id: key }),
      client = new EnterpriseCustomerReviewApiClient(api),
      signal = new AbortController().signal
    await client.read(scope, key, signal)
    expect(request).toHaveBeenCalledWith(
      `/api/organizations/${scope.organizationId}/enterprise/customer-reviews/${key}?dataMode=customer`,
      { signal },
    )
    expect(() =>
      client.create({ ...scope, dataMode: 'demo' }, { fixtureId: 'OPS-MONTH' }, key),
    ).toThrow()
    expect(() => client.read({ ...scope, dataMode: 'demo' }, key)).toThrow()
  })
})
