import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { randomUUID } from 'node:crypto'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { EnterpriseTcaApiDependencies } from '@/infrastructure/http/routes/enterprise-tca-api'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { crossContext, crossScope } from './enterprise-ui-v6v7-fixture'
import type { seedJ07Billing } from './enterprise-ui-j07-billing'
import { readFixedSharedResourceAllocation } from '@/application/tca/shared-resource-allocation-source'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
/** 기존 정식 migrated memory DB에 생산 engine/UoW로 고정 참조를 만든다. 고객 원문은 사용하지 않는다. */
export async function seedCounterShared(
  deps: EnterpriseTcaApiDependencies,
  base: ScenarioInput7,
  billing: Awaited<ReturnType<typeof seedJ07Billing>>,
  resourcePeriod: CostBoundaryRevision['period'],
) {
  const fixed = await deps.unitOfWork.readSnapshot(async (tx) => ({
    boundary: await tx.costLedgers.getBoundaryRevision(
      crossScope,
      billing.fields.boundaryRevisionId,
    ),
    ledger: await tx.costLedgers.getLedgerRevision(crossScope, billing.fields.planLedgerRevisionId),
  }))
  if (!fixed.boundary || !fixed.ledger) throw new Error('고정 청구 ledger seed 필요')
  const scenario: ScenarioInput7 = {
    ...base,
    tca: {
      ...base.tca,
      boundaryRevisionId: fixed.boundary.id,
      boundaryHash: fixed.boundary.payloadHash,
      ledgerRevisionId: fixed.ledger.id,
      ledgerHash: fixed.ledger.payloadHash,
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
    },
  }
  // 실제 Next 요청 시각보다 미래인 기존 관측 fixture 시각을 새 TC pin에 사용하지 않는다.
  const seedContext = { ...crossContext, now: new Date() }
  const engine = new TcaEvaluations(deps),
    preview = await engine.preview(seedContext, scenario)
  const result = await deps.unitOfWork.writeSnapshot((tx) =>
    engine.freeze(seedContext, { scenario, previewFingerprint: preview.fingerprint }, tx),
  )
  const firstService = await new BusinessServices(deps).create(seedContext, {
    scope: crossScope,
    fields: {
      name: '공유 배부 합성 업무 A',
      purpose: '실제 요청 시각의 공유 배부 준비',
      ownerRole: 'synthetic',
      consumerScope: '합성 조직',
      organizationalUnitId: null,
      effectivePeriod: resourcePeriod,
    },
  })
  const secondService = await new BusinessServices(deps).create(seedContext, {
    scope: crossScope,
    fields: {
      name: '공유 배부 합성 업무 B',
      purpose: '같은 원천의 배부 검증',
      ownerRole: 'synthetic',
      consumerScope: '합성 조직',
      organizationalUnitId: null,
      effectivePeriod: resourcePeriod,
    },
  })
  return {
    firstServiceRevisionId: firstService.revision.id,
    secondServiceRevisionId: secondService.revision.id,
    counterRunId: result.id,
    counterFingerprint: result.document.fingerprint,
    costLineIds: billing.fields.selectedCostLineRevisionIds,
    boundaryId: fixed.boundary.id,
  }
}
/** 브라우저에서 저장한 allocation ID만 받아 읽은 고정 원천으로 호환 경계를 준비한다. 금액·실행 결과를 조작하지 않는다. */
export async function seedSharedBoundary(
  deps: EnterpriseTcaApiDependencies,
  allocationRevisionId: string,
) {
  return deps.unitOfWork.writeSnapshot(async (tx) => {
    const fixed = await readFixedSharedResourceAllocation(tx, crossScope, allocationRevisionId)
    if (!fixed || fixed.pool.kind !== 'gpu') throw new Error('같은 합성 GPU 배부 고정 참조 필요')
    const service = fixed.services.find(
      (s) => s.id === fixed.allocation.recipients[0]!.serviceRevisionId,
    )!
    if (!service) throw new Error('고정 배부의 선택 업무 필요')
    const input: CostBoundaryRevision = {
      ...crossScope,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: new Date().toISOString(),
      createdBy: crossContext.actor.userId,
      target: { type: 'service', serviceId: service.entityId, serviceRevisionId: service.id },
      period: fixed.pool.period,
      reportingCurrency: fixed.pool.currency,
      recognitionBasis: 'period_cost',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'exclude',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: fixed.allocation.id,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: categoryId === 'compute' ? 'included' : 'not_applicable',
        reason: categoryId === 'compute' ? null : '공유 GPU 원천 비용만 선택한 합성 경계',
        ownerRole: 'synthetic-fixture',
      })),
      expectedInputs: [],
    }
    const boundary = { ...input, payloadHash: computeTcaRevisionHash(input) }
    await tx.costLedgers.insertBoundaryRevision(boundary)
    return {
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      allocationRevisionId,
      sourceMode: 'synthetic',
      scope: crossScope,
    }
  })
}
