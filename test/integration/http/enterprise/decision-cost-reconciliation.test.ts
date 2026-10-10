import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDecisionCostReconciliationRoutes } from '@/infrastructure/http/routes/enterprise-decision-cost-reconciliation-api'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID } from '../../../support/platform-db'
import { callRoute } from '../../../support/http'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { ReadDecisionCostReconciliation } from '@/application/enterprise/use-cases/read-decision-cost-reconciliation'

type Result = Awaited<ReturnType<ReadDecisionCostReconciliation['execute']>>
const period = makeDecisionFact().effectivePeriod,
  at = '2026-10-10T00:00:00.000Z'
describe('현재 고정 원천의 대사 조회 HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>,
    routes: ReturnType<typeof createDecisionCostReconciliationRoutes>
  let serviceId: string, sourceId: string, collector: IngestDecisionFacts, cursor: string | null
  let context: {
    actor: Awaited<ReturnType<typeof f.deps.currentActor.current>>
    requestId: string
    now: Date
  }
  let estimate: DecisionFact, actual: DecisionFact
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ services: true }),
      requestNow: () => new Date(at),
    }
    context = {
      actor: await f.deps.currentActor.current(),
      requestId: randomUUID(),
      now: new Date(at),
    }
    const services = createEnterpriseServiceRoutes(deps)
    const created = await callRoute(
      services.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '상담',
        purpose: '대사 경계 확인',
        ownerRole: '운영',
        consumerScope: '고객',
        effectivePeriod: period,
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const service = created.body as { service: { id: string }; revision: { id: string } }
    serviceId = service.service.id
    sourceId = `synthetic-${randomUUID()}`
    routes = createDecisionCostReconciliationRoutes(deps)
    collector = new IngestDecisionFacts({
      unitOfWork,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => at },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: ['billing'] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('격리 fixture입니다.')
        },
      },
    })
    cursor = null
    estimate = makeDecisionFact({
      sourceId,
      kind: 'billing',
      sourceRecordKey: 'estimate',
      data: {
        economicEventKey: 'same-event',
        usageRecordKey: null,
        amount: '100',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: true,
        paidAt: null,
      },
    })
    actual = makeDecisionFact({
      ...estimate,
      sourceRecordKey: 'actual',
      data: { ...estimate.data, amount: '60', estimated: false },
    } as Partial<DecisionFact>)
    await ingest([estimate, actual])
    await new DecisionFeedMappings({
      unitOfWork,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    }).save(context, {
      scope: { organizationId: ORG_ID, dataMode: 'demo' },
      sourceId,
      serviceKey: estimate.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '명시적 업무 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [{ serviceId, serviceRevisionId: service.revision.id, share: '0.6' }],
          },
        ],
      },
    })
  })
  afterEach(async () => {
    await f.database.close()
  })
  async function ingest(records: readonly DecisionFact[]) {
    const nextCursor = randomUUID()
    await collector.ingestBatch(context, {
      scope: { organizationId: ORG_ID, dataMode: 'demo' },
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope: { organizationId: ORG_ID, dataMode: 'demo' },
        sourceId,
        cursor,
        nextCursor,
        watermark: at,
        dataThrough: at,
        hasMore: false,
        records,
      },
    })
    cursor = nextCursor
  }
  async function read(extra = '') {
    const query = new URLSearchParams({ dataMode: 'demo', ...period })
    return callRoute(
      routes.read,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${serviceId}/cost-reconciliation?${query}${extra}`,
      ),
      { organizationId: ORG_ID, serviceId },
    )
  }
  it('실제 SQL 원천을 읽고 범위 없이160원이나40건을 확정하지 않는다', async () => {
    const response = await read()
    expect(response.status).toBe(200)
    const value = response.body as Result
    expect(value).toMatchObject({ persisted: false, syntheticDependency: true, wholeTca: false })
    expect(value.groups).toHaveLength(1)
    expect(value.groups[0]).toMatchObject({
      ambiguous: true,
      knownAmount: null,
      reasons: ['MISSING_EXPLICIT_COVERAGE', 'EXPLICIT_QUANTITY_COVERAGE_NOT_STORED'],
      remainingEstimateAmount: null,
      replacedEstimateAmount: null,
      confirmedAmount: null,
    })
    expect(value.groups[0]!.rows.map((r) => r.amount).sort()).toEqual(['36', '60'])
    expect(value.sourceAllocations.map((r) => r.sourceAmount).sort()).toEqual(['100', '60'])
    expect((await read()).body).toEqual(response.body)
  })
  it('전체 정정은 현재 조회에만 적용하고 이전 응답을 보존한다', async () => {
    const before = (await read()).body as Result
    const corrected = correctDecisionFact(actual, '2', {
      data: { ...actual.data, amount: '72' },
    } as Partial<DecisionFact>)
    await ingest([corrected])
    const after = (await read()).body as Result
    expect(after.groups[0]!.rows.map((r) => r.amount).sort()).toEqual(['43', '60'])
    expect(after.inputHash).not.toBe(before.inputHash)
    expect(before.groups[0]!.rows.map((r) => r.amount).sort()).toEqual(['36', '60'])
    expect(after.groups[0]!.knownAmount).toBeNull()
  })
  it('중복 query와 원천 금액 주입을 거부한다', async () => {
    expect((await read('&dataMode=demo')).status).toBe(400)
    expect((await read('&amount=60')).status).toBe(400)
  })
  it('credit만 남아도 배부 금액을 유지하고 전체 대사를 확정하지 않는다', async () => {
    const credit = makeDecisionFact({
      ...actual,
      sourceRecordKey: 'credit',
      data: { ...actual.data, chargeType: 'credit', amount: '-5' },
    } as Partial<DecisionFact>)
    await ingest([
      correctDecisionFact(estimate, '2', { operation: 'cancel' }),
      correctDecisionFact(actual, '2', { operation: 'cancel' }),
      credit,
    ])
    const response = await read()
    expect(response.status).toBe(200)
    const value = response.body as Result
    expect(value.groups[0]).toMatchObject({
      adjustmentAmount: '-3',
      knownAmount: null,
      ambiguous: true,
      remainingEstimateAmount: null,
    })
    expect(value.unresolvedInputs).toHaveLength(2)
  })
  it('대문자UUID HTTP와 직접 호출도 같은 서비스 배부를 읽는다', async () => {
    const before = (await read()).body as Result
    const query = new URLSearchParams({ dataMode: 'demo', ...period })
    const response = await callRoute(
      routes.read,
      f.request(
        `/api/organizations/${ORG_ID.toUpperCase()}/enterprise/services/${serviceId.toUpperCase()}/cost-reconciliation?${query}`,
      ),
      { organizationId: ORG_ID.toUpperCase(), serviceId: serviceId.toUpperCase() },
    )
    expect(response.status).toBe(200)
    expect(response.body).toEqual(before)
    const direct = await new ReadDecisionCostReconciliation({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(f.database.db),
      hasher: f.deps.hasher,
    }).execute(context, {
      scope: { organizationId: ORG_ID.toUpperCase(), dataMode: 'demo' },
      serviceId: serviceId.toUpperCase(),
      period,
    })
    expect(direct).toEqual(before)
  })
})
