import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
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
import type { ReadDecisionServiceCosts } from '@/application/enterprise/use-cases/read-decision-service-costs'
import { callRoute } from '../../../support/http'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { syntheticScenario } from '../../../support/application'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createDecisionFactImpactRoutes } from '@/infrastructure/http/routes/enterprise-decision-fact-impacts-api'
import { ReadDecisionFactImpacts } from '@/application/enterprise/use-cases/read-decision-fact-impacts'
import { DrizzleDecisionFactImpactReader } from '@/infrastructure/db/repositories/decision-fact-impact-reader'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
type Costs = Awaited<ReturnType<ReadDecisionServiceCosts['execute']>>
describe('저장 원천 정정의 원장·TCA 영향 HTTP', () => {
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

  async function impact(
    key: { sourceRecordKey: string; sourceRevision: string } = bill,
    overrides: Record<string, string> = {},
    organizationId = ORG_ID,
  ) {
    const query = new URLSearchParams({
      dataMode: 'demo',
      sourceId,
      sourceRecordKey: key.sourceRecordKey,
      sourceRevision: key.sourceRevision,
      ...overrides,
    })
    const route = createDecisionFactImpactRoutes({
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    })
    return callRoute(
      route.read,
      f.request(`/api/organizations/${organizationId}/enterprise/facts/impacts?${query}`),
      { organizationId },
    )
  }
  async function persist() {
    await withUsage()
    const input = await readCosts()
    const saved = await saveCosts(input.inputHash)
    expect(saved.status).toBe(201)
    const record = saved.body as {
      ledgerRevisionId: string
      ledgerHash: string
      boundaryRevisionId: string
      boundaryHash: string
    }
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
    const frozen = await uow.writeSnapshot((tx) =>
      evaluate.freeze(context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    return { record, frozen, evaluate }
  }
  it('청구 정정 전 원장·TCA를 새 개정에서 찾고 고정 hash와 감사 수를 보존한다', async () => {
    const { record, frozen, evaluate } = await persist(),
      old = bill
    const before = (await evaluate.read(context, scope, frozen.id)).document
    const audit = await f.database.client.query('select count(*)::int count from audit_events')
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    bill = correctDecisionFact(bill, '3', { data: { ...bill.data, amount: '120' } })
    await ingest([bill])
    const afterIngest = await f.database.client.query(
      'select count(*)::int count from audit_events',
    )
    const response = await impact()
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const value = response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>
    expect(value.impacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'ledger', id: record.ledgerRevisionId }),
        expect.objectContaining({ kind: 'tca', id: frozen.id }),
      ]),
    )
    expect(value.coverage.complete).toBe(false)
    expect(value.persisted).toBe(false)
    expect(new Set(value.impacts.map((v) => JSON.stringify(v))).size).toBe(value.impacts.length)
    expect((await impact(old)).status).toBe(200)
    expect((await evaluate.read(context, scope, frozen.id)).document).toEqual(before)
    expect(
      (await f.database.client.query('select count(*)::int count from audit_events')).rows,
    ).toEqual(afterIngest.rows)
    expect(afterIngest.rows).not.toEqual(audit.rows)
  })
  it('정정 이력과 고정 사용량 근거에서 같은 원장을 찾으며 다른 mode·조직은 섞지 않는다', async () => {
    const { record } = await persist()
    expect(
      (await impact(makeDecisionFact({ sourceRecordKey: 'bill-1', sourceRevision: '1' }))).status,
    ).toBe(200)
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(scope, record.ledgerRevisionId),
    )
    const usage = ledger!.lines[0]!.sourceDecisionFact!.dependencies[0]!
    const found = await impact(usage)
    expect(found.status, JSON.stringify(found.body)).toBe(200)
    expect((found.body as { impacts: unknown[] }).impacts.length).toBeGreaterThan(0)
    expect((await impact(bill, { dataMode: 'customer' })).status).toBe(404)
    expect((await impact(bill, {}, SECOND_ORG_ID)).status).toBe(404)
  })
  it('현재 청구 권한을 회수하면 저장 영향과 고정 파생값을 반환하지 않는다', async () => {
    await persist()
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect((await impact()).status).toBe(403)
  })
  it('반환 직전 새 snapshot의 권한 회수도 거부한다', async () => {
    await persist()
    const readSnapshot = uow.readSnapshot.bind(uow)
    let count = 0
    vi.spyOn(uow, 'readSnapshot').mockImplementation(async (work) => {
      count++
      if (count === 2)
        await f.database.client.query(
          "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
      return readSnapshot(work)
    })
    expect((await impact()).status).toBe(403)
  })
  it('실제 고정 workflow 입력에서 현재 안건까지 찾으며 고정 평가 hash를 바꾸지 않는다', async () => {
    const { frozen } = await persist()
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const decisions = createEnterpriseDecisionRoutes(deps)
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const fields: DecisionCaseFieldsDto = {
      name: '영향 검토',
      purpose: '고정 원천 영향',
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
    expect(created.status).toBe(201)
    const view = created.body as DecisionCaseViewDto,
      params = { organizationId: ORG_ID, caseId: view.decisionCase.id }
    const input = {
      dataMode: 'demo',
      expectedCaseRevisionId: view.revision.id,
      tcaEvaluations: view.alternatives.map((alternative) => ({
        alternativeRevisionId: alternative.id,
        runId: frozen.id,
        fingerprint: frozen.document.fingerprint,
      })),
    }
    const base = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations`
    const preview = await callRoute(
      decisions.decisionWorkflowPreview,
      f.request(`${base}/workflow-preview`, 'POST', input),
      params,
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const saved = await callRoute(
      decisions.decisionWorkflowFreeze,
      f.request(
        `${base}/workflow`,
        'POST',
        {
          ...input,
          previewFingerprint: (preview.body as { previewFingerprint: string }).previewFingerprint,
        },
        randomUUID(),
      ),
      params,
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const record = saved.body as StoredDecisionWorkflowEvaluation
    const before = await uow.readSnapshot((tx) => tx.evaluations.getWorkflowById(scope, record.id))
    if (bill.kind !== 'billing') throw new Error('billing fixture')
    bill = correctDecisionFact(bill, '3', { data: { ...bill.data, amount: '120' } })
    await ingest([bill])
    const response = await impact()
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const rows = (
      response.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>
    ).impacts.filter((v) => v.kind === 'evaluation')
    expect(rows).toEqual([
      expect.objectContaining({
        id: record.id,
        caseId: view.decisionCase.id,
        caseRevisionId: view.revision.id,
        currentCaseRevision: true,
        archived: false,
      }),
    ])
    expect(
      await uow.readSnapshot((tx) => tx.evaluations.getWorkflowById(scope, record.id)),
    ).toEqual(before)
    const revised = await callRoute(
      decisions.caseRevise,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/revisions`,
        'POST',
        {
          dataMode: 'demo',
          ...fields,
          name: '개정된 영향 검토',
          expectedRevisionId: view.revision.id,
          expectedGeneration: view.decisionCase.generation,
        },
      ),
      params,
    )
    expect(revised.status, JSON.stringify(revised.body)).toBe(201)
    const historical = await impact()
    expect(historical.status).toBe(200)
    expect(
      (historical.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>).impacts.find(
        (row) => row.kind === 'evaluation',
      )?.currentCaseRevision,
    ).toBe(false)
    await f.database.client.query(
      'update enterprise_decision_cases set archived_at=$1 where id=$2',
      [at, view.decisionCase.id],
    )
    const archived = await impact()
    expect(archived.status).toBe(200)
    expect(
      (archived.body as Awaited<ReturnType<ReadDecisionFactImpacts['execute']>>).impacts.find(
        (row) => row.kind === 'evaluation',
      )?.archived,
    ).toBe(true)
    vi.spyOn(EnterpriseDecisions.prototype, 'readWorkflowEvaluation').mockRejectedValue(
      new PlatformError('FORBIDDEN'),
    )
    expect((await impact()).status).toBe(403)
  })
  it('한도 초과는 일부 영향으로 성공하지 않는다', async () => {
    const { record } = await persist()
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(scope, record.ledgerRevisionId),
    )
    await uow.writeSnapshot(async (tx) => {
      for (let index = 0; index < 254; index++) {
        const raw = { ...ledger!.lines[0]!, id: randomUUID(), entityId: randomUUID() }
        await tx.costLedgers.insertCostLineRevision({
          ...raw,
          payloadHash: computeTcaRevisionHash(raw),
        })
      }
    })
    expect((await impact()).status).toBe(413)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect((await impact()).status).toBe(403)
    const reader = new DrizzleDecisionFactImpactReader(f.database.db)
    await expect(
      reader.find(
        scope,
        Array.from({ length: 257 }, () => ({
          sourceId,
          sourceRecordKey: bill.sourceRecordKey,
          sourceRevision: bill.sourceRevision,
          payloadHash: bill.payloadHash,
        })),
      ),
    ).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
  })
})
