import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createDecisionComparisonGraphRoutes } from '@/infrastructure/http/routes/enterprise-decision-comparison-graphs-api'
import {
  decisionComparisonGraphs,
  type DecisionComparisonGraphsDto,
} from '@/application/enterprise/mappers/decision-comparison-graphs'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { parseEnterpriseStoredDocument } from '@/infrastructure/persistence/enterprise-document-registry'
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
  let graphRoutes: ReturnType<typeof createDecisionComparisonGraphRoutes>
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
    graphRoutes = createDecisionComparisonGraphRoutes(deps)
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
  async function freezeStored() {
    const cost = await seedTca(),
      input = body([cost]),
      key = randomUUID()
    const preview = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', input),
      params(),
    )
    expect(preview.status).toBe(200)
    const command = { ...input, previewFingerprint: (preview.body as Preview).previewFingerprint }
    const url = path().replace('workflow-preview', 'workflow')
    const saved = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(url, 'POST', command, key),
      params(),
    )
    expect(saved.status).toBe(201)
    return { command, key, url, record: saved.body as StoredDecisionWorkflowEvaluation }
  }
  it('저장 평가의 그래프·표·상세는 같은 정밀 금액과 고정 근거를 읽고 권한 철회를 재검사한다', async () => {
    const saved = await freezeStored()
    const readParams = { ...params(), evaluationRunId: saved.record.id }
    const url = `${saved.url}/${saved.record.id}/comparison-graphs?dataMode=demo`
    const before = await f.database.client.query(
      'select payload::text from enterprise_decision_evaluations order by id',
    )
    const read = await callRoute(
      graphRoutes.decisionComparisonGraphsRead,
      f.request(url),
      readParams,
    )
    expect(read.status).toBe(200)
    expect(read.headers.get('Cache-Control')).toBe('private, no-store')
    const payload = read.body as DecisionComparisonGraphsDto
    expect(payload.table[0]?.cost).toEqual(
      saved.record.document.result.alternativeResults[0]?.totalCost,
    )
    expect(payload.table[0]?.costs.period_cost).toMatchObject({
      status: 'calculated',
      value: { amount: '54500000', currency: 'KRW' },
    })
    expect(
      payload.graphs.every(
        (graph) => JSON.stringify(graph.points) === JSON.stringify(payload.table),
      ),
    ).toBe(true)
    expect(payload.basis.inputManifest).toEqual(saved.record.document.result.inputManifest)
    expect(payload.fullTcaRanking).toBeNull()
    expect(payload.table[0]?.scenarioRange).toBeNull()
    expect(payload.table[0]?.quality.value).toBeNull()
    const limited = decisionComparisonGraphs({
      ...saved.record,
      document: {
        ...saved.record.document,
        result: {
          ...saved.record.document.result,
          alternativeResults: saved.record.document.result.alternativeResults.map((row) => ({
            ...row,
            totalCost: {
              status: 'unknown',
              reasonCode: 'MISSING_COST',
              missingFields: ['facility'],
              knownPartial: { amount: '123.4567890123456789', currency: 'KRW' },
            },
            comparability: {
              status: 'different',
              differences: [
                'CURRENCY_DIFFERENT',
                'PERIOD_DIFFERENT',
                'DENOMINATOR_QUANTITY_DIFFERENT',
                'TCA_BOUNDARY_SCOPE_DIFFERENT',
              ],
            },
            constraintResults: [
              { constraintId: randomUUID(), status: 'undetermined', required: true },
            ],
          })),
        },
      },
    })
    expect(limited.table[0]?.cost).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '123.4567890123456789' },
    })
    expect(limited.table[0]?.comparability.differences).toHaveLength(4)
    expect(limited.table[0]?.quality.constraintResults[0]?.status).toBe('undetermined')
    expect(limited.fullTcaRanking).toBeNull()
    const pointId = payload.table[0]!.pointId
    const detail = await callRoute(
      graphRoutes.decisionComparisonGraphsRead,
      f.request(`${url}&pointId=${pointId}`),
      readParams,
    )
    expect((detail.body as DecisionComparisonGraphsDto).table).toEqual([payload.table[0]])
    expect(
      (
        await callRoute(
          graphRoutes.decisionComparisonGraphsRead,
          f.request(`${url}&pointId=${randomUUID()}`),
          readParams,
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(
          graphRoutes.decisionComparisonGraphsRead,
          f.request(`${url}&dataMode=demo`),
          readParams,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          graphRoutes.decisionComparisonGraphsRead,
          f.request(url.replace('demo', 'customer')),
          readParams,
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await f.database.client.query(
          'select payload::text from enterprise_decision_evaluations order by id',
        )
      ).rows,
    ).toEqual(before.rows)
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-07T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    for (const path of [url, `${url}&pointId=${pointId}`]) {
      const denied = await callRoute(
        graphRoutes.decisionComparisonGraphsRead,
        f.request(path),
        readParams,
      )
      expect(denied.status).toBe(404)
      expect(JSON.stringify(denied.body)).not.toContain('54500000')
    }
  })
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
  it('공통 비교를 원자 고정하고 재전송·재조회에도 같은 문서와 원천을 보존한다', async () => {
    const cost = await seedTca(),
      input = body([cost])
    const preview = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', input),
      params(),
    )
    expect(preview.status).toBe(200)
    const command = { ...input, previewFingerprint: (preview.body as Preview).previewFingerprint }
    const freezePath = path().replace('workflow-preview', 'workflow'),
      key = randomUUID()
    const mismatch = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(freezePath, 'POST', { ...command, previewFingerprint: '0'.repeat(64) }),
      params(),
    )
    expect(mismatch.status).toBe(409)
    const saved = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(freezePath, 'POST', command, key),
      params(),
    )
    expect(saved.status).toBe(201)
    const record = saved.body as { id: string; document: Preview['document'] }
    expect(record.document).toEqual((preview.body as Preview).document)
    expect(parseEnterpriseStoredDocument(record.document)).toEqual(record.document)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowFreeze,
          f.request(freezePath, 'POST', command, key),
          params(),
        )
      ).body,
    ).toEqual(saved.body)
    const read = await callRoute(
      routes.decisionWorkflowEvaluationRead,
      f.request(`${freezePath}/${record.id}?dataMode=demo`),
      { ...params(), evaluationRunId: record.id },
    )
    expect(read.status).toBe(200)
    expect(read.body).toEqual(saved.body)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(1)
    expect(
      (await f.database.client.query('select id from enterprise_decision_records')).rows,
    ).toHaveLength(0)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.decision_evaluated'",
        )
      ).rows,
    ).toHaveLength(1)
    expect(
      (await f.database.client.query('select * from enterprise_decision_evaluation_tca_inputs'))
        .rows,
    ).toHaveLength(2)
    expect(
      (
        await callRoute(
          routes.decisionEvaluationRead,
          f.request(`${freezePath.replace('/workflow', '')}/${record.id}?dataMode=demo`),
          { ...params(), evaluationRunId: record.id },
        )
      ).status,
    ).toBe(404)
  })
  it('안건 개정과 멱등 만료 뒤에도 같은 명령은 과거 고정을 반환하고 본문 변경은 거부한다', async () => {
    const saved = await freezeStored()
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
          name: '다음 검토',
        },
      ),
      params(),
    )
    expect(revised.status).toBe(201)
    now = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowFreeze,
          f.request(saved.url, 'POST', saved.command, randomUUID()),
          params(),
        )
      ).status,
    ).toBe(409)
    const replay = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(saved.url, 'POST', saved.command, saved.key),
      params(),
    )
    expect(replay.status).toBe(201)
    expect(replay.body).toEqual(saved.record)
    expect(
      (
        await callRoute(
          routes.decisionWorkflowFreeze,
          f.request(
            saved.url,
            'POST',
            {
              ...saved.command,
              previewFingerprint: '1'.repeat(64),
            },
            saved.key,
          ),
          params(),
        )
      ).status,
    ).toBe(409)
    const read = await callRoute(
      routes.decisionWorkflowEvaluationRead,
      f.request(`${saved.url}/${saved.record.id}?dataMode=demo`),
      { ...params(), evaluationRunId: saved.record.id },
    )
    expect(read.body).toEqual(saved.record)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(1)
  })
  it('저장 결과의 현재 접근은 재전송·다른 조직·mode·안건에서도 우회할 수 없다', async () => {
    const saved = await freezeStored(),
      readParams = { ...params(), evaluationRunId: saved.record.id }
    const request = (mode = 'demo') => f.request(`${saved.url}/${saved.record.id}?dataMode=${mode}`)
    expect(
      (await callRoute(routes.decisionWorkflowEvaluationRead, request('customer'), readParams))
        .status,
    ).toBe(404)
    expect(
      (
        await callRoute(routes.decisionWorkflowEvaluationRead, request(), {
          ...readParams,
          organizationId: SECOND_ORG_ID,
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await callRoute(routes.decisionWorkflowEvaluationRead, request(), {
          ...readParams,
          caseId: randomUUID(),
        })
      ).status,
    ).toBe(404)
    await f.database.client.query(
      "update memberships set status='removed', removed_at='2026-10-07T00:00:00Z' where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      (await callRoute(routes.decisionWorkflowEvaluationRead, request(), readParams)).status,
    ).toBe(404)
    const replay = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(saved.url, 'POST', saved.command, saved.key),
      params(),
    )
    expect(replay.status).toBe(404)
    expect(JSON.stringify(replay.body)).not.toContain('54500000')
  })
  it('해시를 다시 만든 금액·합성 구분 위조와 미등록 아티팩트를 거부한다', async () => {
    const saved = await freezeStored()
    const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
    for (const kind of ['cost', 'synthetic', 'artifact'] as const) {
      const document = JSON.parse(JSON.stringify(saved.record.document))
      if (kind === 'cost')
        document.result.alternativeResults[0].costs.period_cost.value.amount = '1'
      if (kind === 'synthetic') document.result.syntheticDependency = false
      if (kind === 'artifact') {
        document.engineArtifactHash = '0'.repeat(64)
        document.result.inputManifest.engineArtifactHash = document.engineArtifactHash
      }
      document.inputManifestHash = sha(document.result.inputManifest)
      document.resultHash = sha(document.result)
      document.fingerprint = sha({
        engineVersion: document.engineVersion,
        inputManifestHash: document.inputManifestHash,
        resultHash: document.resultHash,
      })
      await expect(
        uow.writeSnapshot((tx) =>
          tx.evaluations.insertWorkflow({ ...saved.record, id: randomUUID(), document }),
        ),
      ).rejects.toMatchObject({
        code: kind === 'artifact' ? 'ENGINE_VERSION_UNAVAILABLE' : 'INTEGRITY_VIOLATION',
      })
    }
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(1)
  })
  it('고정 원천 연결의 다른 scope와 누락을 SQL·reader 양쪽에서 차단한다', async () => {
    const saved = await freezeStored()
    await expect(
      f.database.client.query(
        "update enterprise_decision_evaluation_tca_inputs set data_mode='customer' where evaluation_run_id=$1",
        [saved.record.id],
      ),
    ).rejects.toThrow()
    await f.database.client.query(
      'delete from enterprise_decision_evaluation_tca_inputs where evaluation_run_id=$1',
      [saved.record.id],
    )
    await expect(
      uow.readSnapshot((tx) => tx.evaluations.getWorkflowById(scope, saved.record.id)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('고정 삽입 뒤 감사가 실패하면 평가·원천 연결·멱등 완료를 함께 되돌린다', async () => {
    const cost = await seedTca(),
      input = body([cost])
    const preview = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', input),
      params(),
    )
    const command = { ...input, previewFingerprint: (preview.body as Preview).previewFingerprint }
    const write = uow.writeSnapshot.bind(uow)
    const spy = vi.spyOn(uow, 'writeSnapshot').mockImplementation((work) =>
      write((tx) =>
        work({
          ...tx,
          audit: {
            append: async () => {
              throw new Error('합성 감사 저장 실패')
            },
          },
        }),
      ),
    )
    const url = path().replace('workflow-preview', 'workflow'),
      key = randomUUID()
    const failed = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(url, 'POST', command, key),
      params(),
    )
    expect(failed.status).toBe(500)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select * from enterprise_decision_evaluation_tca_inputs'))
        .rows,
    ).toHaveLength(0)
    spy.mockRestore()
    expect(
      (
        await callRoute(
          routes.decisionWorkflowFreeze,
          f.request(url, 'POST', command, key),
          params(),
        )
      ).status,
    ).toBe(201)
  })
  it('고정 삽입 중 처리 허용 시각이 지나면 금액 반환과 저장을 모두 취소한다', async () => {
    const cost = await seedTca(),
      input = body([cost])
    const preview = await callRoute(
      routes.decisionWorkflowPreview,
      f.request(path(), 'POST', input),
      params(),
    )
    const expiry = new Date(HTTP_NOW.getTime() + 1000),
      source = TcaEvaluations.prototype.readForDecision
    vi.spyOn(TcaEvaluations.prototype, 'readForDecision').mockImplementation(async function (
      this: TcaEvaluations,
      context,
      ...args
    ) {
      if (context.now >= expiry) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return source.call(this, context, ...args)
    })
    const insert = DrizzleEnterpriseEvaluationRepository.prototype.insertWorkflow
    vi.spyOn(DrizzleEnterpriseEvaluationRepository.prototype, 'insertWorkflow').mockImplementation(
      async function (this: DrizzleEnterpriseEvaluationRepository, record) {
        await insert.call(this, record)
        now = expiry
      },
    )
    const response = await callRoute(
      routes.decisionWorkflowFreeze,
      f.request(path().replace('workflow-preview', 'workflow'), 'POST', {
        ...input,
        previewFingerprint: (preview.body as Preview).previewFingerprint,
      }),
      params(),
    )
    expect(response.status).toBe(403)
    expect(JSON.stringify(response.body)).not.toContain('54500000')
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select * from enterprise_decision_evaluation_tca_inputs'))
        .rows,
    ).toHaveLength(0)
  })
})
