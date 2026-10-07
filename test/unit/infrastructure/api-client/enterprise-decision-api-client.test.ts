import { describe, expect, it, vi } from 'vitest'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'customer' as const,
}
const caseId = '00000000-0000-4000-8000-000000000002'
const revisionId = '00000000-0000-4000-8000-000000000003'
const runId = '00000000-0000-4000-8000-000000000004'
function client() {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({}))
  return {
    fetcher,
    api: new EnterpriseDecisionApiClient(
      new PlatformApiClient({ getToken: async () => 'test-token', fetcher }),
    ),
  }
}
describe('안건 API 클라이언트', () => {
  it('고정 조회에 조직·모드·정확한 개정과 취소 신호를 유지한다', async () => {
    const { fetcher, api } = client()
    const signal = new AbortController().signal
    await api.read(scope, caseId, { revisionId, signal })
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}?dataMode=customer&revisionId=${revisionId}`,
    )
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(signal)
    await expect(api.read(scope, '../../other')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('고정과 선택은 서로 다른 요청이며 기대 상태와 논리 요청 키를 보존한다', async () => {
    const { fetcher, api } = client()
    await api.freeze(
      scope,
      caseId,
      { expectedCaseRevisionId: revisionId, previewFingerprint: 'a'.repeat(64) },
      'freeze-command-1',
    )
    await api.record(
      scope,
      caseId,
      {
        expectedCaseRevisionId: revisionId,
        evaluationRunId: runId,
        expectedCurrentDecisionRecordId: null,
        selectionType: 'defer',
        selectedAlternativeRevisionId: null,
        reason: '품질 측정 후 다시 검토',
        conditions: ['완료 기준 확인'],
      },
      'record-command-1',
    )
    expect(fetcher.mock.calls[0]?.[0]).toContain(`/${caseId}/evaluations`)
    expect(fetcher.mock.calls[1]?.[0]).toContain(`/${caseId}/decisions`)
    const init = fetcher.mock.calls[1]?.[1] as RequestInit
    expect(init.headers).toMatchObject({ 'Idempotency-Key': 'record-command-1' })
    expect(JSON.parse(init.body as string)).toMatchObject({
      dataMode: 'customer',
      expectedCaseRevisionId: revisionId,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'defer',
      selectedAlternativeRevisionId: null,
    })
  })
})
