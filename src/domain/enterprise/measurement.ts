import type { OutcomeDefinitionRevision } from './outcome-definition'
import {
  assertMeasurementDatasetRevision,
  type MeasurementDatasetRevision,
} from './measurement-dataset'
import type { OutcomeMeasurement } from './measurement-record'
export {
  assertEnterpriseMeasurement,
  type OutcomeMeasurement,
  type QualityMeasurement,
  type LaborMeasurement,
  type EnterpriseMeasurement,
} from './measurement-record'

/** 완료·초안·공동 성공을 구분하며 독립 통과율의 곱을 기본값으로 만들지 않습니다. */
export function summarizeOutcomeMeasurements(
  dataset: MeasurementDatasetRevision,
  definition: OutcomeDefinitionRevision,
):
  | {
      readonly status: 'calculated'
      readonly value: string
      readonly measurementKind: OutcomeDefinitionRevision['outcomeKind']
      readonly confidence: 'assumed' | 'observed'
    }
  | { readonly status: 'unknown'; readonly reasonCode: string } {
  assertMeasurementDatasetRevision(dataset, definition)
  if (definition.status !== 'complete')
    return { status: 'unknown', reasonCode: 'DEFINITION_INCOMPLETE' }
  if (dataset.completeness.kind === 'partial')
    return { status: 'unknown', reasonCode: 'PARTIAL_SCOPE' }
  if (
    dataset.cohort.basis === 'cohort_complete' &&
    (!dataset.cohort.closed ||
      Date.parse(dataset.cohort.observedUntil) < Date.parse(definition.reworkDeadline) ||
      dataset.records.some(
        (row) =>
          row.kind === 'outcome' &&
          ['arrived', 'processing', 'pending_review'].includes(row.status),
      ))
  )
    return { status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' }
  const confidence =
    dataset.datumBasis === 'observed' && !dataset.provenance.syntheticDependency
      ? 'observed'
      : 'assumed'
  if (dataset.measurementKind === 'quality') {
    const row = dataset.records[0]
    if (
      row?.kind !== 'quality' ||
      dataset.records.length !== 1 ||
      definition.outcomeKind !== 'joint_quality_slo'
    )
      return { status: 'unknown', reasonCode: 'AGGREGATE_SCOPE_UNKNOWN' }
    if (
      row.jointBasis === 'marginal_only' ||
      (row.jointBasis !== 'direct_joint' && confidence === 'observed')
    )
      return { status: 'unknown', reasonCode: 'JOINT_NOT_OBSERVED' }
    if (row.jointPassedCount === null)
      return { status: 'unknown', reasonCode: 'MEASUREMENT_UNKNOWN' }
    if (
      row.sampleMethod !== 'full_population' ||
      row.populationCount !== row.eligibleCount ||
      row.missingCount !== '0'
    )
      return { status: 'unknown', reasonCode: 'SAMPLE_SCOPE_INCOMPLETE' }
    return {
      status: 'calculated',
      value: row.jointPassedCount,
      measurementKind: definition.outcomeKind,
      confidence,
    }
  }
  if (dataset.measurementKind !== 'outcome')
    return { status: 'unknown', reasonCode: 'OUTCOME_ROWS_REQUIRED' }
  const last = new Map<string, OutcomeMeasurement>()
  for (const row of dataset.records)
    if (row.kind === 'outcome' && (last.get(row.outcomeId)?.attemptNo ?? 0) < row.attemptNo)
      last.set(row.outcomeId, row)
  if (last.size === 0 && dataset.cohort.expectedPopulationCount !== '0')
    return { status: 'unknown', reasonCode: 'EMPTY_SOURCE_UNKNOWN' }
  if (
    dataset.cohort.basis === 'cohort_complete' &&
    (dataset.cohort.expectedPopulationCount === null ||
      dataset.cohort.expectedPopulationCount !== String(last.size))
  )
    return { status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' }
  let accepted = 0
  for (const row of last.values()) {
    if (definition.outcomeKind === 'draft_acceptance') {
      if (row.acceptedDraft === null)
        return { status: 'unknown', reasonCode: 'MEASUREMENT_UNKNOWN' }
      if (row.acceptedDraft) accepted += 1
      continue
    }
    if (row.status !== 'accepted') continue
    if (definition.outcomeKind === 'joint_quality_slo') {
      if (
        row.jointBasis === 'marginal_only' ||
        (row.jointBasis !== 'direct_joint' && confidence === 'observed')
      )
        return { status: 'unknown', reasonCode: 'JOINT_NOT_OBSERVED' }
      if (row.qualityPassed === null || row.sloPassed === null)
        return { status: 'unknown', reasonCode: 'MEASUREMENT_UNKNOWN' }
      if (row.qualityPassed && row.sloPassed) accepted += 1
    } else accepted += 1
  }
  return {
    status: 'calculated',
    value: String(accepted),
    measurementKind: definition.outcomeKind,
    confidence,
  }
}
