import { expect, it, vi } from 'vitest'
import { EnterpriseDerivedCsvApiClient } from '@/infrastructure/api-client/enterprise-derived-csv-api-client'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const pin = 'a'.repeat(64)
it('다른 고정 fingerprint와 내용 변조는 다운로드로 반환하지 않는다', async () => {
  const headers = {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="commercial-${id(2)}.csv"`,
    'X-Content-Hash': pin,
    'X-Fixed-Fingerprint': 'b'.repeat(64),
    'X-Output-Policy': 'enterprise-review-output/1-full',
  }
  const fetcher = vi.fn<typeof fetch>(async () => new Response('changed', { headers }))
  const client = new EnterpriseDerivedCsvApiClient({ getToken: async () => 'test-token', fetcher })
  const input = {
    scope,
    planRevisionId: id(2),
    expectedPlanHash: pin,
    recognitionPolicy: 'service_period' as const,
  }
  await expect(client.commercial(input)).rejects.toThrow('고정 CSV 응답')
  headers['X-Fixed-Fingerprint'] = pin
  await expect(client.commercial(input)).rejects.toThrow('내용 해시')
})
it('CSV는 고정 매출 정책·해시와 AbortSignal을 전달하고 응답 내용을 해시로 검증한다', async () => {
  const content = 'field,value\r\namount,9007199254740993.001\r\n'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))
  const contentHash = Array.from(new Uint8Array(digest), (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('')
  const fetcher = vi.fn<typeof fetch>(
    async () =>
      new Response(content, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="commercial-${id(2)}.csv"`,
          'X-Content-Hash': contentHash,
          'X-Fixed-Fingerprint': pin,
          'X-Output-Policy': 'enterprise-review-output/1-full',
        },
      }),
  )
  const client = new EnterpriseDerivedCsvApiClient({ getToken: async () => 'test-token', fetcher })
  const signal = new AbortController().signal
  const file = await client.commercial(
    {
      scope,
      planRevisionId: id(2),
      expectedPlanHash: pin,
      revenueRevisionId: id(3),
      expectedRevenueHash: pin,
      recognitionPolicy: 'cash_received',
    },
    signal,
  )
  expect(new TextDecoder().decode(file.bytes)).toBe(content)
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringContaining(
      `recognitionPolicy=cash_received&expectedPlanHash=${pin}&revenueRevisionId=${id(3)}&expectedRevenueHash=${pin}`,
    ),
    expect.objectContaining({ signal, cache: 'no-store' }),
  )
})
it('누락된 권한·매출 해시·유효하지 않은 경로는 파일을 반환하지 않는다', async () => {
  const fetcher = vi.fn<typeof fetch>()
  const client = new EnterpriseDerivedCsvApiClient({ getToken: async () => null, fetcher })
  await expect(
    client.followup({
      scope,
      caseId: id(2),
      decisionRecordId: id(3),
      comparisonId: id(4),
      expectedComparisonHash: pin,
    }),
  ).rejects.toMatchObject({ status: 401 })
  expect(() =>
    client.commercial({
      scope,
      planRevisionId: id(2),
      expectedPlanHash: pin,
      revenueRevisionId: id(3),
      recognitionPolicy: 'service_period',
    }),
  ).toThrow()
  expect(() =>
    client.followup({
      scope,
      caseId: '../case',
      decisionRecordId: id(3),
      comparisonId: id(4),
      expectedComparisonHash: pin,
    }),
  ).toThrow()
  expect(fetcher).not.toHaveBeenCalled()
})
