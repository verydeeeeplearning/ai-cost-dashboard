import { expect, it, vi } from 'vitest'
import { DecisionCommercialApiClient } from '@/infrastructure/api-client/decision-commercial-api-client'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
it('고정 상품·매출 query와 취소 signal을 전달하며 feed 저장에 수동 원천 ID를 요구하지 않는다', async () => {
  const request = vi.fn(async () => ({})),
    client = new DecisionCommercialApiClient({ request } as unknown as PlatformApiClient),
    signal = new AbortController().signal
  await client.read(
    scope,
    id(2),
    { revenueRevisionId: id(3), recognitionPolicy: 'cash_received' },
    signal,
  )
  expect(request).toHaveBeenLastCalledWith(
    `/api/organizations/${id(1)}/enterprise/views/commercial-plans/${id(2)}?dataMode=demo&recognitionPolicy=cash_received&revenueRevisionId=${id(3)}`,
    expect.objectContaining({ signal }),
  )
  await client.refresh(
    scope,
    id(2),
    { feedKey: 'refund', expectedRevisionId: null, expectedGeneration: 0 },
    'key',
    signal,
  )
  expect(request).toHaveBeenLastCalledWith(
    expect.stringContaining('/synthetic-revenue'),
    expect.objectContaining({
      method: 'POST',
      body: {
        dataMode: 'demo',
        feedKey: 'refund',
        expectedRevisionId: null,
        expectedGeneration: 0,
      },
      idempotencyKey: 'key',
      signal,
    }),
  )
})
it('경로·query 삽입이 가능한 잘못된 고정 ID는 HTTP 호출 전에 거절한다', () => {
  const request = vi.fn(),
    client = new DecisionCommercialApiClient({ request } as unknown as PlatformApiClient)
  expect(() => client.read(scope, '../plan')).toThrow()
  expect(() => client.read(scope, id(2), { revenueRevisionId: '?other' })).toThrow()
  expect(request).not.toHaveBeenCalled()
})
