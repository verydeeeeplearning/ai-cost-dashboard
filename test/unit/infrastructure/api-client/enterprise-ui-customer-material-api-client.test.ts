import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import {
  EnterpriseCustomerMaterialApiClient,
  type CustomerMaterialReviseBody,
} from '@/infrastructure/api-client/enterprise-customer-material-api-client'
const org = '00000000-0000-4000-8000-000000000201',
  id = '00000000-0000-4000-8000-000000000601',
  key = '00000000-0000-4000-8000-000000000602',
  scope = { organizationId: org, dataMode: 'customer' as const }
const body: CustomerMaterialReviseBody = {
  serviceId: id,
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  expectedRevisionId: null,
  expectedGeneration: 0,
  changes: [
    {
      requirementKey: 'investment',
      references: [{ kind: 'tca_ledger', revisionId: id, payloadHash: 'a'.repeat(64) }],
    },
  ],
}
describe('고객 자료 개정과 평가 strict HTTP client', () => {
  it('금액 없이 typed refs/CAS와 동일 UUID key·취소 signal을 보존한다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({ id, generation: 1 }),
      c = new EnterpriseCustomerMaterialApiClient(api),
      signal = new AbortController().signal
    await c.revise(scope, id, body, key, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${org}/enterprise/customer-reviews/${id}/material-revisions`,
      { method: 'POST', body, idempotencyKey: key, signal },
    )
    await c.evaluate(
      scope,
      id,
      { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'tca' },
      key,
      signal,
    )
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${org}/enterprise/customer-reviews/${id}/evaluations`,
      {
        method: 'POST',
        body: { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'tca' },
        idempotencyKey: key,
        signal,
      },
    )
  })
  it('과거 고정 GET는 customer query만 보내고 demo·잘못된 key를 요청 전에 거부한다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({ id }),
      c = new EnterpriseCustomerMaterialApiClient(api),
      signal = new AbortController().signal
    await c.read(scope, id, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${org}/enterprise/customer-reviews/${id}/material-revisions/${id}?dataMode=customer`,
      { signal },
    )
    await c.readEvaluation(scope, id, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${org}/enterprise/customer-reviews/${id}/evaluations/${id}?dataMode=customer`,
      { signal },
    )
    expect(() => c.revise({ ...scope, dataMode: 'demo' }, id, body, key)).toThrow()
    expect(() =>
      c.evaluate(
        scope,
        id,
        { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'economic' },
        'not-uuid',
      ),
    ).toThrow()
  })
})
