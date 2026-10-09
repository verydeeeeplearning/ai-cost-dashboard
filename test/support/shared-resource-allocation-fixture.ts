import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'

export const sharedId = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
export const sharedScope = { organizationId: sharedId(1), dataMode: 'demo' as const }
export const sharedPeriod = {
  start: '2026-10-01T00:00:00Z',
  end: '2026-11-01T00:00:00Z',
  timeZone: 'UTC',
}
export const sharedMoney = (n: string) => Money.of(Decimal.parse(n), 'KRW')
const meta = (id: number) => ({
  ...sharedScope,
  id: sharedId(id),
  entityId: sharedId(id + 1000),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-01T00:00:00Z',
  createdBy: sharedId(2),
})
export function sharedFixture() {
  const services: BusinessServiceRevision[] = [20, 21].map((id) => ({
    ...meta(id),
    name: '합성 업무',
    purpose: '배부 시험',
    ownerRole: 'finops',
    organizationalUnitId: null,
    consumerScope: '합성 업무 이용자',
    lifecycleState: 'proposed',
    effectivePeriod: sharedPeriod,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }))
  const pool: ResourcePoolRevision = {
    ...meta(10),
    name: '합성 공유 GPU',
    lifecycle: 'available',
    kind: 'gpu',
    period: sharedPeriod,
    unit: 'gpu_hour',
    populationId: 'synthetic-gpu',
    capacity: null,
    currency: 'KRW',
    costLines: [
      {
        id: sharedId(30),
        economicEventId: sharedId(31),
        sourceLineKey: 'fixed-gpu-original',
        recognitionBasis: 'period_cost',
        period: sharedPeriod,
        inclusion: 'included',
        exclusionReason: null,
        includedInEconomicEventId: null,
        cost: calculatedCost(sharedMoney('2000000')),
        provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      },
    ],
  }
  const allocation: ResourceAllocationRevision = {
    ...meta(40),
    poolRevisionId: pool.id,
    sourceCostLineId: pool.costLines[0]!.id,
    policy: { kind: 'fixed_ratio', minorUnit: '1' },
    recipients: services.map((s, i) => ({
      serviceRevisionId: s.id,
      weight: i === 0 ? '0.6' : '0.3',
    })),
  }
  const boundary: CostBoundaryRevision = {
    ...meta(50),
    target: {
      type: 'service',
      serviceId: services[0]!.entityId,
      serviceRevisionId: services[0]!.id,
    },
    period: sharedPeriod,
    reportingCurrency: 'KRW',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'exclude',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: allocation.id,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'compute' ? 'included' : 'excluded',
      reason: categoryId === 'compute' ? null : '합성 시험 범위 밖',
      ownerRole: 'finops',
    })),
    expectedInputs: [],
  }
  return { pool, allocation, services, boundary }
}
