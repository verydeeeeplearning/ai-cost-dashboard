import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionApplicationCoverageFeedEntry } from '@/application/enterprise/dtos/decision-application-coverage'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import type { DecisionFollowupInfrastructureDependencies } from '@/infrastructure/db/decision-followup-ports'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createDecisionFollowupServices } from '@/infrastructure/enterprise/decision-followup-services'
import { createDecisionFollowupRoutes } from '@/infrastructure/http/routes/enterprise-decision-followup-api'
import { createDecisionFollowupExecutionFixture } from './decision-followup-execution-fixture'
import { seedDecisionFollowupCostFixture } from './decision-followup-cost-fixture'
import { seedDecisionFollowupMeasurementFixture } from './decision-followup-measurement-fixture'
import { callRoute } from './http'
import { seedDecisionFollowupRedeploymentFixture } from './decision-followup-redeployment-fixture'

export async function createDecisionFollowupSqlFixture(
  options: {
    redeployment?: boolean
    monitorSamplesEnabled?: boolean
    beforeComparison?: (input: {
      unitOfWork: DrizzleEnterpriseObservationUnitOfWork
      services: ReturnType<typeof createDecisionFollowupServices>
      f: Awaited<ReturnType<typeof createDecisionFollowupExecutionFixture>>
      measurements: Awaited<ReturnType<typeof seedDecisionFollowupMeasurementFixture>>
      costs: Awaited<ReturnType<typeof seedDecisionFollowupCostFixture>>
    }) => Promise<void>
  } = {},
) {
  const f = await createDecisionFollowupExecutionFixture()
  try {
    const c = f.getContext(),
      costs = await seedDecisionFollowupCostFixture(f, c, f.period)
    const measurements = await seedDecisionFollowupMeasurementFixture(
      f,
      c,
      f.period,
      f.rightsSourceRevisionId,
    )
    const redeployment = options.redeployment
      ? await seedDecisionFollowupRedeploymentFixture(f, measurements)
      : null
    const entry: DecisionApplicationCoverageFeedEntry = {
      ...f.scope,
      serviceId: f.serviceId,
      caseId: f.caseId,
      decisionRecordId: f.decision.id,
      executionPlanRevisionId: f.execution.revisionId,
      executionObservationRevisionId: f.observation.id,
      populationId: measurements.populationId,
      cohortId: measurements.cohortId,
      actualAppliedAt: f.actualAppliedAt,
      appliedCount: f.appliedCount,
      targetCount: f.targetCount,
      countUnit: 'configuration',
      sourceFactRevisionId: f.sourceFactRevisionId,
      sourceFactPayloadHash: f.sourceFactPayloadHash,
      sourceId: f.sourceId,
      sourceRecordKey: f.sourceRecordKey,
      sourceRevision: f.sourceRevision,
      rightsSourceRevisionId: f.rightsSourceRevisionId,
      producerEventKey: `execution:${f.fact.payloadHash}`,
      syntheticDependency: true,
    }
    const followupDependencies: DecisionFollowupInfrastructureDependencies = {
      hasher: f.deps.hasher,
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ ...f.deps.capabilities, values: true }),
      decisions: f.decisions,
      monitorSamplesEnabled: options.monitorSamplesEnabled ?? false,
      coverageFeed: {
        get: async (scope, feedId) => {
          assert.deepEqual(scope, f.scope)
          assert.equal(feedId, 'dwi33-support-coverage-v1')
          return entry
        },
      },
    }
    const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(
      f.f.database.db,
      followupDependencies,
    )
    const services = createDecisionFollowupServices(unitOfWork, {
      ...followupDependencies,
      requestNow: () => f.getContext().now,
    })
    const deps = {
      ...f.deps,
      unitOfWork,
      services,
      idempotency: {
        ...f.deps.idempotency,
        unitOfWork,
        store: new DrizzleIdempotencyStore(f.f.database.db),
      },
    }
    const routes = createDecisionFollowupRoutes(deps),
      params = { organizationId: f.scope.organizationId, caseId: f.caseId },
      base = `/api/organizations/${f.scope.organizationId}/enterprise/decision-cases/${f.caseId}`
    const coverageResponse = await callRoute(
      routes.recordCoverage,
      f.f.request(
        base + '/application-coverages/from-feed',
        'POST',
        { dataMode: 'demo', feedId: 'dwi33-support-coverage-v1' },
        randomUUID(),
      ),
      params,
    )
    assert.equal(coverageResponse.status, 201, JSON.stringify(coverageResponse.body))
    const coverage = coverageResponse.body as DecisionApplicationCoverageDocument
    await options.beforeComparison?.({ unitOfWork, services, f, measurements, costs })
    const comparisonBody = {
      ...(redeployment ? { redeploymentPlanRevisionId: redeployment.plan.revision.id } : {}),
      dataMode: 'demo',
      decisionRecordId: f.decision.id,
      evaluationRunId: f.evaluationRunId,
      evaluationFingerprint: f.evaluation.document.fingerprint,
      executionPlanRevisionId: f.execution.revisionId,
      executionObservationRevisionId: f.observation.id,
      applicationCoverageRevisionId: coverage.id,
      adjustedPlanLedgerRevisionId: costs.adjusted.ledger.id,
      actualCostLedgerRevisionId: costs.actual.ledger.id,
      adjustedOutcomeDatasetRevisionId: measurements.adjustedOutcome.id,
      actualOutcomeDatasetRevisionId: measurements.actualOutcome.id,
      adjustedLaborDatasetRevisionId: measurements.adjustedLabor.id,
      actualLaborDatasetRevisionId: measurements.actualLabor.id,
      parentComparisonId: null,
      producerEventKey: 'dwi33-comparison-v1',
    }
    const comparisonResponse = await callRoute(
      routes.createComparison,
      f.f.request(base + '/followup-comparisons', 'POST', comparisonBody, randomUUID()),
      params,
    )
    assert.equal(comparisonResponse.status, 201, JSON.stringify(comparisonResponse.body))
    const comparison = comparisonResponse.body as DecisionFollowupComparisonDocument
    return {
      f,
      unitOfWork,
      services,
      deps,
      routes,
      params,
      base,
      coverage,
      comparison,
      comparisonBody,
      measurements,
      costs,
      redeployment,
      close: f.close,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
