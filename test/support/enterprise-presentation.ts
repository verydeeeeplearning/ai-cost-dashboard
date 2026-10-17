import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { seedPresentationServices } from '@/infrastructure/enterprise/presentation-service-seed'
import { createProjectHttpFixture, HTTP_NOW } from './project-http'
import { ORG_ID } from './platform-db'
import type { TestDatabase } from './db'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import type { PresentationReviewCase } from '@/infrastructure/enterprise/presentation-review-seed'

export async function createPresentationFixture(
  options: {
    readonly database?: TestDatabase
    readonly initializeIdentity?: boolean
    readonly requestNow?: () => Date
    readonly sessionId?: string
    readonly origin?: string
    readonly services?: PresentationSeedReceipt['services']
    readonly previous?: readonly PresentationReviewCase[]
    readonly organizationId?: string
  } = {},
) {
  const f = await createProjectHttpFixture(undefined, options)
  const dataset = readPresentationDataset()
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const deps = {
    ...f.deps,
    unitOfWork,
    idempotency: { ...f.deps.idempotency, unitOfWork },
    capabilities: enterpriseCapabilities({
      services: true,
      decisions: true,
      decision_evaluations: true,
      resources: true,
      commercial_contracts: true,
      portfolios: true,
      revenue: true,
      measurements: true,
      values: true,
      tca: true,
    }),
  }
  const input = {
    organizationId: (options.organizationId ?? ORG_ID).toLowerCase(),
    dataMode: 'demo' as const,
    sessionId: options.sessionId ?? '22222222-2222-4222-8222-222222222222',
    origin: options.origin ?? 'http://localhost:3210',
    datasetVersion: dataset.version,
  }
  const prepared = options.services
    ? { services: options.services }
    : await seedPresentationServices(deps, { ...input, dataset })
  if (options.services) {
    if (
      options.initializeIdentity !== false ||
      prepared.services.length !== 12 ||
      new Set(prepared.services.map((s) => s.key)).size !== 12
    )
      throw new Error('복원할 업무 참조의 실행 범위가 다릅니다.')
    const reader = new BusinessServices(deps)
    for (const pin of prepared.services) {
      const definition = dataset.services.find((s) => s.key === pin.key)
      const view = await reader.read(
        {
          actor: await deps.currentActor.current(),
          requestId: deps.requestId(),
          now: deps.requestNow(),
        },
        {
          scope: { organizationId: input.organizationId, dataMode: 'demo' },
          serviceId: pin.entityId,
          revisionId: pin.revisionId,
        },
      )
      if (!definition || view.revision.name !== definition.name)
        throw new Error('복원할 업무와 저장한 개정이 다릅니다.')
    }
  }
  const evidenceDeps = {
    ...deps,
    evidenceUow: unitOfWork,
    evidenceReadUow: unitOfWork,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    clock: { now: () => (options.requestNow?.() ?? HTTP_NOW).toISOString() },
    evidenceWriterEnabled: true,
    publicEvidence: new BundledEnterprisePublicEvidenceReader(),
    recordEvidenceAudit: recordAuditEvent,
  }
  const observationUow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
  const observationDeps = {
    ...deps,
    unitOfWork: observationUow,
    idempotency: { ...deps.idempotency, unitOfWork: observationUow },
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
  }
  return {
    ...f,
    dataset,
    platformDeps: f.deps,
    deps,
    evidenceDeps,
    observationDeps,
    tcaDeps: {
      ...deps,
      currentAccess: evidenceDeps.currentAccess,
      createDefaultScenario: new CreateDefaultScenario({
        referenceData: new DbReferenceDataRepository(f.database.db),
      }),
    },
    input: {
      ...input,
      services: prepared.services,
      ...(options.previous ? { previous: options.previous } : {}),
    },
  }
}
