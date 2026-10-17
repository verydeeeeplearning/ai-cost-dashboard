import { randomUUID } from 'node:crypto'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import { ServiceOutcomes } from '@/application/enterprise/use-cases/service-outcomes'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { createWorkSignalFixture } from './decision-work-signal-store'
import { measurementDefinition } from './enterprise-measurements'

/** 합성 품질·공수 원문을 기존 preview/validate/confirm 명령으로 고정합니다. */
export async function seedDecisionFollowupMeasurementFixture(
  f: Awaited<ReturnType<typeof createWorkSignalFixture>>,
  c: RequestContext,
  period: EnterprisePeriod,
  rightsSourceRevisionId: string,
) {
  const scope = f.bootstrap.scope,
    populationId = 'dwi33-support-100',
    cohortId = 'dwi33-execution-cohort'
  const {
    id: _id,
    entityId: _entity,
    serviceId: _service,
    organizationId: _org,
    dataMode: _mode,
    revisionNo: _revision,
    parentRevisionId: _parent,
    schemaVersion: _version,
    payloadHash: _hash,
    createdAt: _time,
    createdBy: _actor,
    ...definitionFields
  } = measurementDefinition
  const definition = await new ServiceOutcomes({
    ...f.deps,
    unitOfWork: f.evidenceUnitOfWork,
    capabilities: enterpriseCapabilities({ services: true }),
  }).save(c, {
    scope,
    serviceId: f.serviceId,
    parentRevisionId: null,
    kind: 'outcome_definition',
    fields: { ...definitionFields, period, populationId, reworkDeadline: period.end },
  })
  if (!('outcomeKind' in definition)) throw new Error('성과 정의가 필요합니다.')
  const observations = new Observations(f.deps)
  const previous = new Map<'quality' | 'labor', MeasurementDatasetRevision>()
  const rowBasis = {
    serviceId: f.serviceId,
    definitionRevisionId: definition.id,
    populationId,
    period,
    occurredAt: period.start,
  }
  const save = async (
    kind: 'quality' | 'labor',
    key: string,
    rows: readonly EnterpriseMeasurement[],
  ) => {
    const fields = {
      serviceId: f.serviceId,
      definitionRevisionId: definition.id,
      measurementKind: kind,
      sourceRevisionId: rightsSourceRevisionId,
      mappingRevisionId: randomUUID(),
      parserVersion: 'enterprise-measurement-json/1' as const,
      period,
      populationId,
      unit: kind === 'labor' ? ('person_minute' as const) : definition.unit,
      cohort: {
        cohortId,
        basis: 'cohort_complete' as const,
        closed: true,
        observedUntil: period.end,
        expectedPopulationCount: '100',
      },
      datumBasis: 'assumed' as const,
      provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
      completeness: { kind: 'complete' as const },
    }
    const preview = await observations.previewMeasurement(c, {
      scope,
      fields,
      sourceText: JSON.stringify(rows),
      sourceLocation: `synthetic:dwi33:${key}`,
    })
    const checked = await observations.validateMeasurement(c, {
      scope,
      importId: preview.import.id,
      expectedGeneration: preview.import.generation,
      mappingRevisionId: fields.mappingRevisionId,
    })
    const prior = previous.get(kind)
    const fixed = await observations.confirmMeasurement(c, {
      scope,
      importId: preview.import.id,
      expectedImportGeneration: checked.generation,
      validationHash: checked.validationHash,
      datasetId: prior?.entityId,
      expectedRevisionId: prior?.id ?? null,
      expectedGeneration: prior?.revisionNo ?? 0,
    })
    previous.set(kind, fixed.revision)
    return fixed.revision
  }
  const quality = (key: string, joint: string): EnterpriseMeasurement => ({
    ...rowBasis,
    kind: 'quality',
    evaluationStage: 'joint_quality_slo',
    sourceRecordKey: key,
    populationCount: '100',
    eligibleCount: '100',
    missingCount: '0',
    qualityPassedCount: joint,
    sloPassedCount: joint,
    jointPassedCount: joint,
    jointBasis: 'direct_joint',
    sampleMethod: 'full_population',
  })
  const labor = (phase: 'baseline' | 'alternative', amount: string): EnterpriseMeasurement => ({
    ...rowBasis,
    kind: 'labor',
    sourceRecordKey: `labor-${phase}`,
    phase,
    roleId: 'support-operator',
    economicEventId: 'dwi33-support-work-100',
    value: { status: 'known', quantity: amount, unit: 'person_minute' },
  })
  const adjustedOutcome = await save('quality', 'adjusted-quality', [
    quality('adjusted-quality', '80'),
  ])
  const actualOutcome = await save('quality', 'actual-quality', [quality('actual-quality', '70')])
  const adjustedLabor = await save('labor', 'adjusted-labor', [labor('baseline', '12000')])
  const actualLabor = await save('labor', 'actual-labor', [labor('alternative', '9000')])
  return {
    definition,
    populationId,
    cohortId,
    adjustedOutcome,
    actualOutcome,
    adjustedLabor,
    actualLabor,
  }
}
