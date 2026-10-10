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
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { callRoute } from '../../../support/http'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { ReadDecisionCostReconciliation } from '@/application/enterprise/use-cases/read-decision-cost-reconciliation'
import { createDecisionFeedSyncRoutes } from '@/infrastructure/http/routes/enterprise-decision-feed-sync-api'
import { SyntheticDecisionFeedSyncRunner } from '@/infrastructure/enterprise/synthetic-decision-feed-sync-runner'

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
          source: { id: sourceId, connectionId: sourceId, factKinds: ['billing', 'usage'] },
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
  async function addCoverage() {
    const usage = makeDecisionFact({ sourceId, sourceRecordKey: 'covered-usage' })
    const ref = {
      sourceId,
      sourceRecordKey: usage.sourceRecordKey,
      sourceRevision: usage.sourceRevision,
    }
    const coverage = {
      policy: 'uniform_quantity/1' as const,
      populationKey: 'support-requests',
      unit: 'request' as const,
      start: '0',
      end: '100',
      moneyMinorUnit: '1',
      usage: { ...ref, payloadHash: usage.payloadHash },
    }
    if (estimate.kind !== 'billing' || actual.kind !== 'billing')
      throw new Error('청구 fixture가 필요합니다.')
    const planned = correctDecisionFact(estimate, '2', {
      provenanceRefs: [ref],
      data: { ...estimate.data, usageRecordKey: usage.sourceRecordKey, coverage },
    } as Partial<DecisionFact>)
    const confirmed = correctDecisionFact(actual, '2', {
      provenanceRefs: [ref],
      data: {
        ...actual.data,
        amount: '72',
        usageRecordKey: usage.sourceRecordKey,
        coverage: { ...coverage, end: '60' },
      },
    } as Partial<DecisionFact>)
    await ingest([usage, planned, confirmed])
    return { usage, planned, confirmed }
  }
  it('실제 수집·SQL 고정 저장 뒤100건 중60건만 확정하고40건 추정을 유지한다', async () => {
    const oldHash = estimate.payloadHash
    await addCoverage()
    const response = await read()
    expect(response.status).toBe(200)
    const value = response.body as Result
    expect(value).toMatchObject({
      quantityScope: 'source_usage_population',
      amountScope: 'selected_service_allocation',
    })
    expect(value.groups[0]).toMatchObject({
      knownAmount: '67',
      remainingEstimateAmount: '24',
      replacedEstimateAmount: '36',
      confirmedAmount: '43',
      ambiguous: false,
    })
    expect(value.groups[0]!.ranges.map((r) => [r.start, r.end, r.status])).toEqual([
      ['0', '60', 'covered'],
      ['60', '100', 'uncovered'],
    ])
    const stored = await f.database.client.query<{ payload: DecisionFact }>(
      'select payload from enterprise_fact_records where organization_id=$1 and source_id=$2 and source_record_key=$3 and source_revision=$4',
      [ORG_ID, sourceId, estimate.sourceRecordKey, '1'],
    )
    expect(parseDecisionFact(stored.rows[0]!.payload).payloadHash).toBe(oldHash)
    expect(
      stored.rows[0]!.payload.kind === 'billing' &&
        Object.hasOwn(stored.rows[0]!.payload.data, 'coverage'),
    ).toBe(false)
  })
  it('현재 수량 범위의 겹침·정정·credit을 실제 저장 자료로 구분한다', async () => {
    const { confirmed } = await addCoverage()
    if (confirmed.kind !== 'billing') throw new Error('청구 fixture가 필요합니다.')
    const overlap = makeDecisionFact({
      ...confirmed,
      operation: 'upsert',
      supersedes: null,
      sourceRecordKey: 'overlap',
      sourceRevision: '1',
      data: {
        ...confirmed.data,
        amount: '60',
        coverage: { ...confirmed.data.coverage!, start: '40', end: '100' },
      },
    } as Partial<DecisionFact>)
    await ingest([overlap])
    expect(((await read()).body as Result).groups[0]).toMatchObject({
      ambiguous: true,
      knownAmount: null,
    })
    const next = correctDecisionFact(confirmed, '3', {
      data: { ...confirmed.data, amount: '80' },
    } as Partial<DecisionFact>)
    const { coverage: ignored, ...creditData } = confirmed.data
    void ignored
    const credit = makeDecisionFact({
      ...confirmed,
      sourceRecordKey: 'coverage-credit',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: { ...creditData, chargeType: 'credit', amount: '-5' },
    } as Partial<DecisionFact>)
    await ingest([correctDecisionFact(overlap, '2', { operation: 'cancel' }), next, credit])
    expect(((await read()).body as Result).groups[0]).toMatchObject({
      ambiguous: false,
      confirmedAmount: '48',
      remainingEstimateAmount: '24',
      adjustmentAmount: '-3',
      knownAmount: '69',
    })
  })
  it('고정 usage hash가 다르면 대사하지 않는다', async () => {
    const { confirmed } = await addCoverage()
    if (confirmed.kind !== 'billing') throw new Error('청구 fixture가 필요합니다.')
    await ingest([
      correctDecisionFact(confirmed, '3', {
        data: {
          ...confirmed.data,
          coverage: {
            ...confirmed.data.coverage!,
            usage: { ...confirmed.data.coverage!.usage, payloadHash: 'a'.repeat(64) },
          },
        },
      } as Partial<DecisionFact>),
    ])
    expect(((await read()).body as Result).groups[0]).toMatchObject({
      ambiguous: true,
      knownAmount: null,
    })
    const bad = correctDecisionFact(confirmed, '4', {
      supersedes: { sourceRecordKey: confirmed.sourceRecordKey, sourceRevision: '3' },
      data: { ...confirmed.data, coverage: { ...confirmed.data.coverage!, end: '101' } },
    } as Partial<DecisionFact>)
    await ingest([bad])
    expect(((await read()).body as Result).warnings).toContain('COVERAGE_USAGE_UNVERIFIED')
  })
  it('현재 billing·usage 권한이 회수되면 coverage와 파생 금액을 반환하지 않는다', async () => {
    await addCoverage()
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const response = await read()
    expect(response.status).toBe(403)
    expect(JSON.stringify(response.body)).not.toContain('knownAmount')
    expect(JSON.stringify(response.body)).not.toContain('support-requests')
  })
  it('실제 자동 수집HTTP는generator2를 저장하고 그 고정 범위를 대사HTTP가 소비한다', async () => {
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const runner = new SyntheticDecisionFeedSyncRunner({
      unitOfWork,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ services: true }),
      requestNow: () => new Date(at),
      clock: { now: () => at },
      runner,
      writerEnabled: true,
    }
    const sync = createDecisionFeedSyncRoutes(deps)
    const collected = await callRoute(
      sync.syncCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/fact-feeds/sync-runs`, 'POST', {
        dataMode: 'demo',
        through: at,
      }),
      { organizationId: ORG_ID },
    )
    expect(collected.status).toBe(201)
    expect(collected.body).toMatchObject({
      generatorVersion: 'commerce-decision-facts/2',
      state: 'completed',
    })
    const found = await f.database.client.query<{ payload: DecisionFact }>(
      "select payload from enterprise_fact_records where organization_id=$1 and kind='billing' and payload->>'serviceKey'='customer-support' and payload->'data'->>'estimated'='true'",
      [ORG_ID],
    )
    const fixed = parseDecisionFact(found.rows[0]!.payload)
    if (fixed.kind !== 'billing' || !fixed.data.coverage)
      throw new Error('자동 coverage 저장이 필요합니다.')
    const services = createEnterpriseServiceRoutes(deps)
    const created = await callRoute(
      services.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '자동 대사 업무',
        purpose: '자동 범위 소비',
        ownerRole: '운영',
        consumerScope: '고객',
        effectivePeriod: fixed.effectivePeriod,
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const generatedService = created.body as { service: { id: string }; revision: { id: string } }
    await new DecisionFeedMappings({
      unitOfWork,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    }).save(context, {
      scope: { organizationId: ORG_ID, dataMode: 'demo' },
      sourceId: fixed.sourceId,
      serviceKey: fixed.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '자동 고정 usage 범위 연결',
        syntheticDependency: true,
        segments: [
          {
            period: fixed.effectivePeriod,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: generatedService.service.id,
                serviceRevisionId: generatedService.revision.id,
                share: '1',
              },
            ],
          },
        ],
      },
    })
    const query = new URLSearchParams({ dataMode: 'demo', ...fixed.effectivePeriod })
    const response = await callRoute(
      routes.read,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${generatedService.service.id}/cost-reconciliation?${query}`,
      ),
      { organizationId: ORG_ID, serviceId: generatedService.service.id },
    )
    expect(response.status).toBe(200)
    const value = response.body as Result
    expect(value.groups[0]!.ambiguous).toBe(false)
    expect(value.groups[0]!.ranges.map((r) => r.status)).toEqual(['covered', 'uncovered'])
    expect(value.groups[0]!.ranges.at(-1)!.end).toBe(fixed.data.coverage.end)
    expect(value.groups[0]!.knownAmount).not.toBeNull()
    expect(value.warnings).not.toContain('EXPLICIT_QUANTITY_COVERAGE_NOT_STORED')
    const advanced = await callRoute(
      sync.syncCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/fact-feeds/sync-runs`, 'POST', {
        dataMode: 'demo',
        through: '2026-10-16T00:00:00.000Z',
      }),
      { organizationId: ORG_ID },
    )
    expect(advanced.status).toBe(201)
    const refreshed = await callRoute(
      routes.read,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${generatedService.service.id}/cost-reconciliation?${query}`,
      ),
      { organizationId: ORG_ID, serviceId: generatedService.service.id },
    )
    expect(refreshed.status).toBe(200)
    const next = refreshed.body as Result
    expect(next.groups[0]!.ambiguous).toBe(false)
    expect(next.inputHash).not.toBe(value.inputHash)
    expect(next.sourceAllocations.map((r) => r.mapping)).toEqual(
      value.sourceAllocations.map((r) => r.mapping),
    )
    expect(next.groups[0]!.remainingEstimateAmount).toBe(value.groups[0]!.remainingEstimateAmount)
    expect(next.groups[0]!.confirmedAmount).not.toBe(value.groups[0]!.confirmedAmount)
  })
  it('저장된generator1 명령은새runner에서도 같은payload와hash를 재생한다', async () => {
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const runner = new SyntheticDecisionFeedSyncRunner({
      unitOfWork,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const legacyRunner = {
      configuration: { ...runner.configuration, generatorVersion: 'commerce-decision-facts/1' },
      run: runner.run.bind(runner),
      read: runner.read.bind(runner),
    }
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      requestNow: () => new Date(at),
      clock: { now: () => at },
      runner: legacyRunner,
      writerEnabled: true,
    }
    const key = randomUUID(),
      request = () =>
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/fact-feeds/sync-runs`,
          'POST',
          { dataMode: 'demo', through: at },
          key,
        )
    const original = await callRoute(createDecisionFeedSyncRoutes(deps).syncCreate, request(), {
      organizationId: ORG_ID,
    })
    expect(original.status).toBe(201)
    expect(original.body).toMatchObject({
      generatorVersion: 'commerce-decision-facts/1',
      state: 'completed',
    })
    const stored = await f.database.client.query<{ payload: DecisionFact }>(
      "select payload from enterprise_fact_records where organization_id=$1 and kind='billing' and payload->>'serviceKey'='customer-support' order by source_record_key,source_revision",
      [ORG_ID],
    )
    expect(stored.rows.length).toBeGreaterThan(0)
    for (const r of stored.rows) {
      expect(parseDecisionFact(r.payload)).toEqual(r.payload)
      expect(r.payload.kind === 'billing' && Object.hasOwn(r.payload.data, 'coverage')).toBe(false)
    }
    const replay = await callRoute(
      createDecisionFeedSyncRoutes({ ...deps, runner }).syncCreate,
      request(),
      { organizationId: ORG_ID },
    )
    expect(replay.status).toBe(200)
    expect(replay.body).toEqual(original.body)
    expect(
      (
        await f.database.client.query(
          "select payload from enterprise_fact_records where organization_id=$1 and kind='billing' and payload->>'serviceKey'='customer-support' order by source_record_key,source_revision",
          [ORG_ID],
        )
      ).rows,
    ).toEqual(stored.rows)
  })
})
