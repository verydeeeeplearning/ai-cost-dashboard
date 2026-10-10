import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { AutomaticDecisionWorkflow } from '@/application/enterprise/use-cases/automatic-decision-workflow'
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
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { syntheticScenario } from '../../../support/application'
import { callRoute } from '../../../support/http'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
describe('서비스 자동 원장부터 기준안 고정 평가까지 실제 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  let automatic: ReturnType<typeof createAutomaticDecisionWorkflowRoutes>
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
  const params = () => ({ organizationId: ORG_ID, caseId: view.decisionCase.id })
  const path = () =>
    `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`
  const body = () => ({ dataMode: 'demo', expectedCaseRevisionId: view.revision.id })
  const run = (key: string = randomUUID(), input = body()) =>
    callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(path(), 'POST', input, key),
      params(),
    )
  it('자동 기준안만 저장하고 다른 대안은 미확인으로 남기며 정정 뒤 재전송은 원래 고정을 반환한다', async () => {
    const key = randomUUID()
    const first = await run(key)
    expect(first.status).toBe(201)
    const fixed = first.body as StoredDecisionWorkflowEvaluation
    const baseline = fixed.document.result.alternativeResults.find(
      (row) => row.alternativeRevisionId === view.revision.baselineAlternativeRevisionId,
    )!
    const candidate = fixed.document.result.alternativeResults.find((row) => row !== baseline)!
    expect(baseline.totalCost).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '60', currency: 'KRW' },
    })
    expect(candidate.totalCost).toMatchObject({ status: 'unknown' })
    expect(candidate.totalCost).not.toHaveProperty('knownPartial')
    expect(fixed.document.result.fullTcaRanking).toBeNull()
    expect(fixed.document.result.inputManifest.tcaInputs).toHaveLength(1)
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, amount: '120' },
    } as Partial<DecisionFact>)
    await ingest([bill])
    expect((await run(key)).body).toEqual(first.body)
    const next = await run()
    expect(next.status).toBe(201)
    const newFixed = next.body as StoredDecisionWorkflowEvaluation
    expect(newFixed.id).not.toBe(fixed.id)
    expect(
      newFixed.document.result.alternativeResults.find(
        (row) => row.alternativeRevisionId === baseline.alternativeRevisionId,
      )?.totalCost,
    ).toMatchObject({ knownPartial: { amount: '72' } })
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(2)
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-10T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const denied = await run(key)
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('knownPartial')
  })
  it('TCA 뒤 감사가 실패하면 원장·TCA·평가를 모두 롤백한다', async () => {
    const original = DrizzleAuditLog.prototype.append
    vi.spyOn(DrizzleAuditLog.prototype, 'append').mockImplementation(async function (
      this: DrizzleAuditLog,
      event,
    ) {
      if (event.action === 'enterprise.decision_evaluated') throw new Error('합성 감사 실패')
      return original.call(this, event)
    })
    expect((await run()).status).toBe(500)
    for (const table of ['tca_ledgers', 'tca_evaluations', 'enterprise_decision_evaluations'])
      expect((await f.database.client.query(`select id from ${table}`)).rows).toHaveLength(0)
  })
  it('자동·수동 고정은 같은 키와 automatic 접두어 키에서도 별도 평가 사건을 저장한다', async () => {
    const deps = {
      ...f.deps,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const manual = createEnterpriseDecisionRoutes(deps)
    for (const key of [randomUUID(), `automatic:${randomUUID()}`]) {
      const response = await run(key)
      expect(response.status).toBe(key.includes(':') ? 400 : 201)
      const automaticRecord = key.includes(':')
        ? await uow.writeSnapshot((tx) =>
            new AutomaticDecisionWorkflow({
              ...deps,
              createDefaultScenario: {
                execute: async () => ({ ok: true, value: syntheticScenario() }),
              },
            }).execute(
              context,
              {
                scope,
                caseId: view.decisionCase.id,
                expectedCaseRevisionId: view.revision.id,
                logicalCommandId: key,
                tcaEvaluations: [],
              },
              { now: () => at },
              tx,
            ),
          )
        : (response.body as StoredDecisionWorkflowEvaluation)
      const command = {
        ...body(),
        previewFingerprint: automaticRecord.document.fingerprint,
        tcaEvaluations: automaticRecord.document.result.inputManifest.tcaInputs.map(
          ({ alternativeRevisionId, runId, fingerprint }) => ({
            alternativeRevisionId,
            runId,
            fingerprint,
          }),
        ),
      }
      const saved = await callRoute(
        manual.decisionWorkflowFreeze,
        f.request(path().replace('/automatic', ''), 'POST', command, key),
        params(),
      )
      expect(saved.status).toBe(key.includes(':') ? 400 : 409)
      const direct = await uow.writeSnapshot((tx) =>
        new EnterpriseDecisions(deps).freezeWorkflow(
          context,
          { ...command, scope, caseId: view.decisionCase.id, logicalCommandId: key },
          { now: () => at },
          tx,
        ),
      )
      expect(direct.id).not.toBe(automaticRecord.id)
      expect(direct.document).toEqual(automaticRecord.document)
    }
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(4)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
  })
  it('기준안 중복 참조와 다른 모드를 저장 전에 거부한다', async () => {
    const rejected = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(path(), 'POST', {
        ...body(),
        tcaEvaluations: [
          {
            alternativeRevisionId: view.revision.baselineAlternativeRevisionId,
            runId: randomUUID(),
            fingerprint: 'a'.repeat(64),
          },
        ],
      }),
      params(),
    )
    expect(rejected.status).toBe(422)
    expect((await run(randomUUID(), { ...body(), dataMode: 'customer' })).status).toBe(422)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(0)
  })
  it('기본 시나리오 공급이 없거나 고정 참조가 위조되면 업무 저장 없이 거부한다', async () => {
    const deps = {
      ...f.deps,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const unavailable = createAutomaticDecisionWorkflowRoutes(deps)
    expect(
      (
        await callRoute(
          unavailable.decisionWorkflowAutomaticFreeze,
          f.request(path(), 'POST', body()),
          params(),
        )
      ).status,
    ).toBe(422)
    const candidate = view.alternatives.find(
      (row) => row.id !== view.revision.baselineAlternativeRevisionId,
    )!
    const forged = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(path(), 'POST', {
        ...body(),
        tcaEvaluations: [
          { alternativeRevisionId: candidate.id, runId: randomUUID(), fingerprint: 'a'.repeat(64) },
        ],
      }),
      params(),
    )
    expect(forged.status).toBe(404)
    for (const table of ['tca_ledgers', 'tca_evaluations', 'enterprise_decision_evaluations'])
      expect((await f.database.client.query(`select id from ${table}`)).rows).toHaveLength(0)
  })
  it('대문자 UUID를 정규화하고 고정 평가의 현재 권한을 재검사한다', async () => {
    const response = await callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(path(), 'POST', {
        ...body(),
        expectedCaseRevisionId: view.revision.id.toUpperCase(),
      }),
      { organizationId: ORG_ID.toUpperCase(), caseId: view.decisionCase.id.toUpperCase() },
    )
    expect(response.status).toBe(201)
  })
  it('안건 head 변경과 보관은 새 명령을 막고 과거 명령 재전송은 원래 평가를 유지한다', async () => {
    const key = randomUUID()
    const saved = await run(key)
    expect(saved.status).toBe(201)
    const deps = {
      ...f.deps,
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
      f.request(path().replace('/evaluations/workflow/automatic', '/revisions'), 'POST', {
        ...caseFields,
        name: '개정된 안건',
        expectedRevisionId: view.revision.id,
        expectedGeneration: view.decisionCase.generation,
      }),
      params(),
    )
    expect(revised.status).toBe(201)
    expect((await run()).status).toBe(409)
    expect((await run(key)).body).toEqual(saved.body)
    await f.database.client.query(
      "update enterprise_decision_cases set archived_at='2026-10-10T00:00:00Z' where id=$1",
      [view.decisionCase.id],
    )
    const current = revised.body as DecisionCaseViewDto
    expect(
      (await run(randomUUID(), { ...body(), expectedCaseRevisionId: current.revision.id })).status,
    ).toBe(409)
    expect((await run(key)).body).toEqual(saved.body)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(1)
  })
})
