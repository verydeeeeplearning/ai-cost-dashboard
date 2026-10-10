import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { fixture } from '../../../unit/domain/tca/ledger-fixture'
import { createProjectHttpFixture, HTTP_NOW } from '../../../support/project-http'
import { syntheticScenario } from '../../../support/application'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'

type Preview = Awaited<ReturnType<EnterpriseDecisions['previewWorkflow']>>
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const period = fixture().boundary.period
describe('고정 TCA에서 안건 비교까지 실제 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseDecisionRoutes>
  let view: DecisionCaseViewDto
  let target: { type: 'service'; serviceId: string; serviceRevisionId: string }
  let fields: DecisionCaseFieldsDto
  let now: Date
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    now = HTTP_NOW
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      requestNow: () => now,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    routes = createEnterpriseDecisionRoutes(deps)
    const service = await callRoute(
      createEnterpriseServiceRoutes(deps).servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '합성 문의 운영',
        purpose: '공통 평가',
        ownerRole: '운영 책임자',
        consumerScope: '시연',
        effectivePeriod: period,
      }),
      { organizationId: ORG_ID },
    )
    expect(service.status).toBe(201)
    const saved = service.body as { service: { id: string }; revision: { id: string } }
    target = { type: 'service', serviceId: saved.service.id, serviceRevisionId: saved.revision.id }
    fields = {
      name: '같은 업무 대안',
      purpose: '고정 비용 비교',
      decisionType: 'operating_model',
      ownerRole: '검토 책임자',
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
      routes.casesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/decision-cases`, 'POST', {
        dataMode: 'demo',
        ...fields,
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    view = created.body as DecisionCaseViewDto
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f.database.close()
  })
  async function seedTca(recognitionBasis: 'nominal_cash' | 'period_cost' = 'period_cost') {
    const data = fixture(),
      ids = new Map<string, string>()
    const id = (key: string) => {
      if (!ids.has(key)) ids.set(key, randomUUID())
      return ids.get(key)!
    }
    const metadata = (
      row: typeof data.boundary | typeof data.ledger | (typeof data.ledger.lines)[number],
    ) => ({
      ...scope,
      id: id(row.id),
      entityId: id(row.entityId),
      createdBy: USER_ID,
    })
    const rawBoundary = { ...data.boundary, ...metadata(data.boundary), target, recognitionBasis }
    const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
    const lines = data.ledger.lines.map((row) => {
      const value = {
        ...row,
        ...metadata(row),
        boundaryRevisionId: boundary.id,
        economicEventId: id(row.economicEventId),
        includedInLineId: row.includedInLineId === null ? null : id(row.includedInLineId),
      }
      return { ...value, payloadHash: computeTcaRevisionHash(value) }
    })
    const rawLedger = {
      ...data.ledger,
      ...metadata(data.ledger),
      boundaryRevisionId: boundary.id,
      lines,
    }
    const ledger = { ...rawLedger, payloadHash: computeTcaRevisionHash(rawLedger) }
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...scope,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    const document = await evaluateTca({ input: scenario, boundary, ledger }, f.deps.hasher)
    const record = {
      ...scope,
      id: randomUUID(),
      createdBy: USER_ID,
      createdAt: '2026-10-07T00:00:00Z',
      document,
    }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
      await tx.costLedgers.saveLedgerRevision(scope, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.tcaEvaluations.insert(record)
    })
    return record
  }
  const params = () => ({ organizationId: ORG_ID, caseId: view.decisionCase.id })
  const path = () =>
    `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow-preview`
  function body(refs: readonly { id: string; document: { fingerprint: string } }[]) {
    return {
      dataMode: 'demo',
      expectedCaseRevisionId: view.revision.id,
      tcaEvaluations: view.alternatives.flatMap((alternative) =>
        refs.map((r) => ({
          alternativeRevisionId: alternative.id,
          runId: r.id,
          fingerprint: r.document.fingerprint,
        })),
      ),
    }
  }
  it('실제 고정 원장의 현금·기간 원가를 분리하고 반복 해시·원본 행을 보존한다', async () => {
    const costs = [await seedTca(), await seedTca('nominal_cash')]
    const before = await f.database.client.query(
      'select document::text from tca_evaluations order by id',
    )
    const first = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body(costs)),
      params(),
    )
    expect(first.status).toBe(200)
    const result = (first.body as Preview).document.result
    expect(result.alternativeResults[0]?.costs).toMatchObject({
      cash: { status: 'calculated', value: { amount: '82000000', currency: 'KRW' } },
      period_cost: { status: 'calculated', value: { amount: '54500000', currency: 'KRW' } },
      commitment: { status: 'unknown' },
      incremental: { status: 'unknown' },
      avoidable: { status: 'unknown' },
    })
    expect(result.fullTcaRanking).toBeNull()
    expect(result.syntheticDependency).toBe(true)
    expect(result.inputManifest.tcaInputs).toHaveLength(4)
    const repeated = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body([...costs].reverse())),
      params(),
    )
    expect(repeated.body).toEqual(first.body)
    expect(
      (await f.database.client.query('select document::text from tca_evaluations order by id'))
        .rows,
    ).toEqual(before.rows)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_decision_records')).rows,
    ).toHaveLength(0)
  })
  it('다른 조직·모드·대안과 지문 위조를 거부한다', async () => {
    const cost = await seedTca(),
      valid = body([cost])
    const bad = {
      ...valid,
      tcaEvaluations: valid.tcaEvaluations.map((r) => ({ ...r, fingerprint: '0'.repeat(64) })),
    }
    expect(
      (await callRoute(routes.decisionWorkflowPreview, f.request(path(), 'POST', bad), params()))
        .status,
    ).toBe(409)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', { ...valid, dataMode: 'customer' }),
          params(),
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(routes.decisionWorkflowPreview, f.request(path(), 'POST', valid), {
          ...params(),
          organizationId: SECOND_ORG_ID,
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', {
            ...valid,
            tcaEvaluations: [{ ...valid.tcaEvaluations[0]!, alternativeRevisionId: randomUUID() }],
          }),
          params(),
        )
      ).status,
    ).toBe(404)
  })
  it('회원 권한이 철회되면 같은 요청과 같은 멱등 키에서도 금액을 반환하지 않는다', async () => {
    const cost = await seedTca(),
      key = randomUUID()
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', body([cost]), key),
          params(),
        )
      ).status,
    ).toBe(200)
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-07T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const denied = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body([cost]), key),
      params(),
    )
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('54500000')
  })
  it('빈 참조는 미확인으로 표시하고 수기 금액·중복 기준·외부 Origin을 거부한다', async () => {
    const empty = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body([])),
      params(),
    )
    expect(empty.status).toBe(200)
    expect((empty.body as Preview).document.result.alternativeResults[0]?.totalCost.status).toBe(
      'unknown',
    )
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', { ...body([]), totalCost: '1' }),
          params(),
        )
      ).status,
    ).toBe(400)
    const cost = await seedTca()
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', body([cost, cost])),
          params(),
        )
      ).status,
    ).toBe(422)
    const request = f.request(path(), 'POST', body([cost]))
    request.headers.set('Origin', 'https://different.test')
    expect((await callRoute(routes.decisionWorkflowPreview, request, params())).status).toBe(403)
  })
  it('응답 직전 새 snapshot에서 철회된 권한을 다시 검사한다', async () => {
    const cost = await seedTca(),
      read = uow.readSnapshot.bind(uow)
    vi.spyOn(uow, 'readSnapshot').mockImplementationOnce(async (work) => {
      const result = await read(work)
      await f.database.client.query(
        "update memberships set status='removed', removed_at='2026-10-07T00:00:00Z' where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      return result
    })
    const denied = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body([cost])),
      params(),
    )
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('54500000')
  })
  it('안건이 개정되면 이전 head를 현재 비교로 사용하지 않는다', async () => {
    const cost = await seedTca()
    const revised = await callRoute(
      routes.caseRevise,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/revisions`,
        'POST',
        {
          dataMode: 'demo',
          expectedRevisionId: view.revision.id,
          expectedGeneration: view.decisionCase.generation,
          ...fields,
          name: '새 비교 조건',
        },
      ),
      params(),
    )
    expect(revised.status).toBe(201)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowPreview,
          f.request(path(), 'POST', body([cost])),
          params(),
        )
      ).status,
    ).toBe(409)
  })
  it('응답 검사에서는 요청 시작 시각 대신 현재 시각으로 원천을 처리한다', async () => {
    const cost = await seedTca(),
      read = uow.readSnapshot.bind(uow)
    const expiry = new Date(HTTP_NOW.getTime() + 1000)
    const original = TcaEvaluations.prototype.readForDecision
    // 시간 전달 시험입니다. 실제 원천 권리 판정은 enterprise-tca의 SQL 시험을 따릅니다.
    vi.spyOn(TcaEvaluations.prototype, 'readForDecision').mockImplementation(async function (
      this: TcaEvaluations,
      context,
      ...args
    ) {
      if (context.now >= expiry) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return original.call(this, context, ...args)
    })
    vi.spyOn(uow, 'readSnapshot').mockImplementationOnce(async (work) => {
      const result = await read(work)
      now = expiry
      return result
    })
    const denied = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', body([cost])),
      params(),
    )
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain('54500000')
  })
})
