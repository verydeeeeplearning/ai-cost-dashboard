import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { calculatedCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const meta = (n: number) => ({
  ...scope,
  id: id(n),
  entityId: id(n + 1000),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: id(2),
})
export const money = (value: string) => Money.of(Decimal.parse(value), 'KRW')
const values = [
  ['api', 'model_api', 'compute', '12000000'],
  ['seats', 'ai_seats', 'software', '4000000'],
  ['gpu', 'compute', 'compute', '20000000'],
  ['storage', 'data_search', 'software', '3000000'],
  ['network', 'data_search', 'compute', '1000000'],
  ['platform', 'platform', 'software', '2000000'],
  ['labor', 'personnel', 'personnel', '9000000'],
  ['security', 'security_controls', 'software', '1000000'],
  ['development', 'model_development', 'personnel', '24000000'],
  ['training', 'change_management', 'personnel', '6000000'],
] as const
export function fixture(): { boundary: CostBoundaryRevision; ledger: CostLedgerRevision } {
  const lines: CostLineRevision[] = values.map(
    ([key, categoryId, legacyComponent, amount], index) => ({
      ...meta(20 + index),
      boundaryRevisionId: id(3),
      economicEventId: id(200 + index),
      sourceLineKey: key,
      categoryId,
      legacyComponent,
      tags: [],
      origin: 'manual_assumption',
      provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount: calculatedCost(money(amount)),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: index >= 8 ? { ...period, end: '2027-10-01T00:00:00Z' } : period,
      cashDate: period.start,
      recognitionPolicy: index >= 8 ? 'equal_months' : 'as_reported',
      recurrence: index >= 8 ? 'one_time' : 'recurring',
      inclusion: 'separate',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: '검토 담당',
      taxRecoverable: null,
      evidence: [],
      assumptions: ['합성 시연 값'],
    }),
  )
  lines.push({
    ...lines[2]!,
    ...meta(40),
    sourceLineKey: 'facility-included',
    categoryId: 'facility_energy',
    legacyComponent: 'facility',
    inclusion: 'included_in_other',
    includedInLineId: lines[2]!.entityId,
    originalAmount: notApplicableCost('BUNDLED_IN_GPU_PRICE'),
  })
  const boundary: CostBoundaryRevision = {
    ...meta(3),
    target: { type: 'service', serviceId: id(5), serviceRevisionId: id(6) },
    period,
    reportingCurrency: 'KRW',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'maintenance_support' ? 'not_applicable' : 'included',
      reason: categoryId === 'maintenance_support' ? '임차 단가 범위 밖 추가 유지보수 없음' : null,
      ownerRole: '검토 담당',
    })),
    expectedInputs: lines.map((line) => ({
      key: line.sourceLineKey,
      categoryId: line.categoryId,
      required: true,
    })),
  }
  return { boundary, ledger: { ...meta(4), boundaryRevisionId: boundary.id, lines } }
}
