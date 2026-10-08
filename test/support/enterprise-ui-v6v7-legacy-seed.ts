import { randomUUID } from 'node:crypto'
import {
  WorkloadMappings,
  recordWorkloadMappingAudit,
} from '@/application/enterprise/use-cases/workload-mappings'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { mappingSource } from './workload-mapping-fixtures'
import { crossContext, crossScope, type createUiV6V7Fixture } from './enterprise-ui-v6v7-fixture'
import type { seedUiFinal } from './enterprise-ui-final-seed'
import type { LegacyPlanLedgerApiDependencies } from '@/infrastructure/http/routes/enterprise-legacy-plan-ledgers-api'
export async function seedUiLegacy(
  f: Awaited<ReturnType<typeof createUiV6V7Fixture>>,
  deps: LegacyPlanLedgerApiDependencies,
  final: Awaited<ReturnType<typeof seedUiFinal>>,
) {
  const mappingUow = new DrizzleWorkloadMappingUnitOfWork(f.database.db, () =>
      crossContext.now.toISOString(),
    ),
    commands = new WorkloadMappings({
      ...deps,
      unitOfWork: mappingUow,
      audit: recordWorkloadMappingAudit,
    })
  const source = final.workloadSource
  for (const templateWorkloadId of source.templateWorkloadIds)
    await commands.register(crossContext, {
      scope: crossScope,
      fields: {
        projectId: final.projectId,
        scenarioRevisionId: final.scenarioRevisionId,
        expectedScenarioHeadRevisionId: source.scenarioHeadRevisionId!,
        expectedInputHash: source.inputHash,
        templateWorkloadId,
        quantity: mappingSource.quantity,
        assumptionReason: '합성 원래 계획량의 명시적 등록',
      },
    })
  const rows = await f.database.client.query<{ id: string }>(
      "select id from calculation_runs where revision_id=$1 and status='completed'",
      [final.scenarioRevisionId],
    ),
    runId = rows.rows[0]?.id
  if (!runId) throw new Error('원래 source run이 필요합니다.')
  const uow = new DrizzleEnterpriseUnitOfWork(f.database.db),
    fixed = await uow.readSnapshot((tx) =>
      tx.legacyPlanReplay!.read(crossScope, runId, 'selected', crossContext.actor.userId),
    )
  if (!fixed) throw new Error('고정 원천 replay 필요')
  // Native periods stay explicit: each is mapped to the same original test boundary,
  // then exactly one is selected. The producer rejects overlapping selected periods.
  const periods = fixed.replay.nativePeriods.map((p) => ({
    periodId: p.periodId,
    nativeMonths: p.months,
    servicePeriod: { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' },
    cashDate: null,
    mappingPolicy: 'explicit_assumption' as const,
    mappingReason: '원래 합성 계획의 명시적 연간 비용 연결 가정',
  }))
  const raw: CostBoundaryRevision = {
    ...crossScope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: crossContext.now.toISOString(),
    createdBy: crossContext.actor.userId,
    target: {
      type: 'project',
      projectId: final.projectId,
      workloadIds: fixed.source.classifications.map((c) => c.projectWorkloadId),
    },
    period: periods[0]!.servicePeriod,
    reportingCurrency: fixed.replay.calculationCurrency,
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: 'included',
      reason: null,
      ownerRole: 'plan_owner',
    })),
    expectedInputs: [],
  }
  const boundary = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
  await uow.writeSnapshot((tx) => tx.costLedgers.insertBoundaryRevision(boundary))
  return {
    dataMode: 'demo' as const,
    sourceRunId: runId,
    selection: 'selected' as const,
    boundaryRevisionId: boundary.id,
    periods,
    periodIds: [periods[0]!.periodId],
  }
}
