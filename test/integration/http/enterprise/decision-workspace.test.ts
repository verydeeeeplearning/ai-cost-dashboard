import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createAutomaticDecisionWorkflowRoutes } from '@/infrastructure/http/routes/enterprise-automatic-decision-workflow-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { DECISION_FACT_KINDS, type DecisionFact } from '@/domain/enterprise/decision-fact'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { syntheticScenario } from '../../../support/application'
import { callRoute } from '../../../support/http'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
describe('D02 고정 workspace·graph 상세 실제 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  let automatic: ReturnType<typeof createAutomaticDecisionWorkflowRoutes>
  let workspaceRoutes: ReturnType<typeof createEnterpriseDecisionViewRoutes>
  let readWorkspace: typeof workspaceRoutes.decisionWorkspaceRead
  let fixed: StoredDecisionWorkflowEvaluation
  let view: DecisionCaseViewDto
  let caseFields: Record<string, unknown>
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
      capabilities: enterpriseCapabilities({
        services: true,
        tca: true,
        decisions: true,
        decision_evaluations: true,
      }),
    }
    routes = createEnterpriseServiceRoutes(deps)
    automatic = createAutomaticDecisionWorkflowRoutes({
      ...deps,
      createDefaultScenario: { execute: async () => ({ ok: true, value: syntheticScenario() }) },
    })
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
  async function ingest(records: readonly DecisionFact[], hasMore = false, dataThrough = at) {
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
        dataThrough,
        hasMore,
        records,
      },
    })
    expect(receipt.receipt.status).toBe('applied')
    cursor = next
    return receipt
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
  beforeEach(async () => {
    const deps = {
      ...f.deps,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const target = {
      type: 'service',
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const response = await callRoute(
      createEnterpriseDecisionRoutes(deps).casesCreate,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases`,
        'POST',
        (caseFields = {
          dataMode: 'demo',
          name: '자동 기준안',
          purpose: '비용 고정',
          decisionType: 'operating_model',
          ownerRole: '운영',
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
        }),
      ),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(201)
    view = response.body as DecisionCaseViewDto
    await withUsage()
  })
  beforeEach(async () => {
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
    workspaceRoutes = createEnterpriseDecisionViewRoutes(deps)
    readWorkspace = workspaceRoutes.decisionWorkspaceRead
    const response = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`,
        'POST',
        { dataMode: 'demo', expectedCaseRevisionId: view.revision.id },
      ),
      { organizationId: ORG_ID, caseId: view.decisionCase.id },
    )
    expect(response.status).toBe(201)
    fixed = response.body as StoredDecisionWorkflowEvaluation
  })
  const params = () => ({ organizationId: ORG_ID, caseId: view.decisionCase.id })
  const path = () =>
    `/api/organizations/${ORG_ID}/enterprise/views/decision-cases/${view.decisionCase.id}`
  const query = () => `dataMode=demo&evaluationRunId=${fixed.id}`
  const read = () => callRoute(readWorkspace, f.request(`${path()}?${query()}`), params())
  const detail = (graphId: string, pointId: string, extra = '') =>
    callRoute(
      workspaceRoutes.decisionGraphDetailRead,
      f.request(`${path()}/graphs/${graphId}/details?${query()}&pointId=${pointId}${extra}`),
      { ...params(), graphId },
    )
  it('현재 수집 범위를 고정 평가와 분리하고 추가 수집 상태가 바뀌어도 과거 금액을 유지한다', async () => {
    const before = (await read()).body as DecisionWorkspaceDto
    expect(before.freshness).toMatchObject({
      dataThrough: at,
      sourceStatus: 'reported',
      sourceCount: 1,
      hasMore: false,
      collectionBasis: 'fixed_evaluation_sources_current_checkpoints',
    })
    await ingest([bill], true)
    const after = (await read()).body as DecisionWorkspaceDto
    expect(after.freshness).toMatchObject({ dataThrough: at, hasMore: true })
    expect(after.freshness.reasonCodes).toContain('SOURCE_BACKLOG_PRESENT')
    expect(after.basis).toEqual(before.basis)
    expect(after.table).toEqual(before.table)
  })
  it('새 원천은 새 평가부터 수집 범위에 포함하고 가장 늦게 따라온 원천의 기준일을 표시한다', async () => {
    sourceId = `synthetic-${randomUUID()}`
    cursor = null
    const second = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'second-bill',
      kind: 'billing',
      data: {
        economicEventKey: 'second-bill',
        usageRecordKey: null,
        amount: '20',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    })
    await ingest([second], false, '2026-10-05T00:00:00.000Z')
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: second.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '추가 원천 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              { serviceId: service.service.id, serviceRevisionId: service.revision.id, share: '1' },
            ],
          },
        ],
      },
    })
    expect(((await read()).body as DecisionWorkspaceDto).freshness).toMatchObject({
      sourceCount: 1,
      dataThrough: at,
    })
    const response = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`,
        'POST',
        { dataMode: 'demo', expectedCaseRevisionId: view.revision.id },
      ),
      params(),
    )
    expect(response.status).toBe(201)
    fixed = response.body as StoredDecisionWorkflowEvaluation
    expect(((await read()).body as DecisionWorkspaceDto).freshness).toMatchObject({
      sourceCount: 2,
      dataThrough: '2026-10-05T00:00:00.000Z',
    })
  })
  it('공통 응답은 고정 기준안·그래프·표·상세 값과 근거를 공유하고 GET은 업무 행을 쓰지 않는다', async () => {
    const counts = async () => {
      const snapshots = []
      for (const table of [
        'tca_ledgers',
        'tca_evaluations',
        'enterprise_decision_evaluations',
        'enterprise_decision_records',
        'audit_events',
      ])
        snapshots.push(
          (
            await f.database.client.query(
              `select row_to_json(t)::text as value from ${table} t order by 1`,
            )
          ).rows,
        )
      return snapshots
    }
    const before = await counts()
    const writes = vi.spyOn(uow, 'writeSnapshot')
    const response = await read()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const payload = response.body as DecisionWorkspaceDto
    expect(payload.format).toBe('ai-cost-dashboard/decision-view')
    expect(payload.context.evaluationRunId).toBe(fixed.id)
    expect(payload.decisionCase.revision.id).toBe(fixed.caseRevisionId)
    expect(payload.basis.inputManifest).toEqual(fixed.document.result.inputManifest)
    const baseline = payload.table.find(
      (row) => row.alternativeRevisionId === payload.summary.baselineAlternativeRevisionId,
    )!
    expect(baseline.cost).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '60', currency: 'KRW' },
    })
    expect(payload.syntheticDependency).toBe(true)
    expect(payload.availability).toBe('partial')
    expect(payload.summary.fullTcaRanking).toBeNull()
    expect(
      payload.charts
        .filter((graph) => graph.status === 'not_available')
        .map((graph) => graph.graphId),
    ).toEqual(['G01', 'G02', 'G05'])
    for (const graphId of ['G03', 'G04']) {
      const graph = payload.charts.find((chart) => chart.graphId === graphId)!
      expect(graph.status === 'available' && graph.payload.points).toEqual(payload.table)
      const response = await detail(graphId, baseline.pointId)
      expect(response.status).toBe(200)
      const point = response.body as DecisionWorkspaceGraphDetailDto
      expect(point.point).toEqual(baseline)
      expect(point.basis).toEqual(payload.basis)
    }
    expect(payload.freshness).toMatchObject({
      headChanged: false,
      dataThrough: at,
      sourceStatus: 'reported',
    })
    expect(
      payload.actions.find((action) => action.actionId === 'evaluate_automatic'),
    ).toMatchObject({ available: true, requiresMutationRecheck: true })
    expect(await counts()).toEqual(before)
    expect(writes).not.toHaveBeenCalled()
  })
  it('다른 평가 point·graph·조직·mode와 중복 query를 고정 문맥 밖으로 조회할 수 없다', async () => {
    const baseline = view.revision.baselineAlternativeRevisionId!
    for (const graph of ['G01', 'G02', 'G05', 'G99'])
      expect((await detail(graph, baseline)).status).toBe(404)
    expect((await detail('G03', randomUUID())).status).toBe(404)
    expect((await detail('G03', baseline, '&pointId=' + baseline)).status).toBe(400)
    for (const extra of ['&dataMode=demo', '&evaluationRunId=' + fixed.id, '&unknown=value'])
      expect(
        (await callRoute(readWorkspace, f.request(`${path()}?${query()}${extra}`), params()))
          .status,
      ).toBe(400)
    expect(
      (await callRoute(readWorkspace, f.request(`${path()}?dataMode=demo`), params())).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          readWorkspace,
          f.request(`${path()}?${query().replace('demo', 'customer')}`),
          params(),
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(readWorkspace, f.request(`${path()}?${query()}`), {
          ...params(),
          organizationId: randomUUID(),
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(readWorkspace, f.request(`${path()}?${query()}`), {
          ...params(),
          caseId: randomUUID(),
        })
      ).status,
    ).toBe(404)
  })
  it('안건 개정·원천 정정 뒤에도 과거 이름과 금액은 고정되고 다른 평가 point는 거부한다', async () => {
    const before = (await read()).body as DecisionWorkspaceDto
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const revised = await callRoute(
      createEnterpriseDecisionRoutes(deps).caseRevise,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/revisions`,
        'POST',
        {
          ...caseFields,
          name: '새로운 안건 이름',
          expectedRevisionId: view.revision.id,
          expectedGeneration: view.decisionCase.generation,
        },
      ),
      params(),
    )
    expect(revised.status).toBe(201)
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, amount: '120' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    const current = revised.body as DecisionCaseViewDto
    const newSaved = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`,
        'POST',
        { dataMode: 'demo', expectedCaseRevisionId: current.revision.id },
      ),
      params(),
    )
    expect(newSaved.status).toBe(201)
    const newFixed = newSaved.body as StoredDecisionWorkflowEvaluation
    const after = (await read()).body as DecisionWorkspaceDto
    expect(after.basis).toEqual(before.basis)
    expect(after.table).toEqual(before.table)
    expect(after.decisionCase.revision).toEqual(before.decisionCase.revision)
    expect(after.decisionCase.alternatives).toEqual(before.decisionCase.alternatives)
    expect(after.freshness).toMatchObject({
      headChanged: true,
      currentCaseRevisionId: current.revision.id,
    })
    expect(after.actions.find((action) => action.actionId === 'evaluate_automatic')).toMatchObject({
      available: false,
      reasonCodes: ['CASE_HEAD_CHANGED'],
    })
    expect(
      (await detail('G03', newFixed.document.result.alternativeResults[0]!.alternativeRevisionId))
        .status,
    ).toBe(404)
  })
  it('현재 회원 권한 철회는 workspace와 point 상세 모두 금액을 차단한다', async () => {
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-10T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    for (const response of [
      await read(),
      await detail('G03', view.revision.baselineAlternativeRevisionId!),
    ]) {
      expect(response.status).toBe(404)
      expect(JSON.stringify(response.body)).not.toContain('knownPartial')
      expect(JSON.stringify(response.body)).not.toContain('tcaInputs')
    }
  })
  it('응답 준비 중 회원 권한이 철회되어도 이전 고정 값을 반환하지 않는다', async () => {
    const original = uow.readSnapshot.bind(uow)
    let calls = 0
    vi.spyOn(uow, 'readSnapshot').mockImplementation(async (work) => {
      const result = await original(work)
      if (++calls === 1)
        await f.database.client.query(
          "update memberships set status='removed', removed_at='2026-10-10T00:00:00Z' where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
      return result
    })
    const response = await read()
    expect(response.status).toBe(404)
    expect(JSON.stringify(response.body)).not.toContain('knownPartial')
  })
  it('현재 DB의 읽기 전용 역할은 고정 값은 읽되 자동 평가 action을 허용하지 않는다', async () => {
    await f.database.client.query(
      "update memberships set roles=array['budget_approver'] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const response = await read()
    expect(response.status).toBe(200)
    const payload = response.body as DecisionWorkspaceDto
    expect(
      payload.actions.find((action) => action.actionId === 'evaluate_automatic'),
    ).toMatchObject({ available: false, reasonCodes: ['CURRENT_WRITE_PERMISSION_REQUIRED'] })
    expect(
      payload.table.some(
        (point) => point.cost.status === 'unknown' && point.cost.knownPartial?.amount === '60',
      ),
    ).toBe(true)
    expect((await detail('G04', payload.summary.baselineAlternativeRevisionId)).status).toBe(200)
  })
  it('action 조회 뒤 청구 읽기 권한이 회수되면 workspace·상세의 파생 금액도 반환하지 않는다', async () => {
    const original = DrizzleEnterpriseCurrentAccessReader.prototype.requireReadAccess
    let revoke = false
    vi.spyOn(
      DrizzleEnterpriseCurrentAccessReader.prototype,
      'requireReadAccess',
    ).mockImplementation(async function (this: DrizzleEnterpriseCurrentAccessReader, request) {
      const actor = await original.call(this, request)
      if (request.action === 'enterprise.write') revoke = true
      return actor
    })
    const snapshot = uow.readSnapshot.bind(uow)
    vi.spyOn(uow, 'readSnapshot').mockImplementation(async (work) => {
      const result = await snapshot(work)
      if (revoke) {
        revoke = false
        await f.database.client.query(
          "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
      }
      return result
    })
    for (const request of [
      read,
      () => detail('G03', view.revision.baselineAlternativeRevisionId!),
    ]) {
      await f.database.client.query(
        "update memberships set roles=array['admin'] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      const response = await request()
      expect(response.status).toBe(403)
      expect(JSON.stringify(response.body)).not.toContain('knownPartial')
    }
  })
})
