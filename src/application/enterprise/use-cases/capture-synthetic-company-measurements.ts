import { syntheticQualityPopulationComplete } from '@/domain/enterprise/decision-synthetic-measurement-eligibility'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseMeasurement,
  QualityMeasurement,
  LaborMeasurement,
} from '@/domain/enterprise/measurement-record'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import type { SyntheticCompanySettingsView } from '../dtos/synthetic-company-settings'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import { Observations, type ObservationDependencies } from './observations'
import type { ReadDecisionServiceInputs } from './read-decision-service-inputs'

/** 회사가 명시한 새 cohort/정의/role mapping의 자료만 정상 측정 명령으로 고정합니다. */
export async function captureSyntheticCompanyMeasurements(
  d: ObservationDependencies,
  c: RequestContext,
  settings: SyntheticCompanySettingsView,
  sources: Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>,
  tx: ObservationTransactionalPorts,
) {
  const profile = settings.settings.profile,
    binding = profile.measurementBinding,
    feed = profile.feedBinding
  if (!binding || !feed) return null
  const scope = {
      organizationId: settings.settings.organizationId,
      dataMode: settings.settings.dataMode,
    },
    period = profile.commercial.period
  const uuid = async (key: string) => {
    const h = await d.hasher.sha256Hex(key)
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  const fields = {
    serviceId: profile.serviceId,
    definitionRevisionId: profile.commercial.definitionRevisionId,
    populationId: binding.populationId,
    period,
  }
  const plannedQuality: QualityMeasurement = {
    ...fields,
    sourceRecordKey: `company-planned-quality:${settings.evidenceRevisionId}`,
    occurredAt: period.end,
    kind: 'quality',
    evaluationStage: 'joint_quality_slo',
    populationCount: binding.expectedPopulationCount,
    eligibleCount: binding.expectedPopulationCount,
    missingCount: '0',
    qualityPassedCount: binding.plannedJointPassedCount,
    sloPassedCount: binding.plannedJointPassedCount,
    jointPassedCount: binding.plannedJointPassedCount,
    jointBasis: 'direct_joint',
    sampleMethod: 'full_population',
  }
  const plannedLabor: LaborMeasurement[] =
    binding.roleBindings.length === 1
      ? [
          {
            ...fields,
            sourceRecordKey: `company-planned-review-labor:${settings.evidenceRevisionId}`,
            occurredAt: period.end,
            kind: 'labor',
            phase: 'baseline',
            roleId: binding.roleBindings[0]!.roleId,
            economicEventId: await uuid(`company-review-plan:${settings.evidenceRevisionId}`),
            value: {
              status: 'known',
              quantity: binding.plannedLaborMinutes,
              unit: 'person_minute',
            },
          },
        ]
      : []
  const qualityRows: QualityMeasurement[] = [],
    laborRows: LaborMeasurement[] = []
  let qualitySourceComplete = true
  for (const entry of sources.entries) {
    const fact = entry.fact
    if (
      entry.state !== 'current' ||
      !fact ||
      fact.sourceId !== feed.sourceId ||
      fact.serviceKey !== feed.serviceKey ||
      !['outcome', 'labor'].includes(fact.kind) ||
      canonicalJson(fact.effectivePeriod) !== canonicalJson(period)
    )
      continue
    if (
      !entry.capturedId ||
      !fact.syntheticDependency ||
      fact.sourceKind !== 'synthetic_fixture' ||
      Date.parse(fact.observedAt) > c.now.getTime()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const rowFields = {
      ...fields,
      sourceRecordKey: `fact:${entry.capturedId}:${fact.payloadHash}`,
      occurredAt: fact.observedAt,
    }
    if (
      fact.kind === 'outcome' &&
      fact.data.definitionKey === binding.definitionKey &&
      fact.data.populationId === binding.populationId
    ) {
      qualitySourceComplete &&= syntheticQualityPopulationComplete(
        fact.completeness,
        fact.data,
        binding.expectedPopulationCount,
      )
      qualityRows.push({
        ...rowFields,
        kind: 'quality',
        evaluationStage: 'joint_quality_slo',
        populationCount: fact.data.populationCount,
        eligibleCount: fact.data.eligibleCount,
        missingCount: fact.data.missingCount,
        qualityPassedCount: fact.data.qualityPassedCount,
        sloPassedCount: fact.data.sloPassedCount,
        jointPassedCount: fact.data.jointPassedCount,
        jointBasis: fact.data.jointBasis,
        sampleMethod: fact.data.sampleMethod,
      })
    }
    if (fact.kind === 'labor') {
      const role = binding.roleBindings.find((r) => r.sourceRoleKey === fact.data.roleKey)
      if (role)
        laborRows.push({
          ...rowFields,
          kind: 'labor',
          phase: 'alternative',
          roleId: role.roleId,
          economicEventId: await uuid(`company-labor-fact:${entry.capturedId}:${fact.payloadHash}`),
          value:
            fact.data.minutes === null ||
            fact.data.basis !== 'recorded' ||
            fact.completeness !== 'complete'
              ? { status: 'unknown', reasonCode: 'SOURCE_LABOR_MINUTES_UNKNOWN' }
              : { status: 'known', quantity: fact.data.minutes, unit: 'person_minute' },
        })
    }
  }
  qualityRows.sort((a, b) => a.sourceRecordKey.localeCompare(b.sourceRecordKey))
  laborRows.sort((a, b) => a.sourceRecordKey.localeCompare(b.sourceRecordKey))
  const sourceComplete = sources.sources.some(
    (s) =>
      s.sourceId === feed.sourceId &&
      !s.hasMore &&
      s.dataThrough !== null &&
      Date.parse(s.dataThrough) >= Date.parse(period.end),
  )
  const observation = new Observations(d)
  const capture = async (
    kind: 'quality' | 'labor',
    rows: readonly EnterpriseMeasurement[],
    prior: MeasurementDatasetRevision | null,
    planned: boolean,
    datasetId: string,
  ) => {
    const observedUntil = planned
      ? period.end
      : rows.reduce(
          (last, row) => (Date.parse(row.occurredAt) > Date.parse(last) ? row.occurredAt : last),
          period.start,
        )
    const complete =
      planned ||
      (sourceComplete &&
        rows.length === 1 &&
        (kind === 'quality'
          ? qualitySourceComplete &&
            qualityRows[0]?.sampleMethod === 'full_population' &&
            qualityRows[0].populationCount === binding.expectedPopulationCount &&
            qualityRows[0].eligibleCount === binding.expectedPopulationCount &&
            qualityRows[0].missingCount === '0' &&
            qualityRows[0].jointPassedCount !== null
          : laborRows[0]?.value.status === 'known'))
    const cohort = {
      cohortId: profile.coverage.cohortId,
      basis: 'cohort_complete' as const,
      closed: complete,
      observedUntil,
      expectedPopulationCount: binding.expectedPopulationCount,
    }
    const completeness = complete
      ? { kind: 'complete' as const }
      : {
          kind: 'partial' as const,
          missingScope: 'FIXED_COMPANY_COHORT_NOT_COMPLETE',
          excludedRecordKeys: [],
        }
    if (
      prior &&
      canonicalJson(prior.records) === canonicalJson(rows) &&
      canonicalJson(prior.cohort) === canonicalJson(cohort) &&
      canonicalJson(prior.completeness) === canonicalJson(completeness)
    )
      return prior
    const sourceText = canonicalJson(rows),
      mappingRevisionId = await uuid(
        canonicalJson({
          datasetId,
          sourceText,
          cohort,
          completeness,
          laborScope: binding.laborScope,
        }),
      )
    const preview = await observation.previewMeasurement(
      c,
      {
        scope,
        sourceText,
        sourceLocation: `document:synthetic-company-v3-${kind}:${settings.evidenceRevisionId}`,
        fields: {
          ...fields,
          measurementKind: kind,
          sourceRevisionId: settings.sourceRevisionId,
          mappingRevisionId,
          parserVersion: 'enterprise-measurement-json/1',
          unit: kind === 'labor' ? 'person_minute' : 'item',
          cohort,
          datumBasis: 'assumed',
          provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          completeness,
        },
      },
      tx,
    )
    const checked = await observation.validateMeasurement(
      c,
      {
        scope,
        importId: preview.import.id,
        expectedGeneration: preview.import.generation,
        mappingRevisionId,
      },
      tx,
    )
    if (!checked.validationHash) throw new PlatformError('VALIDATION_BLOCKED')
    const fixed = await observation.confirmMeasurement(
      c,
      {
        scope,
        importId: checked.importId,
        datasetId,
        expectedImportGeneration: checked.generation,
        validationHash: checked.validationHash,
        expectedRevisionId: prior?.id ?? null,
        expectedGeneration: prior?.revisionNo ?? 0,
      },
      tx,
    )
    return fixed.revision
  }
  const pair = async (
    kind: 'quality' | 'labor',
    plannedRows: readonly EnterpriseMeasurement[],
    actualRows: readonly EnterpriseMeasurement[],
  ) => {
    if (!plannedRows.length) return { planned: null, actual: null }
    const datasetId = await uuid(
      canonicalJson({
        purpose: 'company-v3-measurements/1',
        scope,
        ...fields,
        kind,
        cohortId: profile.coverage.cohortId,
      }),
    )
    let current = await tx.measurements.currentDataset(scope, datasetId)
    let planned = current
    for (let i = 0; planned?.parentRevisionId; i++) {
      if (i === 127) throw new PlatformError('INTEGRITY_VIOLATION')
      planned = await tx.measurements.getDatasetRevision(scope, planned.parentRevisionId)
      if (!planned) throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (!planned) {
      planned = await capture(kind, plannedRows, null, true, datasetId)
      current = planned
    }
    if (canonicalJson(planned.records) !== canonicalJson(plannedRows))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const actual = actualRows.length
      ? await capture(kind, actualRows, current, false, datasetId)
      : null
    return { planned: planned.id, actual: actual?.id ?? null }
  }
  const quality = await pair('quality', [plannedQuality], qualityRows),
    labor = await pair('labor', plannedLabor, laborRows)
  return {
    adjustedOutcomeDatasetRevisionId: quality.planned,
    actualOutcomeDatasetRevisionId: quality.actual,
    adjustedLaborDatasetRevisionId: labor.planned,
    actualLaborDatasetRevisionId: labor.actual,
  }
}
