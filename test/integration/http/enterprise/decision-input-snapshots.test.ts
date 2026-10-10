import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { MaterializeDecisionServiceCosts } from '@/application/enterprise/use-cases/materialize-decision-service-costs'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createDecisionServiceInputSnapshot } from '@/application/enterprise/decision-service-input-snapshot'
import { calculateDecisionServiceCosts } from '@/application/enterprise/decision-service-costs'
import { createDecisionServiceInputSnapshotRoutes } from '@/infrastructure/http/routes/enterprise-decision-input-snapshots-api'
import type { DecisionServiceInputSnapshot } from '@/application/enterprise/ports/decision-service-input-snapshots'
import { DrizzleDecisionServiceInputSnapshotRepository } from '@/infrastructure/db/repositories/decision-service-input-snapshots'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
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
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
type Snapshot = Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>
type Costs = Awaited<ReturnType<ReadDecisionServiceCosts['execute']>>
describe('전체 원천 입력의 불변 고정 snapshot', () => {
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

  async function snapshotRead(id: string, mode = 'demo', organizationId = ORG_ID) {
    const routes = createDecisionServiceInputSnapshotRoutes({
      ...f.deps,
      requestNow: () => context.now,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    })
    return callRoute(
      routes.read,
      f.request(
        `/api/organizations/${organizationId}/enterprise/services/${service.service.id}/decision-input-snapshots/${id}?dataMode=${mode}`,
      ),
      { organizationId, serviceId: service.service.id, ledgerRevisionId: id },
    )
  }
  async function savedSnapshot() {
    await withUsage()
    const input = await readCosts(),
      saved = await saveCosts(input.inputHash)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const record = saved.body as {
      ledgerRevisionId: string
      inputHash: string
      inputSnapshot: { status: string; capturedAt: string }
    }
    const read = await snapshotRead(record.ledgerRevisionId)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    const snapshot = (read.body as { snapshot: DecisionServiceInputSnapshot }).snapshot
    return { record, snapshot }
  }
  async function legacy() {
    await withUsage()
    const sources = await read(),
      costs = await calculateDecisionServiceCosts(
        sources,
        { currency: 'KRW', recognitionBasis: 'period_cost' },
        context,
        f.deps.hasher,
      )
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...scope,
        id: costs.ledger.entityId,
        generation: 0,
        currentRevisionId: null,
        createdAt: at,
        updatedAt: at,
        createdBy: USER_ID,
      })
      await tx.costLedgers.insertBoundaryRevision(costs.boundary)
      for (const line of costs.ledger.lines) await tx.costLedgers.insertCostLineRevision(line)
      expect(
        await tx.costLedgers.saveLedgerRevision(scope, {
          revision: costs.ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    return { sources, costs }
  }
  it('원장과 전체 입력 manifest를 같은 명령에 고정하고 GET은 쓰지 않는다', async () => {
    const { record, snapshot } = await savedSnapshot()
    expect(record.inputSnapshot.status).toBe('stored')
    expect(snapshot.inputManifest).toEqual((await read()).inputManifest)
    expect(snapshot.sourceFingerprint).toBe((await read()).fingerprint)
    expect(snapshot.costSelection).toEqual({ currency: 'KRW', recognitionBasis: 'period_cost' })
    expect(JSON.stringify(snapshot)).not.toContain('"amount":')
    const before = await f.database.client.query('select count(*)::int n from audit_events')
    expect((await snapshotRead(record.ledgerRevisionId)).status).toBe(200)
    expect(
      (await f.database.client.query('select count(*)::int n from audit_events')).rows,
    ).toEqual(before.rows)
  })
  it('제외 통화·누락 근거·미도착 부모·수집 backlog를 모두 고정하고 정정 뒤에도 보존한다', async () => {
    await withUsage()
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    const missingPin = { sourceId, sourceRecordKey: 'late-usage', sourceRevision: '1' }
    const excluded = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'foreign',
      kind: 'billing',
      provenanceRefs: [missingPin],
      data: {
        ...bill.data,
        economicEventKey: 'foreign',
        currency: 'USD',
        usageRecordKey: 'late-usage',
      },
    })
    const parent = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'late-parent',
      kind: 'billing',
      data: { ...bill.data, economicEventKey: 'late-parent' },
    })
    const child = correctDecisionFact(parent, '2')
    await ingest([excluded, child], true)
    const input = await readCosts(),
      saved = await saveCosts(input.inputHash)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const id = (saved.body as { ledgerRevisionId: string }).ledgerRevisionId
    const snapshot = (await snapshotRead(id)).body as { snapshot: DecisionServiceInputSnapshot }
    expect(snapshot.snapshot.missingDependencies).toContainEqual(missingPin)
    expect(snapshot.snapshot.costExclusions).toContainEqual({
      sourceId,
      sourceRecordKey: 'foreign',
      reason: 'CURRENCY_NOT_CONVERTED',
    })
    expect(snapshot.snapshot.inputManifest.backlog).toContainEqual({ sourceId, hasMore: true })
    expect(snapshot.snapshot.inputManifest.lineages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          state: 'pending',
          missingParents: [{ sourceRecordKey: 'late-parent', sourceRevision: '1' }],
        }),
      ]),
    )
    bill = correctDecisionFact(bill, '3', { data: { ...bill.data, amount: '120' } })
    await ingest([bill, parent, makeDecisionFact({ sourceId, sourceRecordKey: 'late-usage' })])
    const after = await snapshotRead(id)
    expect(after.status, JSON.stringify(after.body)).toBe(200)
    expect((after.body as { snapshot: DecisionServiceInputSnapshot }).snapshot).toEqual(
      snapshot.snapshot,
    )
  })
  it('과거 미저장 원장은 GET으로 만들지 않고 새 명시 명령의 실제 시각에만 고정한다', async () => {
    const { costs } = await legacy()
    const before = await snapshotRead(costs.ledger.id)
    expect(before.body).toMatchObject({ status: 'not_stored', snapshot: null, coverage: 'unknown' })
    expect(
      (
        await f.database.client.query(
          'select count(*)::int n from enterprise_decision_input_snapshots',
        )
      ).rows,
    ).toEqual([{ n: 0 }])
    context.now = new Date('2026-10-11T00:00:00.000Z')
    const route = createEnterpriseServiceRoutes({
      ...f.deps,
      requestNow: () => context.now,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    })
    const saved = await callRoute(
      route.serviceDecisionCostsSave,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/services/${service.service.id}/decision-costs`,
        'POST',
        {
          dataMode: 'demo',
          ...period,
          currency: 'KRW',
          recognitionBasis: 'period_cost',
          expectedInputHash: costs.view.inputHash,
        },
      ),
      params(),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    expect(saved.body).toMatchObject({
      ledgerRevisionId: costs.ledger.id,
      ledgerHash: costs.ledger.payloadHash,
      inputSnapshot: { status: 'stored', capturedAt: context.now.toISOString() },
    })
    expect(
      (
        await f.database.client.query(
          "select action from audit_events where action='enterprise.cost_input_snapshot_captured'",
        )
      ).rows,
    ).toEqual([{ action: 'enterprise.cost_input_snapshot_captured' }])
  })
  it('다른 조직·mode와 현재 또는 반환 직전 권한 회수는 고정 입력을 반환하지 않는다', async () => {
    const { record } = await savedSnapshot()
    expect((await snapshotRead(record.ledgerRevisionId, 'customer')).status).toBe(404)
    expect((await snapshotRead(record.ledgerRevisionId, 'demo', SECOND_ORG_ID)).status).toBe(404)
    const readSnapshot = uow.readSnapshot.bind(uow)
    let calls = 0
    vi.spyOn(uow, 'readSnapshot').mockImplementation(async (work) => {
      if (++calls === 2)
        await f.database.client.query(
          "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
      return readSnapshot(work)
    })
    expect((await snapshotRead(record.ledgerRevisionId)).status).toBe(403)
    vi.restoreAllMocks()
    expect((await snapshotRead(record.ledgerRevisionId)).status).toBe(403)
  })
  it('비용 행에서 제외된 계약 원천도 snapshot의 현재 자료 권한에 포함한다', async () => {
    await withUsage()
    const contract = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'outside-cost-contract',
      completeness: 'partial',
      missingFields: ['payments'],
      kind: 'contract',
      data: {
        contractKey: 'demo',
        providerKey: 'demo',
        status: 'hypothesis',
        currency: 'KRW',
        minimumCommitmentAmount: null,
        renewalNoticeAt: null,
        terminationAt: null,
        includesElectricity: null,
        payments: null,
      },
    })
    await ingest([contract])
    const input = await readCosts(),
      saved = await saveCosts(input.inputHash)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const id = (saved.body as { ledgerRevisionId: string }).ledgerRevisionId
    const snapshot = await uow.readSnapshot((tx) => tx.inputSnapshots!.getByLedger(scope, id))
    const references = await uow.readSnapshot((tx) =>
      tx.inputSnapshots!.requiredReferences(snapshot!),
    )
    expect(references).toContainEqual({
      kind: 'organization',
      organizationId: ORG_ID,
      dataKind: 'commercial_contract',
    })
    const requireAccess = DrizzleEnterpriseCurrentAccessReader.prototype.requireReadAccess
    vi.spyOn(
      DrizzleEnterpriseCurrentAccessReader.prototype,
      'requireReadAccess',
    ).mockImplementation(async function (this: DrizzleEnterpriseCurrentAccessReader, args) {
      if (
        args.references?.some(
          (ref) => ref.kind === 'organization' && ref.dataKind === 'commercial_contract',
        )
      )
        throw new PlatformError('FORBIDDEN')
      return requireAccess.call(this, args)
    })
    expect((await snapshotRead(id)).status).toBe(403)
  })
  it('snapshot 저장 포트가 없으면 새 materialize 명령은 원장을 쓰지 않는다', async () => {
    await withUsage()
    const input = await readCosts()
    const useCase = new MaterializeDecisionServiceCosts({
      unitOfWork: uow,
      hasher: f.deps.hasher,
      capabilities: enterpriseCapabilities({ tca: true }),
    })
    await expect(
      uow.writeSnapshot((tx) =>
        useCase.execute(
          context,
          {
            scope,
            serviceId: service.service.id,
            period,
            currency: 'KRW',
            recognitionBasis: 'period_cost',
            expectedInputHash: input.inputHash,
          },
          { ...tx, inputSnapshots: undefined },
        ),
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    expect(
      (await f.database.client.query('select count(*)::int n from tca_ledger_revisions')).rows,
    ).toEqual([{ n: 0 }])
  })
  it('정정 이후 동일 명령 재현도 snapshot 참조의 현재 접근을 다시 검사한다', async () => {
    await withUsage()
    const input = await readCosts(),
      key = randomUUID(),
      saved = await saveCosts(input.inputHash, key)
    expect(saved.status).toBe(201)
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    bill = correctDecisionFact(bill, '3', { data: { ...bill.data, amount: '120' } })
    await ingest([bill])
    expect((await saveCosts(input.inputHash, key)).body).toEqual(saved.body)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect((await saveCosts(input.inputHash, key)).status).toBe(403)
  })
  it('snapshot 변경·삭제·truncate와 거짓 hash·재해시한 정정 사유는 거부한다', async () => {
    const { snapshot } = await savedSnapshot()
    await expect(
      f.database.client.query(
        'update enterprise_decision_input_snapshots set payload_hash=$1 where ledger_revision_id=$2',
        ['a'.repeat(64), snapshot.ledgerRevisionId],
      ),
    ).rejects.toBeDefined()
    await expect(
      f.database.client.query(
        'delete from enterprise_decision_input_snapshots where ledger_revision_id=$1',
        [snapshot.ledgerRevisionId],
      ),
    ).rejects.toBeDefined()
    await expect(
      f.database.client.query('truncate enterprise_decision_input_snapshots'),
    ).rejects.toBeDefined()
    const forged = structuredClone(snapshot)
    ;(forged.lineageIssues as unknown as { code: string; refs: unknown[] }[][])[0] = [
      { code: 'REVISION_BRANCH', refs: [] },
    ]
    const { payloadHash: _hash, ...body } = forged
    void _hash
    const rehashed = {
      ...body,
      payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex'),
    }
    const repository = new DrizzleDecisionServiceInputSnapshotRepository(f.database.db, true)
    await expect(repository.insert(rehashed as DecisionServiceInputSnapshot)).rejects.toMatchObject(
      { code: 'INTEGRITY_VIOLATION' },
    )
    await expect(
      repository.insert({ ...snapshot, payloadHash: 'a'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('SQL insert도 거짓 hash·원천 범위·재해시한 current 정정 사유를 거부한다', async () => {
    const { sources, costs } = await legacy()
    const snapshot = await createDecisionServiceInputSnapshot(
      sources,
      costs,
      context,
      f.deps.hasher,
    )
    const insert = (doc: DecisionServiceInputSnapshot) =>
      f.database.client.query(
        'insert into enterprise_decision_input_snapshots(ledger_revision_id,organization_id,data_mode,boundary_revision_id,input_hash,source_manifest_hash,source_fingerprint,payload_hash,document,captured_at,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [
          doc.ledgerRevisionId,
          doc.organizationId,
          doc.dataMode,
          doc.boundaryRevisionId,
          doc.inputHash,
          doc.sourceManifestHash,
          doc.sourceFingerprint,
          doc.payloadHash,
          JSON.stringify(doc),
          doc.capturedAt,
          doc.createdBy,
        ],
      )
    await expect(insert({ ...snapshot, payloadHash: 'a'.repeat(64) })).rejects.toBeDefined()
    const forged = structuredClone(snapshot)
    ;(forged.lineageIssues as unknown as { code: string; refs: unknown[] }[][])[0] = [
      { code: 'REVISION_BRANCH', refs: [] },
    ]
    const { payloadHash: _hash, ...body } = forged
    void _hash
    await expect(
      insert({
        ...body,
        payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex'),
      } as DecisionServiceInputSnapshot),
    ).rejects.toBeDefined()
    await expect(insert({ ...snapshot, organizationId: SECOND_ORG_ID })).rejects.toBeDefined()
    expect(
      (
        await f.database.client.query(
          'select count(*)::int n from enterprise_decision_input_snapshots',
        )
      ).rows,
    ).toEqual([{ n: 0 }])
  })
  it('원장 감사 실패는 snapshot·원장·비용 행을 모두 롤백한다', async () => {
    await withUsage()
    const input = await readCosts()
    const before = await f.database.client.query(
      'select count(*)::int n from enterprise_decision_input_snapshots',
    )
    vi.spyOn(DrizzleAuditLog.prototype, 'append').mockRejectedValue(
      new Error('fixture audit failure'),
    )
    expect((await saveCosts(input.inputHash)).status).toBe(500)
    expect(
      (
        await f.database.client.query(
          'select count(*)::int n from enterprise_decision_input_snapshots',
        )
      ).rows,
    ).toEqual(before.rows)
    expect(
      (await f.database.client.query('select count(*)::int n from tca_ledger_revisions')).rows,
    ).toEqual([{ n: 0 }])
  })
  it('기존 원장의 snapshot 추가 감사 실패도 과거 원장을 보존하고 새 snapshot을 롤백한다', async () => {
    const { costs } = await legacy()
    const old = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(scope, costs.ledger.id),
    )
    const append = DrizzleAuditLog.prototype.append
    vi.spyOn(DrizzleAuditLog.prototype, 'append').mockImplementation(async function (
      this: DrizzleAuditLog,
      event,
    ) {
      if (event.action === 'enterprise.cost_input_snapshot_captured')
        throw new Error('capture audit failure')
      return append.call(this, event)
    })
    expect((await saveCosts(costs.view.inputHash)).status).toBe(500)
    expect(
      await uow.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(scope, costs.ledger.id)),
    ).toEqual(old)
    expect((await snapshotRead(costs.ledger.id)).body).toMatchObject({ status: 'not_stored' })
  })
})
