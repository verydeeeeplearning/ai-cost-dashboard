import { describe, expect, it, vi } from 'vitest'
import { DecisionWorkspaceApiClient } from '@/infrastructure/api-client/decision-workspace-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

describe('공급망 고정 조회 API 클라이언트', () => {
  it('기존 조회와 구분된 버전·조직·평가·취소 신호를 보냅니다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({})),
      signal = new AbortController().signal
    const api = new DecisionWorkspaceApiClient(
      new PlatformApiClient({ getToken: async () => 'fixture', fetcher }),
    )
    const scope = {
        organizationId: '11111111-1111-4111-8111-000000000001',
        dataMode: 'demo' as const,
      },
      caseId = '11111111-1111-4111-8111-000000000002',
      runId = '11111111-1111-4111-8111-000000000003'
    await api.readSupplyChain(scope, caseId, runId, signal)
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('contractVersion=token-supply-chain%2F1')
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(`evaluationRunId=${runId}`)
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(signal)
    await api.read(scope, caseId, runId)
    expect(String(fetcher.mock.calls[1]?.[0])).not.toContain('contractVersion')
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: 'Bearer fixture' })
  })
})
