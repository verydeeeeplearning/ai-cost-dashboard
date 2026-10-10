import { randomUUID } from 'node:crypto'
import { createDecisionWorkspaceBrowserFixture } from './decision-workspace-browser-fixture'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import { createDecisionWorkSignalRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-signals-api'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
export async function createWorkSignalFixture(targetKind: 'tca' | 'service' | 'evidence' = 'tca') {
  const f = await createDecisionWorkspaceBrowserFixture(true, {
    planning: targetKind === 'evidence',
  })
  const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(
    f.f.database.db as unknown as PlatformDatabase,
  )
  let now = f.context.now
  const deps = {
    ...f.deps,
    unitOfWork,
    requestNow: () => now,
    ids: { next: randomUUID },
    capabilities: enterpriseCapabilities({ measurements: true, decisions: true }),
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
    idempotency: {
      ...f.deps.idempotency!,
      unitOfWork,
      store: new DrizzleIdempotencyStore(f.f.database.db as unknown as PlatformDatabase),
    },
  }
  const observations = new Observations(deps),
    manager = new ManageDecisionWorkSignals(deps)
  const fixed = await f.unitOfWork.readSnapshot((tx) =>
    tx.evaluations.getWorkflowById(f.bootstrap.scope, f.bootstrap.evaluationRunId),
  )
  const caseRevision = await f.unitOfWork.readSnapshot((tx) =>
    tx.cases.getRevision(f.bootstrap.scope, fixed!.caseRevisionId),
  )
  const target = caseRevision!.targets.find((t) => t.type === 'service')!
  if (target.type !== 'service') throw new Error('service target required')
  const serviceId = target.serviceId
  const targetRevisionId =
    targetKind === 'service'
      ? target.serviceRevisionId
      : targetKind === 'evidence'
        ? f.planning!.privateEvidence.evidence.id
        : fixed!.document.result.inputManifest.tcaInputs[0]!.runId
  const condition = await observations.revise(
    { ...f.context, now },
    {
      scope: f.bootstrap.scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId,
        targetRevisionId,
        condition: { kind: 'deadline', dueAt: new Date(now.getTime() - 1000).toISOString() },
      },
    },
  )
  return {
    ...f,
    evidenceUnitOfWork: f.unitOfWork,
    unitOfWork,
    deps,
    observations,
    manager,
    condition,
    serviceId,
    targetRevisionId,
    routes: createDecisionWorkSignalRoutes(deps),
    observationRoutes: createEnterpriseObservationRoutes(deps),
    setNow: (at: Date) => {
      now = at
    },
    getContext: () => ({ ...f.context, now }),
  }
}
