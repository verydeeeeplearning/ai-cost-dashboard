import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleDecisionFactRepository } from '@/infrastructure/db/repositories/decision-fact-repository'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { DECISION_FACT_KINDS, type DecisionFact } from '@/domain/enterprise/decision-fact'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { SECOND_ORG_ID } from '../../../support/platform-db'
import type { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import type { ReadDecisionServiceCosts } from '@/application/enterprise/use-cases/read-decision-service-costs'
import { callRoute } from '../../../support/http'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { syntheticScenario } from '../../../support/application'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
type Snapshot = Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>
type Costs = Awaited<ReturnType<ReadDecisionServiceCosts['execute']>>
describe('서비스 문맥에서 원천 입력 자동 조립 HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  let service: { service: { id: string }; revision: { id: string } }
  let context: {
    actor: Awaited<ReturnType<typeof f.deps.currentActor.current>>
    requestId: string
    now: Date
  }
  let mappings: DecisionFeedMappings, collector: IngestDecisionFacts
  let sourceId: string, bill: DecisionFact, cursor: string | null
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
    context = {
      actor: await f.deps.currentActor.current(),
      requestId: randomUUID(),
      now: new Date(at),
    }
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    }
    routes = createEnterpriseServiceRoutes(deps)
    const created = await callRoute(
      routes.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '상담',
        purpose: '입력 자동 연결',
        ownerRole: '운영',
        consumerScope: '고객',
        effectivePeriod: { ...period, start: '2026-08-01T00:00:00.000Z' },
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    service = created.body as typeof service
    sourceId = `synthetic-${randomUUID()}`
    cursor = null
    collector = new IngestDecisionFacts({
      unitOfWork: uow,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => at },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: [...DECISION_FACT_KINDS] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('격리 push fixture입니다.')
        },
      },
    })
    bill = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'bill-1',
      kind: 'billing',
      data: {
        economicEventKey: 'bill-1',
        usageRecordKey: null,
        amount: '100',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    })
    await ingest([bill])
    mappings = new DecisionFeedMappings({
      unitOfWork: uow,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '자동 업무 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.6',
              },
            ],
          },
        ],
      },
    })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f.database.close()
  })
  async function ingest(records: readonly DecisionFact[], hasMore = false) {
    const next = randomUUID()
    const receipt = await collector.ingestBatch(context, {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor,
        nextCursor: next,
        watermark: at,
        dataThrough: at,
        hasMore,
        records,
      },
    })
    expect(receipt.receipt.status).toBe('applied')
    cursor = next
    return receipt
  }
  function request(overrides: Record<string, string> = {}) {
    const query = new URLSearchParams({ dataMode: 'demo', ...period, ...overrides })
    return f.request(
      `/api/organizations/${ORG_ID}/enterprise/services/${service.service.id}/decision-inputs?${query}`,
    )
  }
  const params = () => ({ organizationId: ORG_ID, serviceId: service.service.id })
  async function read() {
    const response = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(response.status).toBe(200)
    return response.body as Snapshot
  }
  async function readCosts(overrides: Record<string, string> = {}) {
    const response = await callRoute(routes.serviceDecisionCosts, request(overrides), params())
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    return response.body as Costs
  }
  async function withUsage(unit: 'request' | 'token' | 'gpu_hour' = 'request') {
    const usage = makeDecisionFact({
      sourceId,
      data: {
        providerKey: 'synthetic',
        modelKey: 'synthetic',
        quantity: '100',
        unit,
        inputTokens: null,
        outputTokens: null,
        cachedTokens: null,
      },
    })
    bill = correctDecisionFact(bill, '2', {
      data: { ...bill.data, usageRecordKey: usage.sourceRecordKey },
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
      ],
    } as Partial<DecisionFact>)
    await ingest([usage, bill])
    return usage
  }
  async function saveCosts(
    inputHash: string,
    key = randomUUID(),
    selection: { currency?: string; recognitionBasis?: 'nominal_cash' | 'period_cost' } = {},
  ) {
    return callRoute(
      routes.serviceDecisionCostsSave,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${service.service.id}/decision-costs`,
        'POST',
        {
          dataMode: 'demo',
          ...period,
          expectedInputHash: inputHash,
          ...selection,
        },
        key,
      ),
      params(),
    )
  }
  it('자동 비용 원장을 저장하고 같은 명령을 재현하며 실제 저장 TCA로 계산한다', async () => {
    await withUsage()
    const input = await readCosts(),
      key = randomUUID()
    const saved = await saveCosts(input.inputHash, key)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const record = saved.body as {
      ledgerId: string
      ledgerRevisionId: string
      ledgerHash: string
      boundaryRevisionId: string
      boundaryHash: string
    }
    expect((await saveCosts(input.inputHash, key)).body).toEqual(saved.body)
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(scope, record.ledgerRevisionId),
    )
    expect(ledger?.lines[0]).toMatchObject({
      schemaVersion: 3,
      sourceDecisionFact: { fact: { sourceRecordKey: 'bill-1', sourceRevision: '2' } },
    })
    const evaluate = new TcaEvaluations({
      unitOfWork: uow,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
      currentAccess: {
        requireReadAccess: (args) =>
          uow.readSnapshot((tx) => tx.currentAccess.requireReadAccess(args)),
      },
    })
    const scenario: ScenarioInput7 = {
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...scope,
        boundaryRevisionId: record.boundaryRevisionId,
        boundaryHash: record.boundaryHash,
        ledgerRevisionId: record.ledgerRevisionId,
        ledgerHash: record.ledgerHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      },
    }
    const preview = await evaluate.preview(context, scenario)
    expect(preview.result.total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '60' },
    })
    const frozen = await uow.writeSnapshot((tx) =>
      evaluate.freeze(context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    expect((await evaluate.read(context, scope, frozen.id)).document?.fingerprint).toBe(
      preview.fingerprint,
    )
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, amount: '120' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    expect((await saveCosts(input.inputHash, key)).body).toEqual(saved.body)
    expect((await saveCosts(input.inputHash)).status).toBe(409)
    expect((await evaluate.read(context, scope, frozen.id)).document?.result.total).toEqual(
      preview.result.total,
    )
    const next = await readCosts()
    const changed = await saveCosts(next.inputHash)
    expect(changed.status).toBe(201)
    expect(changed.body).not.toEqual(saved.body)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect((await evaluate.read(context, scope, frozen.id)).document).toBeNull()
    expect((await saveCosts(input.inputHash, key)).status).toBe(403)
  })
  it('다시 해시한 원금·경제 사건 위조를 고정 fact와 배부로 거부한다', async () => {
    await withUsage()
    const input = await readCosts()
    const saved = await saveCosts(input.inputHash)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(
        scope,
        (saved.body as { ledgerRevisionId: string }).ledgerRevisionId,
      ),
    )
    const line = ledger!.lines[0]!
    for (const patch of [
      { originalAmount: calculatedCost(Money.of(Decimal.parse('999'), 'KRW')) },
      { economicEventId: randomUUID() },
      { categoryId: 'compute' as const },
      { evidenceLevel: 'reported' as const },
      { sourceLineKey: 'decision-fact:forged' },
    ]) {
      const value = { ...line, ...patch }
      const forged = { ...value, payloadHash: computeTcaRevisionHash(value) }
      await expect(
        uow.writeSnapshot((tx) => tx.costLedgers.insertCostLineRevision(forged)),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(
        f.database.client.query(
          'select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5::timestamptz)',
          [forged.boundaryRevisionId, ORG_ID, 'demo', JSON.stringify(forged), at],
        ),
      ).rejects.toThrow()
    }
  })
  it('원장 저장의 감사가 실패하면 비용 행과 head도 롤백한다', async () => {
    await withUsage()
    const input = await readCosts()
    const before = await f.database.client.query('select count(*)::int as count from tca_ledgers')
    vi.spyOn(DrizzleAuditLog.prototype, 'append').mockRejectedValueOnce(
      new Error('fixture audit failure'),
    )
    const failed = await saveCosts(input.inputHash)
    expect(failed.status).toBe(500)
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_ledgers')).rows,
    ).toEqual(before.rows)
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_cost_line_revisions'))
        .rows[0],
    ).toMatchObject({ count: 0 })
  })
  it('분류할 수 있는 원천이 없으면 빈 원장을 실제 계산으로 저장하지 않는다', async () => {
    const preview = await readCosts()
    const rejected = await saveCosts(preview.inputHash)
    expect(rejected.status).toBe(409)
    expect(rejected.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_ledgers')).rows[0],
    ).toMatchObject({ count: 0 })
  })
  it('누락 근거의 미확인을 지우거나 부모 사슬을 줄여 저장할 수 없다', async () => {
    await withUsage()
    bill = correctDecisionFact(bill, '3', {
      provenanceRefs: [
        ...bill.provenanceRefs,
        { sourceId, sourceRecordKey: 'missing-contract', sourceRevision: '1' },
      ],
    })
    await ingest([bill])
    const preview = await readCosts()
    const saved = await saveCosts(preview.inputHash)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(
        scope,
        (saved.body as { ledgerRevisionId: string }).ledgerRevisionId,
      ),
    )
    const line = ledger!.lines[0]!
    const promoted = {
      ...line,
      sourceDecisionFact: { ...line.sourceDecisionFact!, limitations: [] },
      originalAmount: calculatedCost(Money.of(Decimal.parse('60'), 'KRW')),
    }
    const truncated = {
      ...line,
      sourceDecisionFact: {
        ...line.sourceDecisionFact!,
        history: line.sourceDecisionFact!.history.slice(-1),
      },
    }
    const future = { ...line, createdAt: '2026-10-09T00:00:00.000Z' }
    for (const value of [promoted, truncated, future]) {
      const forged = { ...value, payloadHash: computeTcaRevisionHash(value) }
      await expect(
        uow.writeSnapshot((tx) => tx.costLedgers.insertCostLineRevision(forged)),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    }
    await expect(
      f.database.client.query(
        'select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5::timestamptz)',
        [line.boundaryRevisionId, ORG_ID, 'demo', JSON.stringify(promoted), at],
      ),
    ).rejects.toThrow()
  })
  it('1원 음수 credit의 잔여 배부를 SQL 저장에서도 보존한다', async () => {
    await withUsage()
    const mapping = await uow.readSnapshot((tx) =>
      tx.feedMappings!.current(scope, sourceId, bill.serviceKey),
    )
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: mapping!.id,
      expectedGeneration: mapping!.revisionNo,
      fields: {
        reason: '동률 잔여 배부',
        syntheticDependency: true,
        segments: [
          {
            ...mapping!.segments[0]!,
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.5',
              },
            ],
          },
        ],
      },
    })
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, amount: '-1', chargeType: 'credit' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    const preview = await readCosts()
    expect(preview.total).toMatchObject({ knownPartial: { amount: '-1' } })
    expect((await saveCosts(preview.inputHash)).status).toBe(201)
  })
  it('서비스 제공 기간이 달라도 조회 기간에 지급된 현금을 포함한다', async () => {
    const older = { ...period, start: '2026-08-01T00:00:00.000Z', end: '2026-09-01T00:00:00.000Z' }
    const usage = makeDecisionFact({ sourceId, effectivePeriod: older })
    bill = correctDecisionFact(bill, '2', {
      effectivePeriod: older,
      data: {
        ...bill.data,
        usageRecordKey: usage.sourceRecordKey,
        recognitionBasis: 'cash',
        paidAt: '2026-09-15T00:00:00.000Z',
      },
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
      ],
    } as Partial<DecisionFact>)
    await ingest([usage, bill])
    const current = await uow.readSnapshot((tx) =>
      tx.feedMappings!.current(scope, sourceId, bill.serviceKey),
    )
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: current!.id,
      expectedGeneration: current!.revisionNo,
      fields: {
        reason: '제공 월 배부 정책',
        syntheticDependency: true,
        segments: [
          {
            period: { ...period, start: older.start },
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.6',
              },
            ],
          },
        ],
      },
    })
    const result = await readCosts({ recognitionBasis: 'nominal_cash' })
    expect(result.total).toMatchObject({ knownPartial: { amount: '60' } })
    expect(
      (await saveCosts(result.inputHash, randomUUID(), { recognitionBasis: 'nominal_cash' }))
        .status,
    ).toBe(201)
  })
  it('충돌 사건만 제외하고 독립적인 정상 사건의 부분합을 보존한다', async () => {
    await withUsage()
    const bad = makeDecisionFact({
      ...bill,
      sourceRecordKey: 'other-bill',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: { ...bill.data, economicEventKey: 'other-event', amount: '50' },
    } as Partial<DecisionFact>)
    const alias = makeDecisionFact({
      ...bad,
      sourceRecordKey: 'other-alias',
      data: { ...bad.data, amount: '51' },
    } as Partial<DecisionFact>)
    await ingest([bad, alias])
    const result = await readCosts()
    expect(result.total).toMatchObject({ status: 'unknown', knownPartial: { amount: '60' } })
    expect(result.rows).toHaveLength(1)
    expect(result.exclusions).toHaveLength(2)
  })
  it('고정 사용량으로 API 청구를 분류하고 TCA 부분합과 재조회 지문을 유지한다', async () => {
    await withUsage()
    const count = await f.database.client.query(
      'select count(*)::int as count from tca_evaluations',
    )
    const first = await readCosts()
    expect(first).toMatchObject({
      persisted: false,
      syntheticDependency: true,
      total: { status: 'unknown', knownPartial: { amount: '60', currency: 'KRW' } },
      rows: [
        {
          categoryId: 'model_api',
          cost: { status: 'calculated', value: { amount: '60', currency: 'KRW' } },
        },
      ],
      claimEligibility: { boundaryTotal: false, realizedSavings: false },
    })
    expect(await readCosts()).toEqual(first)
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_evaluations')).rows,
    ).toEqual(count.rows)
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, amount: '120' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    const next = await readCosts()
    expect(next.total).toMatchObject({ knownPartial: { amount: '72' } })
    expect(next.fingerprint).not.toBe(first.fingerprint)
    expect(first.total).toMatchObject({ knownPartial: { amount: '60' } })
  })
  it('사용량의 새 GPU 개정이 도착해도 청구에 고정된 API 근거를 바꾸지 않는다', async () => {
    const usage = await withUsage()
    await ingest([
      correctDecisionFact(usage, '2', {
        data: { ...usage.data, unit: 'gpu_hour' },
      } as Partial<DecisionFact>),
    ])
    const result = await readCosts()
    expect(result.rows).toMatchObject([{ categoryId: 'model_api' }])
    expect(result.sources[0]?.usageIds).toHaveLength(1)
  })
  it('GPU 사용량 연결·환산 누락과 원통화 조회를 구분한다', async () => {
    await withUsage('gpu_hour')
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, currency: 'USD' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    const krw = await readCosts()
    expect(krw.total).toMatchObject({ status: 'unknown' })
    expect(krw.total).not.toHaveProperty('knownPartial')
    expect(krw.exclusions).toMatchObject([{ reason: 'CURRENCY_NOT_CONVERTED' }])
    const usd = await readCosts({ currency: 'USD' })
    expect(usd.total).toMatchObject({ knownPartial: { amount: '60', currency: 'USD' } })
    expect(usd.rows).toMatchObject([{ categoryId: 'compute' }])
  })
  it('기간 원가를 현금으로 바꾸지 않고 현금 자료의 지급일 미확인을 유지한다', async () => {
    await withUsage()
    expect((await readCosts({ recognitionBasis: 'nominal_cash' })).exclusions).toMatchObject([
      { reason: 'RECOGNITION_BASIS_DIFFERENT' },
    ])
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, recognitionBasis: 'cash' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    const unknown = await readCosts({ recognitionBasis: 'nominal_cash' })
    expect(unknown.rows).toMatchObject([
      { cost: { status: 'unknown', reasonCode: 'CASH_DATE_UNCONFIRMED' } },
    ])
    expect(unknown.total).not.toHaveProperty('knownPartial')
    bill = correctDecisionFact(bill, '4', {
      data: { ...bill.data, paidAt: '2026-09-15T00:00:00.000Z' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    expect((await readCosts({ recognitionBasis: 'nominal_cash' })).total).toMatchObject({
      knownPartial: { amount: '60' },
    })
  })
  it('credit은 음수로 반영하고 실제 0원 청구를 미확인과 구분한다', async () => {
    await withUsage()
    const credit = makeDecisionFact({
      ...bill,
      sourceRecordKey: 'credit',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: { ...bill.data, economicEventKey: 'credit', chargeType: 'credit', amount: '-5' },
    } as Partial<DecisionFact>)
    await ingest([credit])
    const preview = await readCosts()
    expect(preview.total).toMatchObject({ knownPartial: { amount: '57' } })
    expect((await saveCosts(preview.inputHash)).status).toBe(201)
    await ingest([
      correctDecisionFact(credit, '2', { operation: 'cancel' }),
      correctDecisionFact(bill, '3', {
        data: { ...bill.data, amount: '0' },
      } as Partial<DecisionFact>),
    ])
    expect((await readCosts()).total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '0' },
    })
  })
  it('같은 경제 사건의 상충 자료는 TCA 부분합에 넣지 않는다', async () => {
    await withUsage()
    await ingest([
      makeDecisionFact({
        ...bill,
        sourceRecordKey: 'alias',
        sourceRevision: '1',
        operation: 'upsert',
        supersedes: null,
        data: { ...bill.data, amount: '101' },
      } as Partial<DecisionFact>),
    ])
    const value = await readCosts()
    expect(value.total).not.toHaveProperty('knownPartial')
    expect(value.rows).toHaveLength(0)
    expect(value.exclusions).toMatchObject([
      { reason: 'ECONOMIC_EVENT_CONFLICT' },
      { reason: 'ECONOMIC_EVENT_CONFLICT' },
    ])
  })
  it('다른 기간의 사용량을 분류 근거로 채택하지 않는다', async () => {
    const usage = await withUsage()
    const other = makeDecisionFact({
      ...usage,
      sourceRecordKey: 'other-period',
      effectivePeriod: { ...period, start: '2026-08-01T00:00:00.000Z' },
    })
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, usageRecordKey: other.sourceRecordKey },
      provenanceRefs: [
        { sourceId, sourceRecordKey: other.sourceRecordKey, sourceRevision: other.sourceRevision },
      ],
    } as Partial<DecisionFact>)
    await ingest([other, bill])
    expect((await readCosts()).exclusions).toMatchObject([{ reason: 'COST_CATEGORY_UNCONFIRMED' }])
  })
  it('서비스 원천을 기존 TCA 엔진에 연결하고 분류 근거가 없으면 전체 금액을 확정하지 않는다', async () => {
    const response = await callRoute(routes.serviceDecisionCosts, request(), params())
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      format: 'ai-cost-dashboard/decision-service-costs',
      persisted: false,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      total: { status: 'unknown' },
      claimEligibility: { boundaryTotal: false, realizedSavings: false },
      exclusions: [{ reason: 'COST_CATEGORY_UNCONFIRMED' }],
    })
    expect((response.body as { total: object }).total).not.toHaveProperty('knownPartial')
  })
  it('원천 키를 받지 않고 최신 정정과 기존 배부로 금액을 구성하며 GET은 쓰지 않는다', async () => {
    const before = await f.database.client.query('select count(*)::int as count from audit_events')
    const first = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({
      syntheticDependency: true,
      coverage: 'mapped_sources_only',
      costs: [
        { currency: 'KRW', recognitionBasis: 'period_cost', knownAmount: '60', fullTca: false },
      ],
    })
    const repeated = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(repeated.body).toEqual(first.body)
    expect(
      (await f.database.client.query('select count(*)::int as count from audit_events')).rows,
    ).toEqual(before.rows)
    const changed = correctDecisionFact(bill, '2', {
      observedAt: '2026-10-03T00:00:00.000Z',
      data: { ...bill.data, amount: '120' },
    } as Partial<DecisionFact>)
    await ingest([changed])
    const next = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(next.status).toBe(200)
    expect(next.body).toMatchObject({
      entries: [{ fact: { sourceRevision: '2' } }],
      costs: [{ knownAmount: '72' }],
    })
    expect((next.body as { fingerprint: string }).fingerprint).not.toBe(
      (first.body as { fingerprint: string }).fingerprint,
    )
  })
  it('빈 수집 확인으로 금액 입력 지문을 바꾸지 않고 backlog는 별도로 반영한다', async () => {
    const first = await read()
    await ingest([])
    expect((await read()).fingerprint).toBe(first.fingerprint)
    await ingest([bill], true)
    const backlog = await read()
    expect(backlog.fingerprint).not.toBe(first.fingerprint)
    expect(backlog.warnings).toContain('COLLECTION_BACKLOG')
    expect(backlog.costs[0]).toMatchObject({
      knownAmount: '60',
      hasUnresolvedSource: true,
      fullTca: false,
    })
  })
  it('부모가 미도착한 청구는 알려진 부분합에 더하지 않고 미확인으로 남긴다', async () => {
    const absent = makeDecisionFact({
      ...bill,
      sourceRecordKey: 'missing-bill',
    } as Partial<DecisionFact>)
    await ingest([correctDecisionFact(absent, '2', { observedAt: '2026-10-03T00:00:00.000Z' })])
    const value = await read()
    expect(value.entries.some((entry) => entry.state === 'pending')).toBe(true)
    expect(value.costs[0]).toMatchObject({ knownAmount: '60', hasUnresolvedSource: true })
  })
  it('서로 다른 현재 원천이 같은 경제 사건을 주장하면 임의로 합하거나 하나를 고르지 않는다', async () => {
    await ingest([
      makeDecisionFact({
        ...bill,
        sourceRecordKey: 'duplicate-economic-event',
      } as Partial<DecisionFact>),
    ])
    const value = await read()
    expect(value.costs[0]).toMatchObject({
      status: 'conflicted',
      knownAmount: null,
      hasUnresolvedSource: true,
    })
  })
  it('취소·분기 사슬을 비용 0이나 임의의 최신 청구로 바꾸지 않는다', async () => {
    await ingest([
      correctDecisionFact(bill, '2', {
        operation: 'cancel',
        observedAt: '2026-10-03T00:00:00.000Z',
      }),
    ])
    const cancelled = await read()
    expect(cancelled.entries[0]?.state).toBe('cancelled')
    expect(cancelled.costs.every((cost) => cost.knownAmount === null)).toBe(true)
    expect(cancelled.syntheticDependency).toBe(true)
    await ingest([correctDecisionFact(bill, 'branch', { observedAt: '2026-10-04T00:00:00.000Z' })])
    const conflict = await read()
    expect(conflict.entries[0]?.state).toBe('conflicted')
    expect(conflict.costs.every((cost) => cost.knownAmount === null)).toBe(true)
  })
  it('최신 매핑에서 빠진 서비스에 과거 매핑을 다시 적용하지 않는다', async () => {
    const current = await uow.readSnapshot((tx) =>
      tx.feedMappings!.current(scope, sourceId, bill.serviceKey),
    )
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: current!.id,
      expectedGeneration: current!.revisionNo,
      fields: { segments: [], reason: '연결 철회', syntheticDependency: true },
    })
    const value = await read()
    expect(value.warnings).toContain('NO_MAPPINGS')
    expect(value.entries).toEqual([])
    expect(value.costs).toEqual([])
  })
  it('부분 기간을 자동 비례 배분하지 않고 원통화·비용 인식 기준을 분리한다', async () => {
    const partial = await callRoute(
      routes.serviceDecisionInputs,
      request({ start: '2026-09-15T00:00:00.000Z' }),
      params(),
    )
    expect(partial.status).toBe(200)
    expect((partial.body as Snapshot).entries[0]?.issues).toContain('FACT_PERIOD_NOT_CONTAINED')
    expect((partial.body as Snapshot).costs[0]?.knownAmount).toBeNull()
    await ingest([
      makeDecisionFact({
        ...bill,
        sourceRecordKey: 'usd',
        data: { ...bill.data, economicEventKey: 'usd', amount: '5', currency: 'USD' },
      } as Partial<DecisionFact>),
    ])
    expect((await read()).costs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ currency: 'KRW', knownAmount: '60' }),
        expect.objectContaining({ currency: 'USD', knownAmount: '3' }),
      ]),
    )
  })
  it('고정된 직접 근거를 현재 개정으로 바꾸지 않고 누락은 남긴다', async () => {
    const usage = makeDecisionFact({ sourceId, sourceRecordKey: 'usage' })
    const changed = correctDecisionFact(bill, '2', {
      observedAt: '2026-10-03T00:00:00.000Z',
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
        { sourceId, sourceRecordKey: 'missing', sourceRevision: '1' },
      ],
    })
    await ingest([
      usage,
      changed,
      correctDecisionFact(usage, '2', { observedAt: '2026-10-04T00:00:00.000Z' }),
    ])
    const value = await read()
    expect(value.dependencies[0]?.fact.sourceRevision).toBe('1')
    expect(value.entries.find((entry) => entry.fact?.kind === 'usage')?.fact?.sourceRevision).toBe(
      '2',
    )
    expect(value.entries.find((entry) => entry.fact?.kind === 'billing')?.issues).toContain(
      'PROVENANCE_MISSING',
    )
    expect(value.costs[0]?.hasUnresolvedSource).toBe(true)
  })
  it('다른 조직·mode와 중복 query를 거부하고 현재 회원 권한을 다시 확인한다', async () => {
    expect(
      (
        await callRoute(routes.serviceDecisionInputs, request(), {
          ...params(),
          organizationId: SECOND_ORG_ID,
        })
      ).status,
    ).toBe(404)
    expect(
      (await callRoute(routes.serviceDecisionInputs, request({ dataMode: 'customer' }), params()))
        .status,
    ).toBe(404)
    const duplicate = new Request(request().url + '&dataMode=demo')
    expect((await callRoute(routes.serviceDecisionInputs, duplicate, params())).status).toBe(400)
    expect(
      (
        await callRoute(
          routes.serviceDecisionInputs,
          request({ sourceRecordKey: 'bill-1' }),
          params(),
        )
      ).status,
    ).toBe(400)
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-10T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const denied = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('knownAmount')
  })
  it('응답 전 권한이 회수되면 이미 읽은 원천과 파생 금액을 반환하지 않는다', async () => {
    const original = uow.readSnapshot.bind(uow)
    vi.spyOn(uow, 'readSnapshot').mockImplementationOnce(async (work) => {
      const value = await original(work)
      await f.database.client.query(
        "update memberships set status='removed', removed_at='2026-10-10T00:00:00Z' where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      return value
    })
    const denied = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('bill-1')
  })
  it('업무를 볼 수 있어도 청구 권한이 없으면 원천과 부분합은 반환하지 않는다', async () => {
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const basic = f.request(
      `/api/organizations/${ORG_ID}/enterprise/services/${service.service.id}?dataMode=demo`,
    )
    expect((await callRoute(routes.serviceRead, basic, params())).status).toBe(200)
    const denied = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain('knownAmount')
  })
  it('업무 개정이 바뀌면 이전 개정의 배부를 새 업무 개정에 자동 적용하지 않는다', async () => {
    const revise = await callRoute(
      routes.serviceRevise,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${service.service.id}/revisions`,
        'POST',
        {
          dataMode: 'demo',
          name: '상담 변경',
          purpose: '새 검토',
          ownerRole: '운영',
          consumerScope: '고객',
          effectivePeriod: period,
          expectedRevisionId: service.revision.id,
          expectedGeneration: 1,
        },
      ),
      params(),
    )
    expect(revise.status).toBe(201)
    const value = await read()
    expect(value.entries[0]?.issues).toContain('TARGET_REVISION_DIFFERENT')
    expect(value.costs[0]?.knownAmount).toBeNull()
  })
  it('서로 다른 경제 사건의 credit는 부호를 보존해 합산한다', async () => {
    await ingest([
      makeDecisionFact({
        ...bill,
        sourceRecordKey: 'credit',
        data: { ...bill.data, economicEventKey: 'credit', amount: '-5', chargeType: 'credit' },
      } as Partial<DecisionFact>),
    ])
    expect((await read()).costs[0]).toMatchObject({ knownAmount: '57', contributingCount: 2 })
  })
  it('조회 상한을 넘긴 원천을 일부만 계산한 값으로 응답하지 않는다', async () => {
    vi.spyOn(DrizzleDecisionFactRepository.prototype, 'listServiceCandidates').mockResolvedValue(
      Array.from({ length: 1001 }, () => bill),
    )
    const response = await callRoute(routes.serviceDecisionInputs, request(), params())
    expect(response.status).toBe(413)
    expect(JSON.stringify(response.body)).not.toContain('knownAmount')
  })
})
