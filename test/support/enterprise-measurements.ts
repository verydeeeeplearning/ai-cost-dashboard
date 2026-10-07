import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import type { OutcomeMeasurement } from '@/domain/enterprise/measurement'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import { ORG_ID, USER_ID } from './platform-db'
export const MEASUREMENT_SERVICE_ID = '00000000-0000-4000-8000-000000001001'
export const MEASUREMENT_TIME = '2026-11-01T00:00:00.000Z'
const metadata = {
  organizationId: ORG_ID,
  dataMode: 'customer' as const,
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: MEASUREMENT_TIME,
  createdBy: USER_ID,
}
const period = {
  start: '2026-10-01T00:00:00.000Z',
  end: '2026-11-01T00:00:00.000Z',
  timeZone: 'Asia/Seoul',
}
export const measurementDefinition: OutcomeDefinitionRevision = {
  ...metadata,
  id: '00000000-0000-4000-8000-000000001002',
  entityId: '00000000-0000-4000-8000-000000001003',
  serviceId: MEASUREMENT_SERVICE_ID,
  status: 'complete',
  outcomeKind: 'joint_quality_slo',
  outcomeUnit: 'resolved_ticket',
  unit: 'item',
  period,
  populationId: 'cohort-1',
  deduplicationRule: 'outcome_id',
  completionRule: '최종 완료',
  qualityRule: '업무 품질 기준 1',
  sloRule: '요청별 E2E 기준 1',
  maxAttempts: 3,
  reworkDeadline: MEASUREMENT_TIME,
  humanReviewPolicy: '검수 시간을 비용에 포함',
  failurePolicy: '실패·포기·취소는 완료에서 제외',
}
export const measurementRequirement: WorkloadRequirementRevision = {
  ...metadata,
  id: '00000000-0000-4000-8000-000000001004',
  entityId: '00000000-0000-4000-8000-000000001005',
  serviceId: MEASUREMENT_SERVICE_ID,
  definitionRevisionId: measurementDefinition.id,
  status: 'complete',
  period,
  populationId: 'cohort-1',
  unit: 'item',
  minimumQualityScore: '0.9',
  maximumE2eMs: '1000',
  maximumAttempts: 3,
}
export function outcomeRow(change: Partial<OutcomeMeasurement> = {}): OutcomeMeasurement {
  return {
    kind: 'outcome',
    evaluationStage: 'joint_quality_slo',
    sourceRecordKey: 'row-1',
    serviceId: MEASUREMENT_SERVICE_ID,
    definitionRevisionId: measurementDefinition.id,
    populationId: 'cohort-1',
    period,
    occurredAt: '2026-10-31T00:00:00.000Z',
    outcomeId: 'ticket-1',
    attemptNo: 1,
    status: 'accepted',
    qualityPassed: true,
    sloPassed: true,
    jointBasis: 'direct_joint',
    acceptedDraft: false,
    ...change,
  }
}
export function measurementDataset(
  records: readonly OutcomeMeasurement[],
): MeasurementDatasetRevision {
  return {
    ...metadata,
    id: '00000000-0000-4000-8000-000000001006',
    entityId: '00000000-0000-4000-8000-000000001007',
    serviceId: MEASUREMENT_SERVICE_ID,
    definitionRevisionId: measurementDefinition.id,
    sourceImportId: '00000000-0000-4000-8000-000000001008',
    sourceHash: 'a'.repeat(64),
    mappingRevisionId: '00000000-0000-4000-8000-000000001009',
    measurementKind: 'outcome',
    period,
    populationId: 'cohort-1',
    unit: 'item',
    cohort: {
      cohortId: 'cohort-1',
      basis: 'cohort_complete',
      closed: true,
      observedUntil: MEASUREMENT_TIME,
      expectedPopulationCount:
        records.length === 0 ? null : String(new Set(records.map((row) => row.outcomeId)).size),
    },
    datumBasis: 'observed',
    provenance: { sourceKind: 'telemetry', syntheticDependency: false },
    supersedesRevisionId: null,
    completeness: { kind: 'complete' },
    records,
  }
}
