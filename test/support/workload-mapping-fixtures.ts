import type {
  ExistingProjectWorkload,
  ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
export const mappingId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const mappingScope = { organizationId: mappingId(1), dataMode: 'demo' as const }
export const mappingPeriod = {
  start: '2026-10-01T00:00:00.000Z',
  end: '2026-11-01T00:00:00.000Z',
  timeZone: 'Asia/Seoul',
}
export const mappingSource: ExistingProjectWorkload = {
  ...mappingScope,
  projectId: mappingId(2),
  projectWorkloadId: mappingId(3),
  scenarioRevisionId: mappingId(4),
  templateWorkloadId: 'chat',
  quantity: {
    value: '100',
    unit: 'request',
    period: mappingPeriod,
    populationId: 'declared-cohort',
  },
}
export const mappingMeta = (entityId = mappingId(5), id = mappingId(6)) => ({
  ...mappingScope,
  id,
  entityId,
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00.000Z',
  createdBy: mappingId(9),
})
export const mappingEvidence = [
  {
    scope: 'public' as const,
    dataType: 'user_assumption' as const,
    revisionId: 'declared-fixed-fixture',
    applicabilityRevisionId: 'declared-applicability-fixture',
  },
]
export const mappingAllocation = (service: number, quantity: string, share: string) => ({
  ...mappingScope,
  serviceId: mappingId(service),
  serviceRevisionId: mappingId(service + 1),
  quantity,
  share,
})
export function mappingRevision(): ServiceWorkloadBindingRevision {
  return {
    ...mappingMeta(),
    projectId: mappingSource.projectId,
    projectWorkloadId: mappingSource.projectWorkloadId,
    scenarioRevisionId: mappingSource.scenarioRevisionId,
    templateWorkloadId: mappingSource.templateWorkloadId,
    sourceQuantity: mappingSource.quantity,
    splitPolicyRevisionId: mappingId(7),
    allocations: [mappingAllocation(10, '60', '0.6'), mappingAllocation(20, '30', '0.3')],
    unallocatedQuantity: '10',
    unallocatedShare: '0.1',
    evidence: mappingEvidence,
  }
}
