import { describe, expect, it } from 'vitest'
import {
  readBillingObservationLinks,
  matchesBillingEconomicRevision,
} from '@/app/enterprise/server/billing-observation-links'
import type { BillingMappingRevision } from '@/domain/enterprise/billing-scope-mapping'
import { economicRevision } from '../../../support/enterprise-ui-economic'
const id = '00000000-0000-4000-8000-000000000601',
  value = '00000000-0000-4000-8000-000000000602'
describe('청구 매핑의 명시적 성과·가치·경제성 연결 초안', () => {
  it('고정 ID만 담고 빈 참조를 미입수로 유지하며 비용이나 ROI를 추정하지 않는다', () => {
    expect(readBillingObservationLinks('', '', '')).toEqual({
      outcomeDatasetRevisionId: null,
      valueRevisionIds: [],
      economicEvaluationRevisionId: null,
    })
    expect(readBillingObservationLinks(' ' + id + ' ', value, id)).toEqual({
      outcomeDatasetRevisionId: id,
      valueRevisionIds: [value],
      economicEvaluationRevisionId: id,
    })
  })
  it('같은 가치 개정 중복과 잘못된 ID/금액을 저장 가능한 연결로 취급하지 않는다', () => {
    expect(readBillingObservationLinks(id, value + ',' + value, id)).toBeNull()
    expect(
      readBillingObservationLinks(
        '',
        'abcdefab-cdef-4000-8000-abcdefabcdef,ABCDEFAB-CDEF-4000-8000-ABCDEFABCDEF',
        '',
      ),
    ).toBeNull()
    expect(readBillingObservationLinks('30 USD', '', '')).toBeNull()
    expect(readBillingObservationLinks('', 'not-uuid', '')).toBeNull()
  })
})

const { document: d } = economicRevision
const mapping: BillingMappingRevision = {
  ...economicRevision,
  dataMode: 'demo',
  service: { id, payloadHash: 'a'.repeat(64) },
  ledger: { id: d.manifest.costLedgerRevisionId, payloadHash: d.manifest.costLedgerHash },
  boundary: { id: d.manifest.boundaryRevisionId, payloadHash: d.manifest.boundaryHash },
  definition: { id: d.manifest.definitionRevisionId, payloadHash: d.manifest.definitionHash },
  outcome: { id: d.manifest.outcomeDatasetRevisionId, payloadHash: d.manifest.outcomeDatasetHash },
  values: [],
  economicEvaluation: { id: economicRevision.id, payloadHash: economicRevision.payloadHash },
  costLines: [],
  admissions: [],
  applicability: [],
  provider: 'synthetic',
  externalAccountId: 'synthetic',
  costKind: 'reported_cost',
  period: d.period,
  currency: d.currency,
  recognitionBasis: 'nominal_cash',
  components: ['charge'],
  rowRules: [],
  syntheticDependency: true,
}
const same = {
  ...economicRevision,
  dataMode: 'demo' as const,
  document: { ...d, dataMode: 'demo' as const },
}
it('고정 경제성 조회는 같은 매핑의 범위·원장·경계·성과·정의 hash를 모두 대조한다', () => {
  expect(matchesBillingEconomicRevision(mapping, same)).toBe(true)
  for (const revision of [
    economicRevision,
    { ...same, payloadHash: 'f'.repeat(64) },
    { ...same, serviceId: value },
    {
      ...same,
      document: { ...same.document, period: { ...d.period, end: '2026-10-09T00:00:00Z' } },
    },
    ...(['costLedgerHash', 'boundaryHash', 'outcomeDatasetHash', 'definitionHash'] as const).map(
      (key) => ({
        ...same,
        document: { ...same.document, manifest: { ...d.manifest, [key]: 'f'.repeat(64) } },
      }),
    ),
    {
      ...same,
      document: {
        ...same.document,
        manifest: { ...d.manifest, valueRevisions: [{ id: value, payloadHash: 'f'.repeat(64) }] },
      },
    },
  ])
    expect(matchesBillingEconomicRevision(mapping, revision)).toBe(false)
})
