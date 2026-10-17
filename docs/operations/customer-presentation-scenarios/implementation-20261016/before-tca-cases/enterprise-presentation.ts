import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { seedPresentationServices } from '@/infrastructure/enterprise/presentation-service-seed'
import { createProjectHttpFixture, HTTP_NOW } from './project-http'
import { ORG_ID } from './platform-db'

export async function createPresentationFixture() {
  const f = await createProjectHttpFixture()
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
    }),
  }
  const input = {
    organizationId: ORG_ID,
    dataMode: 'demo' as const,
    sessionId: '22222222-2222-4222-8222-222222222222',
    origin: 'http://localhost:3210',
    datasetVersion: dataset.version,
  }
  const prepared = await seedPresentationServices(deps, { ...input, dataset })
  const evidenceDeps = {
    ...deps,
    evidenceUow: unitOfWork,
    evidenceReadUow: unitOfWork,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    clock: { now: () => HTTP_NOW.toISOString() },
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
    deps,
    evidenceDeps,
    observationDeps,
    input: { ...input, services: prepared.services },
  }
}
