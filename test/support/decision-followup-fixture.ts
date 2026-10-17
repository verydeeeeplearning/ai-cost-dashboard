import { measurementDataset, measurementDefinition, outcomeRow } from './enterprise-measurements'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import type { DecisionExecutionObservation } from '@/domain/enterprise/decision-execution-plan'
export const followupId = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`
export function decisionFollowupFixture() {
  const scope = { organizationId: measurementDefinition.organizationId, dataMode: 'demo' as const }
  const period = { ...measurementDefinition.period, start: '2026-10-16T00:00:00.000Z' }
  const definition = { ...measurementDefinition, ...scope, period }
  const dataset = (id: number, accepted: boolean): MeasurementDatasetRevision => ({
    ...measurementDataset([
      outcomeRow({ sourceRecordKey: 'one', outcomeId: 'one', period }),
      outcomeRow({ sourceRecordKey: 'two', outcomeId: 'two', period, qualityPassed: accepted }),
    ]),
    ...scope,
    id: followupId(id),
    entityId: followupId(id + 100),
    period,
    datumBasis: 'assumed',
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  })
  const baseline = dataset(10, true),
    actual = dataset(11, false)
  const labor = (
    id: number,
    phase: 'baseline' | 'alternative',
    quantity: string,
  ): MeasurementDatasetRevision => ({
    ...dataset(id, true),
    measurementKind: 'labor',
    unit: 'person_minute',
    records: [
      {
        kind: 'labor',
        sourceRecordKey: `labor-${id}`,
        serviceId: definition.serviceId,
        definitionRevisionId: definition.id,
        populationId: definition.populationId,
        period,
        occurredAt: '2026-10-31T00:00:00.000Z',
        phase,
        roleId: 'reviewer',
        economicEventId: `labor-event-${id}`,
        value: { status: 'known', quantity, unit: 'person_minute' },
      },
    ],
  })
  const basis = {
    ...scope,
    serviceId: definition.serviceId,
    period,
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'fixture-cohort-tca',
    populationId: actual.populationId,
    cohortId: actual.cohort.cohortId,
    cohortBasis: actual.cohort.basis,
    definitionRevisionIds: [definition.id],
  }
  const observation: DecisionExecutionObservation = {
    ...scope,
    id: followupId(20),
    entityId: followupId(21),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: '2026-11-01T00:00:00.000Z',
    createdBy: definition.createdBy,
    recordKind: 'execution_observation',
    serviceId: definition.serviceId,
    executionPlanId: followupId(22),
    decisionRecordId: followupId(23),
    occurredAt: period.start,
    outcome: 'partial',
    description: '합성 원천의 부분 적용입니다. 설명문에서 비율을 읽지 않습니다.',
    correctsObservationRevisionId: null,
    syntheticDependency: true,
  }
  return {
    scope,
    basis,
    originalPlan: {
      evaluationRunId: followupId(30),
      fingerprint: 'b'.repeat(64),
      caseRevisionId: followupId(31),
      alternativeRevisionId: followupId(32),
      period: measurementDefinition.period,
      cost: { ...basis, period: measurementDefinition.period, amount: '1000', complete: true },
    },
    execution: {
      observation,
      planRevisionId: followupId(24),
      plannedStart: measurementDefinition.period.start,
      coverage: {
        actualAppliedAt: period.start,
        appliedCount: '60',
        targetCount: '100',
        populationId: actual.populationId,
        cohortId: actual.cohort.cohortId,
        sourceRevisionId: followupId(25),
        sourceHash: 'c'.repeat(64),
      },
      rollbackAt: null,
    },
    adjustedPlanCost: { ...basis, amount: '900', complete: true },
    actualCosts: [
      {
        ...basis,
        amount: '810',
        complete: true,
        economicEventId: 'invoice-one',
        representation: 'invoiced_cost' as const,
      },
    ],
    actualCostObservedAt: '2026-11-01T00:00:00.000Z',
    adjustedOutcome: { dataset: baseline, definition },
    actualOutcome: { dataset: actual, definition },
    adjustedLabor: { dataset: labor(12, 'baseline', '120'), definition },
    actualLabor: { dataset: labor(13, 'alternative', '90'), definition },
    syntheticDependency: true as const,
  }
}
