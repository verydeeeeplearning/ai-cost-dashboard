import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { mkdir, writeFile } from 'node:fs/promises'
import { canonicalJson } from '@/application/mappers/canonical-json'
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
describe('기준안 없는 초안의 서버 저장·재방문·명시적 선택', () => {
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
  it('누락 별칭과 명시적 null을 자동 대체 없이 저장하고 다음 입력을 반환한다', async () => {
    for (const baselineKey of ['missing', null]) {
      fields = { ...fields, baselineKey }
      const view = await create()
      expect(view.revision).toMatchObject({ state: 'draft', baselineAlternativeRevisionId: null })
      const revisited = await callRoute(
        routes.caseRead,
        f.request(`${path}/${view.decisionCase.id}?dataMode=demo`),
        params(view.decisionCase.id),
      )
      expect(revisited).toMatchObject({
        status: 200,
        body: {
          revision: { baselineAlternativeRevisionId: null },
          readiness: {
            status: 'undetermined',
            reasonCode: 'BASELINE_MISSING',
            nextInput: {
              field: 'baselineAlternativeRevisionId',
              action: 'select_baseline_alternative',
              candidateAlternativeRevisionIds: view.revision.alternativeRevisionIds,
            },
            fixedEvaluation: { status: 'blocked', reasonCode: 'BASELINE_MISSING' },
          },
        },
      })
    }
  })
  it('안내를 받은 뒤 명시적 기준안을 선택해 새 개정만 고정하며 과거 초안 bytes를 보존한다', async () => {
    fields = { ...fields, baselineKey: null }
    const draft = await create()
    const stored = async () =>
      (
        await f.database.client.query(
          'select payload::text from enterprise_decision_case_revisions where id=$1',
          [draft.revision.id],
        )
      ).rows
    const before = await stored()
    const input = { dataMode: 'demo', expectedCaseRevisionId: draft.revision.id }
    for (const [handler, suffix, body] of [
      [routes.decisionPreview, '/evaluations/preview', input],
      [routes.decisionFreeze, '/evaluations', { ...input, previewFingerprint: '0'.repeat(64) }],
    ] as const) {
      const result = await callRoute(
        handler,
        f.request(`${path}/${draft.decisionCase.id}${suffix}`, 'POST', body),
        params(draft.decisionCase.id),
      )
      expect(result).toMatchObject({
        status: 409,
        body: {
          code: 'VALIDATION_REQUIRED',
          details: {
            readiness: {
              status: 'undetermined',
              reasonCode: 'BASELINE_MISSING',
              draftDisposition: 'preserve',
              nextInput: { action: 'select_baseline_alternative' },
            },
          },
        },
      })
    }
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
    const explicit = await callRoute(
      routes.caseRevise,
      f.request(`${path}/${draft.decisionCase.id}/revisions`, 'POST', {
        dataMode: 'demo',
        ...fields,
        baselineKey: fields.candidates[1]!.key,
        candidates: fields.candidates.map((candidate, index) => ({
          ...candidate,
          alternativeId: draft.alternatives[index]!.entityId,
        })),
        expectedRevisionId: draft.revision.id,
        expectedGeneration: draft.decisionCase.generation,
      }),
      params(draft.decisionCase.id),
    )
    expect(explicit.status).toBe(201)
    const ready = explicit.body as DecisionCaseViewDto
    expect(ready.revision.baselineAlternativeRevisionId).toBe(ready.alternatives[1]!.id)
    expect(ready.revision.state).toBe('reviewing')
    const readyInput = { dataMode: 'demo', expectedCaseRevisionId: ready.revision.id }
    const preview = await callRoute(
      routes.decisionPreview,
      f.request(`${path}/${ready.decisionCase.id}/evaluations/preview`, 'POST', readyInput),
      params(ready.decisionCase.id),
    )
    expect(preview.status).toBe(200)
    const fixed = await callRoute(
      routes.decisionFreeze,
      f.request(`${path}/${ready.decisionCase.id}/evaluations`, 'POST', {
        ...readyInput,
        previewFingerprint: (preview.body as { previewFingerprint: string }).previewFingerprint,
      }),
      params(ready.decisionCase.id),
    )
    expect(fixed.status).toBe(201)
    const after = await stored()
    expect(after).toEqual(before)
    const artifactDirectory = enterpriseTestArtifactDirectory('decision-readiness')
    await mkdir(artifactDirectory, { recursive: true })
    await writeFile(
      artifactDirectory + '/fixed-flow.json',
      canonicalJson({
        dataMode: 'demo',
        syntheticDependency: true,
        actualCustomer: false,
        draft,
        ready,
        preview,
        fixed,
        before,
        after,
        expectedBaselineRevisionId: ready.alternatives[1]!.id,
      }) + '\n',
      'utf8',
    )
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${draft.decisionCase.id}?dataMode=demo&revisionId=${draft.revision.id}`),
        params(draft.decisionCase.id),
      ),
    ).toMatchObject({
      status: 200,
      body: { revision: { baselineAlternativeRevisionId: null, state: 'draft' } },
    })
  })
  it('명시적인 외부 UUID 기준안은 누락 초안으로 숨기지 않고 원자 거부한다', async () => {
    const response = await callRoute(
      routes.casesCreate,
      f.request(path, 'POST', { dataMode: 'demo', ...fields, baselineKey: randomUUID() }),
      params(),
    )
    expect(response).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    expect(
      (await f.database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(0)
  })
  it('초안의 같은 명령은 재사용하고 다른 누락 별칭은 멱등 만료 뒤에도 거부한다', async () => {
    fields = { ...fields, baselineKey: 'missing' }
    const key = randomUUID()
    const first = await create(key)
    clock = new Date(HTTP_NOW.getTime() + 25 * 60 * 60 * 1000)
    expect((await create(key)).revision.id).toBe(first.revision.id)
    expect(
      await callRoute(
        routes.casesCreate,
        f.request(
          path,
          'POST',
          { dataMode: 'demo', ...fields, baselineKey: 'another-missing' },
          key,
        ),
        params(),
      ),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
    expect(
      (await f.database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(1)
  })
  it('대안0·1개인 작성 중 초안을 보존하고 후보를 늘리기 전에는 비교 평가를 고정하지 않는다', async () => {
    const candidates = fields.candidates
    for (const count of [0, 1]) {
      fields = { ...fields, candidates: candidates.slice(0, count), baselineKey: null }
      const draft = await create()
      const input = { dataMode: 'demo', expectedCaseRevisionId: draft.revision.id }
      expect(
        await callRoute(
          routes.decisionPreview,
          f.request(`${path}/${draft.decisionCase.id}/evaluations/preview`, 'POST', input),
          params(draft.decisionCase.id),
        ),
      ).toMatchObject({
        status: 409,
        body: {
          details: {
            readiness: {
              reasonCode: 'BASELINE_MISSING',
              nextInput: {
                action: count === 0 ? 'add_baseline_alternative' : 'select_baseline_alternative',
              },
            },
          },
        },
      })
      expect(draft.alternatives).toHaveLength(count)
    }
    fields = { ...fields, candidates: candidates.slice(0, 1), baselineKey: candidates[0]!.key }
    const one = await create()
    expect(one.revision.state).toBe('draft')
    expect(
      await callRoute(
        routes.decisionFreeze,
        f.request(`${path}/${one.decisionCase.id}/evaluations`, 'POST', {
          dataMode: 'demo',
          expectedCaseRevisionId: one.revision.id,
          previewFingerprint: '0'.repeat(64),
        }),
        params(one.decisionCase.id),
      ),
    ).toMatchObject({
      status: 409,
      body: {
        details: {
          reasonCode: 'ALTERNATIVES_INCOMPLETE',
          nextInput: { field: 'candidates', action: 'add_comparison_alternative' },
        },
      },
    })
    expect(
      (await f.database.client.query('select id from enterprise_decision_evaluations')).rows,
    ).toHaveLength(0)
  })
  it('합성 customer-mode 계약도 null 기준안을 보존하고 demo와 섞지 않는다', async () => {
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const services = createEnterpriseServiceRoutes({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      requestNow: () => clock,
      capabilities: enterpriseCapabilities({ services: true }),
    })
    const serviceResponse = await callRoute(
      services.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'customer',
        name: '합성 customer-mode 서비스',
        purpose: '실제 고객 미연결 계약 fixture',
        ownerRole: '업무',
        consumerScope: 'fixture',
        effectivePeriod: period,
      }),
      params(),
    )
    expect(serviceResponse.status).toBe(201)
    const service = serviceResponse.body as { service: { id: string }; revision: { id: string } }
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    fields = {
      ...fields,
      targets: [target],
      candidates: fields.candidates.map((candidate) => ({
        ...candidate,
        evidence: [
          {
            scope: 'public',
            dataType: 'synthetic_fixture',
            revisionId: 'r1-customer-mode-fixture',
            applicabilityRevisionId: 'r1-declared-assumption',
          },
        ],
        components: candidate.components.map((component) => ({ ...component, target })),
      })),
    }
    const created = await callRoute(
      routes.casesCreate,
      f.request(path, 'POST', { dataMode: 'customer', ...fields, baselineKey: null }),
      params(),
    )
    expect(created).toMatchObject({
      status: 201,
      body: {
        revision: { dataMode: 'customer', baselineAlternativeRevisionId: null },
        readiness: { status: 'undetermined', reasonCode: 'BASELINE_MISSING' },
      },
    })
    const draft = created.body as DecisionCaseViewDto
    expect(draft.alternatives.every((candidate) => candidate.syntheticDependency)).toBe(true)
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${draft.decisionCase.id}?dataMode=demo`),
        params(draft.decisionCase.id),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      await callRoute(
        routes.caseRead,
        f.request(`${path}/${draft.decisionCase.id}?dataMode=customer`),
        params(draft.decisionCase.id),
      ),
    ).toMatchObject({ status: 200, body: { readiness: { reasonCode: 'BASELINE_MISSING' } } })
  })
})
