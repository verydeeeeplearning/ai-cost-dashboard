import { createHash, randomUUID } from 'node:crypto'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import type { LaborMeasurement } from '@/domain/enterprise/measurement-record'
import type {
  MeasurementImport,
  MeasurementDatasetRevision,
} from '@/domain/enterprise/measurement-dataset'
import type { ServiceWorkloadBindingRevision } from '@/domain/enterprise/service-workload-binding'
import {
  enterpriseMeasurementRevisionHash,
  measurementValidationHash,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeServiceWorkloadBindingHash } from '@/infrastructure/persistence/business-service-schema'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  evidenceCapture,
  evidenceBytes,
  evidenceRevision,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import { measurementDefinition } from './enterprise-measurements'
import { operatingPeriod } from './enterprise-operations-fixtures'
import type { createOperatingFixture } from './enterprise-operations'
import { USER_ID } from './platform-db'
/** 실제 저장 adapter에 합성 고정 근거·공수 원문·계산 분류를 넣는다. 고객 자료를 사용하지 않는다. */
export async function seedOperatingSources(f: Awaited<ReturnType<typeof createOperatingFixture>>) {
  const context = { scope: 'organization' as const, ...f.scope },
    now = f.context.now.toISOString()
  const source = fixedEvidenceRevision({ ...evidenceSource, context }),
    capture = fixedEvidenceRevision({ ...evidenceCapture, context }),
    evidence = fixedEvidenceRevision({ ...evidenceRevision, context }),
    state = fixedEvidenceRevision({ ...evidenceAvailable, context })
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: now,
    createdBy: USER_ID,
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: {
      type: 'business_service',
      entityId: f.service.service.id,
      revisionId: f.service.revision.id,
    },
    status: 'exact',
    reviewedAs: 'general_reference',
    differences: [],
    reason: '합성 운영 단계 확인용',
    reviewerId: USER_ID,
    reviewedAt: now,
  })
  await f.unitOfWork.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({ ...evidenceIdentity, context })
    await tx.evidence.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveRightsRevision(context, {
      revision: evidenceRights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    await tx.evidence.insertApplicability(applicability)
  })
  const ref = {
    scope: 'organization' as const,
    ...f.scope,
    dataType: 'telemetry' as const,
    revisionId: evidence.id,
    applicabilityRevisionId: applicability.id,
  }
  const definitionValue = {
    ...measurementDefinition,
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.service.id,
    createdAt: now,
    period: operatingPeriod,
    populationId: 'monthly-inquiries',
    reworkDeadline: now,
  }
  const definition = {
    ...definitionValue,
    payloadHash: enterpriseMeasurementRevisionHash(definitionValue),
  }
  const records: LaborMeasurement[] = ['baseline', 'alternative'].map((phase, index) => ({
    kind: 'labor',
    phase: phase as 'baseline' | 'alternative',
    sourceRecordKey: 'labor-' + index,
    serviceId: f.service.service.id,
    definitionRevisionId: definition.id,
    populationId: 'monthly-inquiries',
    period: operatingPeriod,
    occurredAt: '2026-09-30T00:00:00.000Z',
    roleId: 'operator',
    economicEventId: 'operator-' + phase,
    value: { status: 'known', quantity: index === 0 ? '160000' : '154800', unit: 'person_minute' },
  }))
  const bytes = new TextEncoder().encode(JSON.stringify(records)),
    sourceHash = createHash('sha256').update(bytes).digest('hex'),
    importId = randomUUID(),
    mappingRevisionId = randomUUID()
  const batch: MeasurementImport = {
    ...f.scope,
    id: importId,
    serviceId: f.service.service.id,
    definitionRevisionId: definition.id,
    measurementKind: 'labor',
    sourceHash,
    sourceRevisionId: source.id,
    mappingRevisionId,
    parserVersion: 'enterprise-measurement-json/1',
    capture: {
      mode: 'stored',
      sourceLocation: 'upload:synthetic-labor',
      storageLocation: `measurement-import:${importId}`,
      bodyStored: true,
      rawBytesHash: sourceHash,
      capturedAt: now,
      mimeType: 'application/json',
      encoding: 'utf-8',
      byteLength: bytes.byteLength,
    },
    rights: evidenceRights,
    state: 'preview',
    generation: 0,
    validationHash: null,
    createdAt: now,
    createdBy: USER_ID,
    records,
    errors: [],
    period: operatingPeriod,
    populationId: 'monthly-inquiries',
    unit: 'person_minute',
    cohort: {
      cohortId: 'monthly-inquiries',
      basis: 'period_operational',
      closed: true,
      observedUntil: operatingPeriod.end,
      expectedPopulationCount: '20000',
    },
    datumBasis: 'assumed',
    provenance: { sourceKind: 'telemetry', syntheticDependency: true },
    completeness: { kind: 'complete' },
  }
  const datasetValue: MeasurementDatasetRevision = {
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: now,
    createdBy: USER_ID,
    serviceId: batch.serviceId,
    definitionRevisionId: definition.id,
    sourceImportId: importId,
    sourceHash,
    mappingRevisionId,
    measurementKind: 'labor',
    period: batch.period,
    populationId: batch.populationId,
    unit: batch.unit,
    cohort: batch.cohort,
    datumBasis: batch.datumBasis,
    provenance: batch.provenance,
    supersedesRevisionId: null,
    completeness: batch.completeness,
    records,
  }
  const dataset = { ...datasetValue, payloadHash: enterpriseMeasurementRevisionHash(datasetValue) },
    validationHash = measurementValidationHash(batch)
  await f.unitOfWork.writeSnapshot(async (tx) => {
    await tx.measurements.insertOutcomeDefinition(definition)
    await tx.measurements.previewImport(batch, bytes)
    await tx.measurements.validateImport(f.scope, {
      importId,
      expectedGeneration: 0,
      mappingRevisionId,
      validationHash,
    })
    await tx.measurements.confirmImport(f.scope, {
      revision: dataset,
      expectedImportGeneration: 1,
      validationHash,
      expectedRevisionId: null,
      expectedGeneration: 0,
      currentRights: await tx.evidence.requireCurrentRights(
        context,
        source.id,
        ['read', 'store', 'process'],
        now,
      ),
    })
  })
  const project = await f.project(),
    saved = await f.scenario(project.id)
  const bindingIds: string[] = []
  await f.unitOfWork.writeSnapshot(async (tx) => {
    for (const workload of saved.revision.input.workloads) {
      const projectWorkloadId = randomUUID(),
        id = randomUUID(),
        revisionId = randomUUID(),
        quantity = {
          value: '20000',
          unit: 'item' as const,
          period: operatingPeriod,
          populationId: 'monthly-inquiries',
        }
      await tx.services.registerProjectWorkload({
        ...f.scope,
        projectId: project.id,
        projectWorkloadId,
        scenarioRevisionId: saved.revision.id,
        templateWorkloadId: workload.workloadId,
        quantity,
      })
      await tx.services.insertWorkloadBinding({
        ...f.scope,
        id,
        currentRevisionId: null,
        generation: 0,
        createdAt: now,
        updatedAt: now,
        createdBy: USER_ID,
        archivedAt: null,
        projectId: project.id,
        projectWorkloadId,
        scenarioRevisionId: saved.revision.id,
      })
      const v: ServiceWorkloadBindingRevision = {
        ...f.scope,
        id: revisionId,
        entityId: id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: USER_ID,
        projectId: project.id,
        projectWorkloadId,
        scenarioRevisionId: saved.revision.id,
        templateWorkloadId: workload.workloadId,
        sourceQuantity: quantity,
        splitPolicyRevisionId: null,
        allocations: [
          {
            ...f.scope,
            serviceId: f.service.service.id,
            serviceRevisionId: f.service.revision.id,
            quantity: '20000',
            share: '1',
          },
        ],
        unallocatedQuantity: '0',
        unallocatedShare: '0',
        evidence: [ref],
      }
      await tx.services.saveWorkloadBinding(f.scope, {
        revision: { ...v, payloadHash: computeServiceWorkloadBindingHash(v) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      bindingIds.push(revisionId)
    }
  })
  const run = await f.database.client.query<{ result_hash: string }>(
    'select result_hash from calculation_runs where id=$1',
    [saved.run.id],
  )
  return {
    ref,
    dataset,
    batch,
    source,
    rights: evidenceRights,
    execution: {
      kind: 'calculation_run' as const,
      calculationRunId: saved.run.id,
      scenarioRevisionId: saved.revision.id,
      resultHash: run.rows[0]!.result_hash,
      classificationBindingRevisionIds: bindingIds,
    },
  }
}
