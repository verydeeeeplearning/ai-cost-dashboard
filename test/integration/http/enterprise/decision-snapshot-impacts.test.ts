import { createDecisionFactImpactRoutes } from '@/infrastructure/http/routes/enterprise-decision-fact-impacts-api'
import type { ReadDecisionFactImpacts } from '@/application/enterprise/use-cases/read-decision-fact-impacts'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { syntheticScenario } from '../../../support/application'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { calculateDecisionServiceCosts } from '@/application/enterprise/decision-service-costs'
import { createDecisionServiceInputSnapshotRoutes } from '@/infrastructure/http/routes/enterprise-decision-input-snapshots-api'
import type { DecisionServiceInputSnapshot } from '@/application/enterprise/ports/decision-service-input-snapshots'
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
import type { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import type { ReadDecisionServiceCosts } from '@/application/enterprise/use-cases/read-decision-service-costs'
import { callRoute } from '../../../support/http'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
type Snapshot = Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>
type Costs = Awaited<ReturnType<ReadDecisionServiceCosts['execute']>>
describe('전체 고정 입력과 도착 대기 참조의 영향 조회', () => {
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

  async function impact(key: { sourceRecordKey: string; sourceRevision: string }, mode = 'demo') {
    const deps = {
      ...f.deps,
      requestNow: () => context.now,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    }
    const query = new URLSearchParams({
      dataMode: mode,
      sourceId,
      sourceRecordKey: key.sourceRecordKey,
      sourceRevision: key.sourceRevision,
    })
    return callRoute(
      createDecisionFactImpactRoutes(deps).read,
      f.request(`/api/organizations/${ORG_ID}/enterprise/facts/impacts?${query}`),
      { organizationId: ORG_ID },
    )
  }
  async function frozenGraph(id: string) {
    const ledger = await uow.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(scope, id))
    const boundary = await uow.readSnapshot((tx) =>
      tx.costLedgers.getBoundaryRevision(scope, ledger!.boundaryRevisionId),
    )
    const evaluations = new TcaEvaluations({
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
        boundaryRevisionId: boundary!.id,
        boundaryHash: boundary!.payloadHash,
        ledgerRevisionId: ledger!.id,
        ledgerHash: ledger!.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      },
    }
    const preview = await evaluations.preview(context, scenario)
    const tca = await uow.writeSnapshot((tx) =>
      evaluations.freeze(context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    const decisions = createEnterpriseDecisionRoutes({
      ...f.deps,
      requestNow: () => context.now,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        tca: true,
        decisions: true,
        decision_evaluations: true,
      }),
    })
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const fields: DecisionCaseFieldsDto = {
      name: '고정 입력 영향',
      purpose: '과거 고정과 새 도착 구분',
      decisionType: 'operating_model',
      ownerRole: '검토',
      targets: [target],
      period,
      currency: 'KRW',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      reviewPolicyRevisionId: null,
      deadline: null,
      constraints: [],
      baselineKey: 'current',
      candidates: ['current', 'change'].map((key) => ({
        key,
        name: key,
        changeType: key === 'current' ? 'status_quo' : 'api',
        period,
        costCoverage: 'unknown',
        missingCostFields: [],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        assumptions: [],
        evidence: [],
        components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
      })),
    }
    const created = await callRoute(
      decisions.casesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/decision-cases`, 'POST', {
        dataMode: 'demo',
        ...fields,
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const view = created.body as DecisionCaseViewDto,
      params = { organizationId: ORG_ID, caseId: view.decisionCase.id },
      base = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations`
    const input = {
      dataMode: 'demo',
      expectedCaseRevisionId: view.revision.id,
      tcaEvaluations: view.alternatives.map((v) => ({
        alternativeRevisionId: v.id,
        runId: tca.id,
        fingerprint: tca.document.fingerprint,
      })),
    }
    const comparison = await callRoute(
      decisions.decisionWorkflowPreview,
      f.request(`${base}/workflow-preview`, 'POST', input),
      params,
    )
    expect(comparison.status, JSON.stringify(comparison.body)).toBe(200)
    const frozen = await callRoute(
      decisions.decisionWorkflowFreeze,
      f.request(`${base}/workflow`, 'POST', {
        ...input,
        previewFingerprint: (comparison.body as { previewFingerprint: string }).previewFingerprint,
      }),
      params,
    )
    expect(frozen.status, JSON.stringify(frozen.body)).toBe(201)
    return {
      ledger: ledger!,
      tca,
      workflow: frozen.body as StoredDecisionWorkflowEvaluation,
      caseId: view.decisionCase.id,
    }
  }
  const contractFact = () =>
    makeDecisionFact({
      sourceId,
      sourceRecordKey: 'excluded-contract',
      kind: 'contract',
      completeness: 'partial',
      missingFields: ['payments'],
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
  it('비용 행에서 제외한 고정 계약 원천도 원장·TCA·현재 안건을 찾고 snapshot 전체 권한을 검사한다', async () => {
    const contract = contractFact()
    await ingest([contract])
    const { record, snapshot } = await savedSnapshot(),
      graph = await frozenGraph(record.ledgerRevisionId)
    const response = await impact(contract)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const value = response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>
    expect(value.impacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'ledger',
          id: record.ledgerRevisionId,
          relation: 'pinned_input',
        }),
        expect.objectContaining({ kind: 'tca', id: graph.tca.id, relation: 'pinned_input' }),
        expect.objectContaining({
          kind: 'evaluation',
          id: graph.workflow.id,
          caseId: graph.caseId,
          currentCaseRevision: true,
          relation: 'pinned_input',
        }),
      ]),
    )
    expect(value.impacts.filter((v) => v.kind === 'line')).toEqual([])
    expect(value.coverage.complete).toBe(false)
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
    expect((await impact(bill)).status).toBe(403)
    vi.restoreAllMocks()
    expect((await snapshotRead(record.ledgerRevisionId)).body).toMatchObject({ snapshot })
  })
  it('명시적으로 기다린 부모가 도착하면 고정 입력 관계와 도착 대기 관계를 구분하며 과거 평가를 유지한다', async () => {
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    const parent = makeDecisionFact({
        sourceId,
        sourceRecordKey: 'late-parent',
        kind: 'billing',
        data: { ...bill.data, economicEventKey: 'late-parent', currency: 'USD' },
      }),
      child = correctDecisionFact(parent, '2')
    await ingest([child])
    const { record, snapshot } = await savedSnapshot(),
      graph = await frozenGraph(record.ledgerRevisionId)
    expect((await impact(parent)).status).toBe(404)
    await ingest([parent])
    const before = await f.database.client.query('select count(*)::int n from audit_events')
    const response = await impact(parent)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const rows = (response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>).impacts
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'ledger',
          id: record.ledgerRevisionId,
          relation: 'awaited_input',
        }),
        expect.objectContaining({
          kind: 'ledger',
          id: record.ledgerRevisionId,
          relation: 'pinned_input',
        }),
        expect.objectContaining({
          kind: 'evaluation',
          id: graph.workflow.id,
          relation: 'awaited_input',
        }),
      ]),
    )
    expect(new Set(rows.map((v) => JSON.stringify(v))).size).toBe(rows.length)
    expect(
      await uow.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(scope, graph.ledger.id)),
    ).toEqual(graph.ledger)
    expect(
      await uow.readSnapshot((tx) => tx.evaluations.getWorkflowById(scope, graph.workflow.id)),
    ).toEqual(graph.workflow)
    expect(await uow.readSnapshot((tx) => tx.tcaEvaluations.getById(scope, graph.tca.id))).toEqual(
      graph.tca,
    )
    expect((await snapshotRead(record.ledgerRevisionId)).body).toMatchObject({ snapshot })
    expect(
      (await f.database.client.query('select count(*)::int n from audit_events')).rows,
    ).toEqual(before.rows)
  })
  it('명시적으로 기다린 직접 근거만 연결하고 유사한 이름·서비스의 다른 자료는 추측하지 않는다', async () => {
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    const missing = { sourceId, sourceRecordKey: 'late-usage', sourceRevision: '1' }
    const excluded = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'foreign-bill',
      kind: 'billing',
      provenanceRefs: [missing],
      data: {
        ...bill.data,
        economicEventKey: 'foreign-bill',
        currency: 'USD',
        usageRecordKey: 'late-usage',
      },
    })
    await ingest([excluded])
    const { record, snapshot } = await savedSnapshot(),
      graph = await frozenGraph(record.ledgerRevisionId)
    const arrived = makeDecisionFact({ sourceId, sourceRecordKey: 'late-usage' }),
      unrelated = makeDecisionFact({ sourceId, sourceRecordKey: 'late-usage-similar' })
    await ingest([arrived, unrelated])
    const response = await impact(arrived)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const rows = (response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>).impacts
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'ledger',
          id: record.ledgerRevisionId,
          relation: 'awaited_input',
        }),
        expect.objectContaining({ kind: 'tca', id: graph.tca.id, relation: 'awaited_input' }),
        expect.objectContaining({
          kind: 'evaluation',
          id: graph.workflow.id,
          relation: 'awaited_input',
        }),
      ]),
    )
    expect(rows.every((v) => v.relation === 'awaited_input')).toBe(true)
    expect((await impact(unrelated)).body).toMatchObject({ impacts: [] })
    expect((await impact(arrived, 'customer')).status).toBe(404)
    expect((await snapshotRead(record.ledgerRevisionId)).body).toMatchObject({ snapshot })
  })
  it('미저장 과거 원장은 비용 행 참조만 조회하고 미사용 자료까지 완전 영향으로 표시하지 않는다', async () => {
    const contract = contractFact()
    await ingest([contract])
    const { costs } = await legacy()
    const response = await impact(bill)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const value = response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>
    expect(value.impacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'ledger', id: costs.ledger.id, relation: 'pinned_input' }),
      ]),
    )
    expect(value.coverage.complete).toBe(false)
    expect(value.coverage.excludes).toContain('legacy_ledgers_without_manifest')
    expect((await impact(contract)).body).toMatchObject({ impacts: [] })
    expect((await snapshotRead(costs.ledger.id)).body).toMatchObject({ status: 'not_stored' })
  })
})
