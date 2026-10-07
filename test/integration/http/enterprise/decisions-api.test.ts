import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import { createProjectHttpFixture, HTTP_NOW } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const period = {
  start: '2026-10-01T00:00:00Z',
  end: '2026-11-01T00:00:00Z',
  timeZone: 'Asia/Seoul',
}
const path = `/api/organizations/${ORG_ID}/enterprise/decision-cases`
describe('전사 안건·평가·선택 HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let routes: ReturnType<typeof createEnterpriseDecisionRoutes>
  let fields: DecisionCaseFieldsDto
  let clock: Date
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    clock = HTTP_NOW
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const dependencies = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      requestNow: () => clock,
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
      }),
    }
    routes = createEnterpriseDecisionRoutes(dependencies)
    const services = createEnterpriseServiceRoutes(dependencies)
    const created = await callRoute(
      services.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '문의',
        purpose: '문의 완료',
        ownerRole: '업무 책임자',
        consumerScope: '고객',
        effectivePeriod: period,
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const service = created.body as { service: { id: string }; revision: { id: string } }
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    fields = {
      name: '문의 운영 선택',
      purpose: '비용과 완료 결과 검토',
      decisionType: 'operating_model',
      ownerRole: '운영 책임자',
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
      baselineKey: 'human',
      candidates: ['human', 'api'].map((key) => ({
        key,
        name: key === 'human' ? '현재 운영' : 'AI 운영',
        changeType: key === 'human' ? 'human' : 'api',
        period,
        costCoverage: 'unknown',
        missingCostFields: ['cost_boundary'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        assumptions: [],
        evidence: [],
        components: [
          {
            target,
            execution: null,
            period,
            humanMinutes: '160000',
            costLines: [
              {
                economicEventKey: key,
                sourceLineKey: 'manual_cost',
                recognitionBasis: 'period_cost',
                period,
                inclusion: 'included',
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: { status: 'calculated', value: { amount: '4000000', currency: 'KRW' } },
              },
            ],
          },
        ],
      })),
    }
  })
  afterEach(async () => f.database.close())
  const params = (caseId?: string) => ({
    organizationId: ORG_ID,
    ...(caseId === undefined ? {} : { caseId }),
  })
  async function create(key = randomUUID()) {
    const result = await callRoute(
      routes.casesCreate,
      f.request(path, 'POST', { dataMode: 'demo', ...fields }, key),
      params(),
    )
    expect(result.status).toBe(201)
    return result.body as DecisionCaseViewDto
  }
  it('서버 메타데이터를 거부하고 안건과 모든 대안을 원자 저장한다', async () => {
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(path, 'POST', { dataMode: 'demo', ...fields, createdBy: randomUUID() }),
        params(),
      ),
    ).toMatchObject({ status: 400 })
    const view = await create()
    expect(view.alternatives).toHaveLength(2)
    expect(
      view.alternatives.every((alternative) => alternative.caseRevisionId === view.revision.id),
    ).toBe(true)
    expect(view.currentDecisionRecordId).toBeNull()
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${view.decisionCase.id}?dataMode=demo`),
        params(view.decisionCase.id),
      ),
    ).toMatchObject({ status: 200, body: view })
  })
  it('미리보기는 저장하지 않고 지문이 같은 재계산만 고정한다', async () => {
    const view = await create()
    const input = { dataMode: 'demo', expectedCaseRevisionId: view.revision.id }
    const preview = await callRoute(
      routes.decisionPreview,
      f.request(`${path}/${view.decisionCase.id}/evaluations/preview`, 'POST', input),
      params(view.decisionCase.id),
    )
    expect(preview.status).toBe(200)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
    const fingerprint = (preview.body as { previewFingerprint: string }).previewFingerprint
    expect(
      await callRoute(
        routes.decisionFreeze,
        f.request(`${path}/${view.decisionCase.id}/evaluations`, 'POST', {
          ...input,
          previewFingerprint: '0'.repeat(64),
        }),
        params(view.decisionCase.id),
      ),
    ).toMatchObject({ status: 409 })
    expect(
      await callRoute(
        routes.decisionFreeze,
        f.request(`${path}/${view.decisionCase.id}/evaluations`, 'POST', {
          ...input,
          previewFingerprint: fingerprint,
        }),
        params(view.decisionCase.id),
      ),
    ).toMatchObject({ status: 201 })
    expect(
      (await f.database.client.query('select id from enterprise_decision_records')).rows,
    ).toHaveLength(0)
  })
  it('멱등 만료 뒤 같은 생성은 재사용하고 다른 본문은 거부한다', async () => {
    const key = randomUUID()
    const first = await create(key)
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    const replay = await create(key)
    expect(replay.revision.id).toBe(first.revision.id)
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(path, 'POST', { dataMode: 'demo', ...fields, name: '다른 안건' }, key),
        params(),
      ),
    ).toMatchObject({ status: 409 })
    expect(
      (await f.database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(1)
  })
  it('객체 키 순서는 무시하고 후보 순서 변경은 다른 원자 명령으로 판정한다', async () => {
    const key = randomUUID()
    const view = await create(key)
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    const reversedKeys = Object.fromEntries(
      Object.entries({ dataMode: 'demo', ...fields }).reverse(),
    )
    expect(
      await callRoute(routes.casesCreate, f.request(path, 'POST', reversedKeys, key), params()),
    ).toMatchObject({ status: 201, body: { revision: { id: view.revision.id } } })
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000)
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(
          path,
          'POST',
          { dataMode: 'demo', ...fields, candidates: [...fields.candidates].reverse() },
          key,
        ),
        params(),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
  })
  it('만료 후 후보 별칭이나 원본 금액 문자열을 바꾼 명령도 같은 키로 재사용하지 못한다', async () => {
    const key = randomUUID()
    await create(key)
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    const renamed = fields.candidates.map((candidate) => ({
      ...candidate,
      key: `${candidate.key}-renamed`,
    }))
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(
          path,
          'POST',
          { dataMode: 'demo', ...fields, baselineKey: 'human-renamed', candidates: renamed },
          key,
        ),
        params(),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000)
    const candidates = fields.candidates.map((candidate) => ({
      ...candidate,
      components: candidate.components.map((component) => ({
        ...component,
        costLines: component.costLines.map((line) => ({
          ...line,
          cost: { status: 'calculated', value: { amount: '4000000.0', currency: 'KRW' } },
        })),
      })),
    }))
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(path, 'POST', { dataMode: 'demo', ...fields, candidates }, key),
        params(),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
  })
  it('고정 평가와 선택은 분리하며 만료된 첫 선택 재전송은 새 사건을 만들지 않는다', async () => {
    const view = await create()
    const caseId = view.decisionCase.id
    const input = { dataMode: 'demo', expectedCaseRevisionId: view.revision.id }
    const preview = await callRoute(
      routes.decisionPreview,
      f.request(`${path}/${caseId}/evaluations/preview`, 'POST', input),
      params(caseId),
    )
    const freezeKey = randomUUID()
    const freezeBody = {
      ...input,
      previewFingerprint: (preview.body as { previewFingerprint: string }).previewFingerprint,
    }
    const frozen = await callRoute(
      routes.decisionFreeze,
      f.request(`${path}/${caseId}/evaluations`, 'POST', freezeBody, freezeKey),
      params(caseId),
    )
    expect(frozen.status).toBe(201)
    const evaluationRunId = (frozen.body as { id: string }).id
    const recordBody = {
      ...input,
      evaluationRunId,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'defer',
      selectedAlternativeRevisionId: null,
      reason: '근거 확보 뒤 재검토',
      conditions: ['완료 결과 측정'],
    }
    const recordKey = randomUUID()
    const send = () =>
      callRoute(
        routes.decisionRecord,
        f.request(`${path}/${caseId}/decisions`, 'POST', recordBody, recordKey),
        params(caseId),
      )
    const first = await send()
    expect(first.status).toBe(201)
    expect(await send()).toMatchObject({ status: 201, body: first.body })
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    expect(await send()).toMatchObject({ status: 201, body: first.body })
    expect(
      await callRoute(
        routes.decisionFreeze,
        f.request(`${path}/${caseId}/evaluations`, 'POST', freezeBody, freezeKey),
        params(caseId),
      ),
    ).toMatchObject({ status: 201, body: frozen.body })
    const firstId = (first.body as { id: string }).id
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000)
    expect(
      await callRoute(
        routes.decisionRecord,
        f.request(
          `${path}/${caseId}/decisions`,
          'POST',
          { ...recordBody, expectedCurrentDecisionRecordId: firstId },
          recordKey,
        ),
        params(caseId),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
    const next = await callRoute(
      routes.decisionRecord,
      f.request(`${path}/${caseId}/decisions`, 'POST', {
        ...recordBody,
        expectedCurrentDecisionRecordId: firstId,
      }),
      params(caseId),
    )
    expect(next).toMatchObject({ status: 201, body: { supersedesRecordId: firstId } })
    expect(
      (await f.database.client.query('select id from enterprise_decision_records')).rows,
    ).toHaveLength(2)
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(1)
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${caseId}?dataMode=demo`),
        params(caseId),
      ),
    ).toMatchObject({ body: { currentDecisionRecordId: (next.body as { id: string }).id } })
    expect(
      await callRoute(
        routes.decisionRecordRead,
        f.request(`${path}/${caseId}/decisions/${firstId}?dataMode=demo`),
        { ...params(caseId), recordId: firstId },
      ),
    ).toMatchObject({ status: 200, body: first.body })
  })
  it('대안 서버 라벨·관측 신뢰도 위조를 거부하고 실패 후보는 모두 롤백한다', async () => {
    const first = fields.candidates[0]!
    for (const candidate of [
      { ...first, syntheticDependency: false },
      {
        ...first,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED', confidence: 'observed' },
      },
      {
        ...first,
        components: first.components.map((component) => ({
          ...component,
          costLines: component.costLines.map((line) => ({
            ...line,
            provenance: { sourceKind: 'telemetry', syntheticDependency: false },
          })),
        })),
      },
    ]) {
      expect(
        await callRoute(
          routes.casesCreate,
          f.request(path, 'POST', {
            dataMode: 'demo',
            ...fields,
            candidates: [candidate, fields.candidates[1]],
          }),
          params(),
        ),
      ).toMatchObject({ status: 400 })
    }
    const badCurrency = {
      ...fields.candidates[1]!,
      components: fields.candidates[1]!.components.map((component) => ({
        ...component,
        costLines: component.costLines.map((line) => ({
          ...line,
          cost: { status: 'calculated', value: { amount: '4', currency: 'USD' } },
        })),
      })),
    }
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(path, 'POST', { dataMode: 'demo', ...fields, candidates: [first, badCurrency] }),
        params(),
      ),
    ).toMatchObject({ status: 422 })
    expect(
      (await f.database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_decision_alternative_revisions'))
        .rows,
    ).toHaveLength(0)
  })
  it('고정 조회는 과거 개정을 유지하고 개정 CAS와 현재 재전송 권한을 검사한다', async () => {
    await f.role('editor')
    const view = await create()
    const caseId = view.decisionCase.id
    const command = {
      dataMode: 'demo',
      ...fields,
      name: '수정한 운영 선택',
      expectedRevisionId: view.revision.id,
      expectedGeneration: 1,
    }
    const key = randomUUID()
    const revised = await callRoute(
      routes.caseRevise,
      f.request(`${path}/${caseId}/revisions`, 'POST', command, key),
      params(caseId),
    )
    expect(revised.status).toBe(201)
    expect(
      await callRoute(
        routes.caseRevise,
        f.request(`${path}/${caseId}/revisions`, 'POST', command),
        params(caseId),
      ),
    ).toMatchObject({ status: 409 })
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${caseId}?dataMode=demo&revisionId=${view.revision.id}`),
        params(caseId),
      ),
    ).toMatchObject({ status: 200, body: { revision: view.revision } })
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    expect(
      await callRoute(
        routes.caseRevise,
        f.request(`${path}/${caseId}/revisions`, 'POST', command, key),
        params(caseId),
      ),
    ).toMatchObject({
      status: 201,
      body: { revision: { id: (revised.body as DecisionCaseViewDto).revision.id } },
    })
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000)
    expect(
      await callRoute(
        routes.caseRevise,
        f.request(
          `${path}/${caseId}/revisions`,
          'POST',
          {
            ...command,
            expectedRevisionId: (revised.body as DecisionCaseViewDto).revision.id,
            expectedGeneration: 2,
          },
          key,
        ),
        params(caseId),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
    await f.role('viewer')
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000)
    expect(
      await callRoute(
        routes.caseRevise,
        f.request(`${path}/${caseId}/revisions`, 'POST', command, key),
        params(caseId),
      ),
    ).toMatchObject({ status: 403 })
    expect(
      await callRoute(
        routes.decisionPreview,
        f.request(`${path}/${caseId}/evaluations/preview`, 'POST', {
          dataMode: 'demo',
          expectedCaseRevisionId: (revised.body as DecisionCaseViewDto).revision.id,
        }),
        params(caseId),
      ),
    ).toMatchObject({ status: 200 })
  })
  it('구형 계산의 분류 누락을 차단하며 쓰기 중지 상태에서도 목록·고정 조회를 제공한다', async () => {
    const view = await create()
    const nextView = await create()
    const first = await callRoute(
      routes.casesList,
      f.request(`${path}?dataMode=demo&limit=1`),
      params(),
    )
    expect(first.status).toBe(200)
    const nextCursor = (first.body as { nextCursor: string }).nextCursor
    expect(nextCursor).toBeTypeOf('string')
    expect(
      await callRoute(
        routes.casesList,
        f.request(`${path}?dataMode=customer&cursor=${nextCursor}`),
        params(),
      ),
    ).toMatchObject({ status: 400 })
    const second = await callRoute(
      routes.casesList,
      f.request(`${path}?dataMode=demo&limit=1&cursor=${nextCursor}`),
      params(),
    )
    expect(second).toMatchObject({
      status: 200,
      body: { items: expect.any(Array), nextCursor: null },
    })
    const firstId = (first.body as { items: DecisionCaseViewDto[] }).items[0]!.decisionCase.id
    const secondId = (second.body as { items: DecisionCaseViewDto[] }).items[0]!.decisionCase.id
    expect(new Set([firstId, secondId])).toEqual(
      new Set([view.decisionCase.id, nextView.decisionCase.id]),
    )
    await f.scenario((await f.project()).id)
    const row = (
      await f.database.client.query<{ id: string; revision_id: string; result_hash: string }>(
        "select id,revision_id,result_hash from calculation_runs where status='completed' limit 1",
      )
    ).rows[0]!
    const candidate = {
      ...fields.candidates[0]!,
      components: fields.candidates[0]!.components.map((component) => ({
        ...component,
        execution: {
          kind: 'calculation_run',
          calculationRunId: row.id,
          scenarioRevisionId: row.revision_id,
          resultHash: row.result_hash,
        },
      })),
    }
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(path, 'POST', {
          dataMode: 'demo',
          ...fields,
          candidates: [candidate, fields.candidates[1]],
        }),
        params(),
      ),
    ).toMatchObject({ status: 422, body: { code: 'UNSUPPORTED_SCHEMA_VERSION' } })
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const disabled = createEnterpriseDecisionRoutes({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities(),
    })
    expect(
      await callRoute(
        disabled.casesCreate,
        f.request(path, 'POST', { dataMode: 'demo', ...fields }),
        params(),
      ),
    ).toMatchObject({ status: 422, body: { code: 'ENGINE_VERSION_UNAVAILABLE' } })
    expect(
      await callRoute(
        disabled.caseRead,
        f.request(`${path}/${view.decisionCase.id}?dataMode=demo`),
        params(view.decisionCase.id),
      ),
    ).toMatchObject({ status: 200 })
  })
})
