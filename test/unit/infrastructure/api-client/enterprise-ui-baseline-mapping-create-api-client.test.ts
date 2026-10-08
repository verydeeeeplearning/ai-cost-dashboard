import { describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
describe('기존 baseline-mappings 생성 계약 소비', () => {
  it('명시한 고정 원본·기간·근거만 POST하고 서버 생성 ID와 독립 사건 flags를 보존한다', async () => {
    const fields = {
      baselineId: '00000000-0000-4000-8000-000000000901',
      projectId: '00000000-0000-4000-8000-000000000902',
      sourceSnapshotHash: 'a'.repeat(64),
      selectedPeriodIds: ['period-1'],
      period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
      budgetBasis: 'period_cost' as const,
      interpretation: '명시적 합성 기간 해석',
      evidence: [
        {
          scope: 'public' as const,
          dataType: 'user_assumption' as const,
          revisionId: '00000000-0000-4000-8000-000000000903',
          applicabilityRevisionId: '00000000-0000-4000-8000-000000000904',
        },
      ],
    }
    const saved = {
      revision: { ...fields, id: 'server-generated-fixed-id' },
      baselineApprovalChanged: false,
      portfolioAuthorizationCreated: false,
    }
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(saved, { status: 201 }))
    const client = new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    const signal = new AbortController().signal
    expect(await client.createBaselineMapping(scope, fields, 'same-command-key', signal)).toEqual(
      saved,
    )
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe(`/api/organizations/${scope.organizationId}/enterprise/baseline-mappings`)
    expect(init).toMatchObject({ method: 'POST', signal })
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('same-command-key')
    expect(JSON.parse(String(init?.body))).toEqual({ dataMode: 'demo', fields })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('권리 거부를 로컬 성공·새 승인·새 endpoint로 대체하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        { error: { code: 'EVIDENCE_ACCESS_REVOKED', message: 'blocked', requestId: 'synthetic' } },
        { status: 403 },
      ),
    )
    const client = new EnterpriseInvestmentWorkflowsApiClient(
      new PlatformApiClient({ getToken: async () => 'synthetic', fetcher }),
    )
    await expect(
      client.createBaselineMapping(
        scope,
        {} as Parameters<typeof client.createBaselineMapping>[1],
        'blocked',
      ),
    ).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
