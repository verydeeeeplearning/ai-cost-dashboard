import { expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseBillingScopeApiClient } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
import { emptyBillingCounterfactualDraft } from '@/application/enterprise/dtos/demo-billing-counterfactual'
import { billingCounterfactualSelection } from '@/app/enterprise/server/billing-counterfactual-selection'
const id = '00000000-0000-4000-8000-000000000201'
it('반사실 실행 선택은 기존 mapping revision CAS 안에 넣고 결과 금액·문서·hash는 보내지 않는다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null }),
    request = vi.spyOn(api, 'request').mockResolvedValue({}),
    client = new EnterpriseBillingScopeApiClient(api)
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
    rowRules: [{ sourceRecordId: 'synthetic-row', economicEventId: 'synthetic-event' }],
    outcomeDatasetRevisionId: null,
    valueRevisionIds: [],
    economicEvaluationRevisionId: null,
    counterfactual: billingCounterfactualSelection({
      ...emptyBillingCounterfactualDraft(),
      enabled: true,
      reproducedRunId: id,
    }),
  }
  const expected = { revisionId: id, generation: 2 },
    signal = new AbortController().signal
  await client.revise({ organizationId: id, dataMode: 'demo' }, id, fields, expected, id, signal)
  expect(request).toHaveBeenCalledWith(
    `/api/organizations/${id}/enterprise/billing-scope-mappings/${id}/revisions`,
    { method: 'POST', body: { ...fields, expected }, idempotencyKey: id, signal },
  )
  expect(fields.counterfactual?.steps).toHaveLength(7)
  expect(JSON.stringify(fields.counterfactual)).not.toMatch(
    /amount|resultHash|inputHash|engineArtifactHash|document/,
  )
})
