import { randomUUID } from 'node:crypto'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { BusinessServiceViewDto } from '@/application/enterprise/dtos/services'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
/** 같은 청구 서비스의 원천과 합성 초안만 준비한다. 실적·가치·평가는 UI에서 새로 저장한다. */
export async function seedJ07Observations(
  database: { db: PlatformDatabase },
  inputContext: RequestContext,
  service: BusinessServiceViewDto,
  definition: OutcomeDefinitionRevision,
): Promise<NonNullable<ServerWorkspaceBootstrap['billingObservation']>> {
  const context = { ...inputContext, now: new Date() },
    scope = { organizationId: service.service.organizationId, dataMode: 'demo' as const },
    now = context.now.toISOString(),
    unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(database.db),
    hasher = new Sha256Hasher(),
    evidenceContext = { ...scope, scope: 'organization' as const },
    deps = { uow: unitOfWork, clock: { now: () => now }, hasher, ids: { next: randomUUID } }
  const source = await unitOfWork.run(async (tx) => {
    const location = 'document:ui-j07-same-service-synthetic',
      bytes = new TextEncoder().encode(
        'Explicit same-service synthetic labor, quality and value assumptions',
      ),
      rawBytesHash = await hasher.sha256HexOfBytes(bytes)
    const { source } = await new ReviseEnterpriseEvidence(deps).execute(
      context.actor,
      evidenceContext,
      {
        sourceId: null,
        expected: { revisionId: null, generation: 0 },
        correction: null,
        fields: {
          sourceKind: 'synthetic_fixture',
          publisher: 'Local J07 same-service fixture',
          sourceLocation: location,
          accessMethod: 'upload',
          sourceUnit: 'item',
          sourceSchemaVersion: 'enterprise-measurement-json/1',
          catalogSourceId: null,
        },
      },
      tx,
    )
    const rights = await new ReviewEnterpriseSourceRights(deps).execute(
      context.actor,
      evidenceContext,
      source.id,
      {
        evidenceLocation: 'document:synthetic-only-policy',
        permissions: {
          read: 'allowed',
          store: 'allowed',
          process: 'allowed',
          internal_report: 'allowed',
          external_report: 'denied',
          redistribute: 'denied',
        },
        validFrom: '1970-01-01T00:00:00.000Z',
        validUntil: null,
        attribution: 'Synthetic fixture; no customer data',
        restrictions: ['SYNTHETIC_ONLY'],
      },
      { revisionId: null, generation: 0 },
      tx,
    )
    await new ChangeEnterpriseEvidenceState(deps).execute(
      context.actor,
      evidenceContext,
      source.id,
      { state: 'available', reasonCode: 'SYNTHETIC_ONLY' },
      { revisionId: null, generation: 0 },
      tx,
    )
    const { evidence } = await new RecordEnterpriseEvidence(deps).execute(
      context.actor,
      evidenceContext,
      {
        sourceRevisionId: source.id,
        rightsRevisionId: rights.id,
        capture: {
          mode: 'stored',
          sourceLocation: location,
          storageLocation: `native:${rawBytesHash}`,
          bodyStored: true,
          rawBytesHash,
          capturedAt: now,
          mimeType: 'text/plain',
          encoding: 'utf-8',
          byteLength: bytes.length,
        },
        storage: { kind: 'native' },
        fields: {
          obtainedBy: 'estimated',
          method: 'Explicit same-service synthetic fixture',
          population: 'Synthetic only',
          measurementBoundary: 'No actual customer observation or savings',
          originalUnit: 'item',
          completeness: 'complete',
          missingScope: null,
          referenceRevisionId: null,
          syntheticDependency: true,
        },
      },
      bytes,
      tx,
    )
    await new RecordEnterpriseApplicability(deps).execute(
      context.actor,
      evidenceContext,
      {
        evidenceContext,
        evidenceRevisionId: evidence.id,
        target: {
          type: 'business_service',
          entityId: service.service.id,
          revisionId: service.revision.id,
        },
        status: 'exact',
        reviewedAs: 'general_reference',
        differences: ['SYNTHETIC_ONLY'],
        reason: 'Explicit binding to this billing service revision',
      },
      tx,
    )
    return { source, evidence }
  })
  const common = {
    serviceId: service.service.id,
    definitionRevisionId: definition.id,
    populationId: definition.populationId!,
    period: definition.period,
    occurredAt: definition.period.start,
  }
  const outcome: EnterpriseMeasurement[] = [
    {
      ...common,
      kind: 'outcome',
      evaluationStage: 'joint_quality_slo',
      sourceRecordKey: 'billing-outcome-1',
      outcomeId: 'billing-ticket-1',
      attemptNo: 1,
      status: 'accepted',
      qualityPassed: true,
      sloPassed: true,
      jointBasis: 'direct_joint',
      acceptedDraft: false,
    },
  ]
  const labor: EnterpriseMeasurement[] = [
    {
      ...common,
      kind: 'labor',
      sourceRecordKey: 'billing-labor-baseline',
      phase: 'baseline',
      roleId: 'operator',
      economicEventId: 'billing-labor-baseline',
      value: { status: 'known', quantity: '240', unit: 'person_minute' },
    },
    {
      ...common,
      kind: 'labor',
      sourceRecordKey: 'billing-labor-alternative',
      phase: 'alternative',
      roleId: 'operator',
      economicEventId: 'billing-labor-alternative',
      value: { status: 'known', quantity: '100', unit: 'person_minute' },
    },
  ]
  const quality: EnterpriseMeasurement[] = [
    {
      ...common,
      kind: 'quality',
      evaluationStage: 'joint_quality_slo',
      sourceRecordKey: 'billing-quality-1',
      populationCount: '100',
      eligibleCount: '100',
      missingCount: '0',
      qualityPassedCount: '90',
      sloPassedCount: '90',
      jointPassedCount: '80',
      jointBasis: 'assumed_joint',
      sampleMethod: 'full_population',
    },
  ]
  return {
    definition,
    measurement: {
      fields: {
        serviceId: service.service.id,
        definitionRevisionId: definition.id,
        measurementKind: 'outcome',
        sourceRevisionId: source.source.id,
        mappingRevisionId: randomUUID(),
        parserVersion: 'enterprise-measurement-json/1',
        period: definition.period,
        populationId: definition.populationId!,
        unit: definition.unit,
        cohort: {
          cohortId: 'billing-operational-synthetic',
          basis: 'period_operational',
          closed: false,
          observedUntil: now,
          expectedPopulationCount: null,
        },
        datumBasis: 'assumed',
        provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
        completeness: { kind: 'complete' },
      },
      sourceText: JSON.stringify(outcome),
      sourceLocation: source.source.sourceLocation,
    },
    examples: {
      outcome: JSON.stringify(outcome, null, 2),
      labor: JSON.stringify(labor, null, 2),
      quality: JSON.stringify(quality, null, 2),
    },
    valueFields: {
      recordKind: 'value_claim',
      serviceId: service.service.id,
      period: definition.period,
      currency: 'USD',
      recognitionBasis: 'period_cost',
      scopeKey: 'tca',
      kind: 'cash_saving',
      amount: '40',
      effectKey: 'billing-synthetic-value',
      duplicateResolution: 'representative',
      state: 'draft',
      evidenceRevisionIds: [source.evidence.id],
      adjustments: [],
      syntheticDependency: true,
    },
  }
}
