import { describe, expect, it, vi } from 'vitest'
import { EnterpriseApiClient } from '@/infrastructure/api-client/enterprise-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
const serviceId = '00000000-0000-4000-8000-000000000002'
const fields = {
  name: '업무',
  purpose: '문의 완료',
  ownerRole: '운영',
  consumerScope: '국내',
  organizationalUnitId: null,
  effectivePeriod: {
    start: '2026-10-01T00:00:00Z',
    end: '2027-01-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  },
}

describe('전사 API 연결', () => {
  it('조직·자료 모드·고정 개정과 취소 문맥을 요청마다 전달한다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [], nextCursor: null }))
    const api = new EnterpriseApiClient(
      new PlatformApiClient({ getToken: async () => 'token', fetcher }),
    )
    const controller = new AbortController()
    await api.readService(scope, serviceId, { revisionId: serviceId, signal: controller.signal })
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/services/${serviceId}?dataMode=demo&revisionId=${serviceId}`,
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ signal: controller.signal })
    await api.listServices({ ...scope, dataMode: 'customer' }, { limit: 20, cursor: 'opaque' })
    expect(fetcher.mock.calls[1]?.[0]).toContain('dataMode=customer')
    expect(fetcher.mock.calls[1]?.[0]).toContain('cursor=opaque')
  })
  it('수정 재시도에서 같은 멱등 키와 기대 개정을 보존한다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({}))
    const api = new EnterpriseApiClient(
      new PlatformApiClient({ getToken: async () => 'token', fetcher }),
    )
    await api.reviseService(
      scope,
      serviceId,
      { expectedRevisionId: serviceId, expectedGeneration: 1, fields },
      'action-key-1234',
    )
    const init = fetcher.mock.calls[0]?.[1] as RequestInit
    expect(init.headers).toMatchObject({ 'Idempotency-Key': 'action-key-1234' })
    expect(JSON.parse(init.body as string)).toEqual({
      ...fields,
      dataMode: 'demo',
      expectedRevisionId: serviceId,
      expectedGeneration: 1,
    })
    await expect(api.readService(scope, '../../billing')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
