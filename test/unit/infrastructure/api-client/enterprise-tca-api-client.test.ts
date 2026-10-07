import { describe, expect, it, vi } from 'vitest'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { ScenarioInput7 } from '@/application/tca/documents'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const run = '00000000-0000-4000-8000-000000000301'
describe('TC 서버 client의 범위와 재시도', () => {
  it('명시 범위·같은 멱등 키·고정 지문을 요청에 보존한다', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}'))
    const api = new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher })
    const client = new EnterpriseTcaApiClient(api)
    const scenario = { schemaVersion: 7, tca: scope } as ScenarioInput7
    await client.preview(scope, scenario)
    await client.freeze(scope, { scenario, previewFingerprint: 'a'.repeat(64) }, 'stable-command')
    await client.read(scope, run)
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/tca-evaluations/preview`,
    )
    expect(fetcher.mock.calls[1]?.[1].headers['Idempotency-Key']).toBe('stable-command')
    expect(JSON.parse(fetcher.mock.calls[1]?.[1].body)).toEqual({
      scenario,
      previewFingerprint: 'a'.repeat(64),
    })
    expect(fetcher.mock.calls[2]?.[0]).toContain(`${run}?dataMode=demo`)
  })
  it('다른 조직 입력·취소 신호는 전송 전에 거절한다', async () => {
    const fetcher = vi.fn(),
      api = new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher })
    const client = new EnterpriseTcaApiClient(api)
    await expect(
      client.preview(scope, { tca: { ...scope, dataMode: 'customer' } } as ScenarioInput7),
    ).rejects.toThrow()
    const abort = new AbortController()
    abort.abort()
    await expect(client.read(scope, run, abort.signal)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })
})
