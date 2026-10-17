import { describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
describe('공유 배부 업무의 현재 read 목록', () => {
  it('선납 미리보기는 고정 지급 참조와 선택한 월을 정상 조직 경로로 보낸다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ persisted: false }))
    const api = new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    const signal = new AbortController().signal
    const input = {
      contract: {
        entityId: '00000000-0000-4000-8000-000000000301',
        revisionId: '00000000-0000-4000-8000-000000000302',
      },
      prepaidEventId: 'prepayment',
      asOfMonth: '2026-11',
      refundPolicy: 'unknown' as const,
    }
    await api.contractPrepayment(scope, input, signal)
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/contract-prepayment-previews`,
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', signal })
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      ...input,
      dataMode: 'demo',
    })
  })
  it('strict 상한 99와 반환 envelope를 지키며 서버 cursor의 다음 페이지를 읽는다', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ items: [{ service: { id: 'first' } }], nextCursor: 'next-cursor' }),
      )
      .mockResolvedValueOnce(
        Response.json({ items: [{ service: { id: 'second' } }], nextCursor: null }),
      )
    const api = new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    const signal = new AbortController().signal
    const result = await api.services(scope, signal)
    expect(result).toEqual([{ service: { id: 'first' } }, { service: { id: 'second' } }])
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/services?dataMode=demo&limit=99`,
    )
    expect(fetcher.mock.calls[1]?.[0]).toContain('cursor=next-cursor')
    expect(fetcher.mock.calls.every((call) => call[1]?.signal === signal)).toBe(true)
  })
  it('반복 cursor에서는 불완전한 목록을 정상 결과로 반환하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ items: [], nextCursor: 'repeat' }),
    )
    const api = new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    await expect(api.services(scope)).rejects.toThrow('SERVICE_CURSOR_REPEATED')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
