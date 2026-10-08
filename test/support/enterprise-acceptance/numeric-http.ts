import { randomUUID } from 'node:crypto'
import { createObservationCrossFixture, crossContext } from '../enterprise-observation-cross'
import { syntheticScenario } from '../application'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { money } from '../../unit/domain/tca/ledger-fixture'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { callRoute, type RouteHandler } from '../http'
import { ORG_ID } from '../platform-db'

/** 실제 migration·typed 저장소·동일 tx UoW·HTTP를 쓰는 합성 fixture. */
export async function createNumericHttpFixture() {
  const f = await createObservationCrossFixture()
  const saved = await f.seedLedger()
  const uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const parsed = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:3182/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error('합성 설정 오류')
  const routes = createEnterpriseTcaRoutes({
    config: parsed.config,
    requestId: randomUUID,
    now: () => 0,
    requestNow: () => crossContext.now,
    log: () => {},
    currentActor: { current: async () => crossContext.actor },
    unitOfWork: uow,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    hasher: f.dependencies.hasher,
    ids: f.dependencies.ids,
    capabilities: enterpriseCapabilities({ tca: true }),
    idempotency: {
      unitOfWork: uow,
      store: new DrizzleIdempotencyStore(f.database.db),
      hasher: f.dependencies.hasher,
    },
  })
  const scenario = (
    outcome: ScenarioInput7['tca']['outcome'] = {
      status: 'unknown',
      reasonCode: 'OUTCOME_UNCONFIRMED',
    },
    ledger = saved.ledger,
    boundary = saved.boundary,
  ): ScenarioInput7 => ({
    ...syntheticScenario(),
    schemaVersion: 7,
    tca: {
      organizationId: ORG_ID,
      dataMode: 'demo',
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: outcome.status === 'calculated' ? f.definition.id : null,
      outcome,
    },
  })
  const outcome = (value: string, cohortComplete = true): ScenarioInput7['tca']['outcome'] => ({
    status: 'calculated',
    quantity: {
      value,
      unit: f.definition.unit,
      populationId: f.definition.populationId!,
      period: f.definition.period,
    },
    definitionRevisionId: f.definition.id,
    cohortComplete,
    measurementKind: 'joint_quality_slo',
    confidence: 'assumed',
  })
  const http = (
    handler: RouteHandler,
    body?: unknown,
    params: Record<string, string> = {},
    key = randomUUID(),
  ) =>
    callRoute(
      handler,
      new Request(
        'https://example.test/api/organizations/' +
          ORG_ID +
          '/enterprise/tca-evaluations?dataMode=demo',
        {
          method: body === undefined ? 'GET' : 'POST',
          headers:
            body === undefined
              ? {}
              : {
                  Origin: 'https://example.test',
                  Authorization: 'Bearer synthetic-acceptance',
                  'Content-Type': 'application/json',
                  'Idempotency-Key': key,
                },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
      ),
      { organizationId: ORG_ID, ...params },
    )
  async function unknownTraining() {
    const old = saved.ledger.lines.find((line) => line.sourceLineKey === 'training')!
    const lineValue = {
      ...old,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: old.id,
      originalAmount: unknownCost('TRAINING_COST_UNCONFIRMED', ['trainingCost']),
    }
    const line = { ...lineValue, payloadHash: computeTcaRevisionHash(lineValue) }
    const ledgerValue = {
      ...saved.ledger,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: saved.ledger.id,
      lines: saved.ledger.lines.map((row) => (row.id === old.id ? line : row)),
    }
    const ledger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(
          { organizationId: ORG_ID, dataMode: 'demo' },
          {
            revision: ledger,
            expectedRevisionId: saved.ledger.id,
            expectedGeneration: 1,
          },
        ))
      )
        throw new Error('훈련비 개정 CAS 실패')
    })
    return ledger
  }
  async function narrowLedger(amounts: readonly string[]) {
    const boundaryValue = {
      ...saved.boundary,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      categoryScope: saved.boundary.categoryScope.map((row) => ({
        ...row,
        status:
          row.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
        reason:
          row.categoryId === 'model_api' ? null : '독립 합성 API 좁은 비용 경계의 명시적 제외',
      })),
      expectedInputs: amounts.map((_, index) => ({
        key: 'attempt-' + index,
        categoryId: 'model_api' as const,
        required: true,
      })),
    }
    const boundary = { ...boundaryValue, payloadHash: computeTcaRevisionHash(boundaryValue) }
    const lines = amounts.map((amount, index) => {
      const raw = {
        ...saved.ledger.lines[0]!,
        id: randomUUID(),
        entityId: randomUUID(),
        revisionNo: 1,
        parentRevisionId: null,
        boundaryRevisionId: boundary.id,
        economicEventId: randomUUID(),
        sourceLineKey: 'attempt-' + index,
        originalAmount: calculatedCost(money(amount)),
        evidence: index === 0 ? saved.ledger.lines[0]!.evidence : [],
      }
      return { ...raw, payloadHash: computeTcaRevisionHash(raw) }
    })
    const raw = {
      ...saved.ledger,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      boundaryRevisionId: boundary.id,
      lines,
    }
    const ledger = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        organizationId: ORG_ID,
        dataMode: 'demo',
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
        createdBy: ledger.createdBy,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(
          { organizationId: ORG_ID, dataMode: 'demo' },
          {
            revision: ledger,
            expectedRevisionId: null,
            expectedGeneration: 0,
          },
        ))
      )
        throw new Error('좁은 원장 저장 실패')
    })
    return { boundary, ledger }
  }
  return {
    ...f,
    observationRoutes: f.routes,
    saved,
    uow,
    routes,
    scenario,
    outcome,
    http,
    unknownTraining,
    narrowLedger,
  }
}
