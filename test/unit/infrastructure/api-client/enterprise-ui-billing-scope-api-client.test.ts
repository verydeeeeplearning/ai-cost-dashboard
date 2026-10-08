import { describe, it, expect, vi } from 'vitest'
import { EnterpriseBillingScopeApiClient } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
const id = '00000000-0000-4000-8000-000000000201',
  scope = { organizationId: id, dataMode: 'demo' as const }
describe('청구 서버 계약 client', () => {
  it('고정 fixture만 보내며 UUID key와 signal을 유지한다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({}),
      client = new EnterpriseBillingScopeApiClient(api),
      signal = new AbortController().signal
    await client.preview(scope, 'B-CASH-BASE', id, signal)
    expect(request).toHaveBeenCalledWith(
      `/api/organizations/${id}/enterprise/billing-demo-imports`,
      { method: 'POST', body: { fixtureId: 'B-CASH-BASE' }, idempotencyKey: id, signal },
    )
    expect(() => client.preview({ ...scope, dataMode: 'customer' }, 'B-CASH-BASE', id)).toThrow()
    expect(() => client.preview(scope, 'B-CASH-BASE', 'not-a-UUID')).toThrow()
  })
  it('고정 mapping CAS·명시confirm·비교 fingerprint/query를 그대로 보낸다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({}),
      client = new EnterpriseBillingScopeApiClient(api),
      signal = new AbortController().signal
    const fields: BillingMappingFields = {
      dataMode: 'demo',
      serviceId: id,
      serviceRevisionId: id,
      planLedgerRevisionId: id,
      boundaryRevisionId: id,
      definitionRevisionId: id,
      selectedCostLineRevisionIds: [id],
      admissionIds: [id],
      components: ['charge'],
      rowRules: [{ sourceRecordId: 'row-1', economicEventId: 'event-1' }],
      outcomeDatasetRevisionId: null,
      valueRevisionIds: [],
      economicEvaluationRevisionId: null,
    }
    await client.revise(scope, id, fields, { revisionId: id, generation: 1 }, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/billing-scope-mappings/${id}/revisions`,
      {
        method: 'POST',
        body: { ...fields, expected: { revisionId: id, generation: 1 } },
        idempotencyKey: id,
        signal,
      },
    )
    await client.confirm(
      id,
      { fileHash: 'a'.repeat(64), expectedCurrentImportIds: [id], replace: true },
      id,
      signal,
    )
    expect(request).toHaveBeenLastCalledWith(`/api/billing/imports/${id}/confirm`, {
      method: 'POST',
      body: { fileHash: 'a'.repeat(64), expectedCurrentImportIds: [id], replace: true },
      idempotencyKey: id,
      signal,
    })
    await client.compare(scope, id, 'cost_outcome_value', 'b'.repeat(64), signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${id}&join=cost_outcome_value&expectedFingerprint=${'b'.repeat(64)}`,
      { signal },
    )
    await client.read(scope, id, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/billing-scope-mappings/${id}?dataMode=demo&revisionId=${id}`,
      { signal },
    )
  })
})
