import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
const base = `/api/organizations/${ORG_ID}/enterprise`
const fields = (value: Awaited<ReturnType<typeof createInvestmentFixture>>['portfolio']) => ({
  name: value.name,
  purpose: value.purpose,
  period: value.period,
  currency: value.currency,
  baselineRevisionId: value.baselineRevisionId,
  choices: value.choices,
  selectedChoiceIds: value.selectedChoiceIds,
  resourcePoolRevisionIds: value.resourcePoolRevisionIds,
  constraints: value.constraints,
})
describe('고정 투자 조합 HTTP와 독립 선택', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>,
    routes: ReturnType<typeof createEnterpriseInvestmentRoutes>,
    commands: EnterpriseInvestments
  beforeEach(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const deps = {
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    }
    routes = createEnterpriseInvestmentRoutes(deps)
    commands = new EnterpriseInvestments(deps)
  })
  afterEach(async () => f.database.close())
  async function create(value = fields(f.portfolio)) {
    const result = await callRoute(
      routes.portfolioCreate,
      f.request(`${base}/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: investmentToJson(value),
      }),
      { organizationId: ORG_ID },
    )
    expect(result.status).toBe(201)
    return result.body as { identity: { id: string; generation: number }; revision: { id: string } }
  }
  async function preview(view: Awaited<ReturnType<typeof create>>) {
    const result = await callRoute(
      routes.portfolioPreview,
      f.request(`${base}/portfolios/${view.identity.id}/previews`, 'POST', {
        dataMode: 'demo',
        revisionId: view.revision.id,
      }),
      { organizationId: ORG_ID, portfolioId: view.identity.id },
    )
    expect(result.status).toBe(200)
    return result.body as { fingerprint: string }
  }
  it('같은 안건의 미선택 후보를 중복 입력해도 고정 평가를 한 번만 해석하고 선택은 승인하지 않는다', async () => {
    const view = await create({
      ...fields(f.portfolio),
      choices: [f.choice, { ...f.choice, id: randomUUID() }],
    })
    const first = await preview(view),
      again = await preview(view)
    expect(again).toEqual(first)
    const params = { organizationId: ORG_ID, portfolioId: view.identity.id }
    expect(
      await callRoute(
        routes.portfolioFreeze,
        f.request(`${base}/portfolios/${view.identity.id}/evaluations`, 'POST', {
          dataMode: 'demo',
          revisionId: view.revision.id,
          expectedGeneration: 1,
          previewFingerprint: 'f'.repeat(64),
        }),
        params,
      ),
    ).toMatchObject({ status: 409, body: { code: 'FINGERPRINT_CHANGED' } })
    const freezeBody = {
      dataMode: 'demo',
      revisionId: view.revision.id,
      expectedGeneration: 1,
      previewFingerprint: first.fingerprint,
    }
    const key = randomUUID(),
      frozen = await callRoute(
        routes.portfolioFreeze,
        f.request(`${base}/portfolios/${view.identity.id}/evaluations`, 'POST', freezeBody, key),
        params,
      )
    expect(frozen.status).toBe(201)
    expect(
      (
        await callRoute(
          routes.portfolioFreeze,
          f.request(`${base}/portfolios/${view.identity.id}/evaluations`, 'POST', freezeBody, key),
          params,
        )
      ).body,
    ).toEqual(frozen.body)
    const evaluation = frozen.body as { id: string; document: { fingerprint: string } }
    const selectionBody = {
      dataMode: 'demo',
      evaluationRunId: evaluation.id,
      fingerprint: evaluation.document.fingerprint,
      reason: '추가 조건 확인 후 선택',
      expectedCurrentDecisionId: null,
    }
    const selected = await callRoute(
      routes.portfolioDecide,
      f.request(`${base}/portfolios/${view.identity.id}/decisions`, 'POST', selectionBody),
      params,
    )
    expect(selected.status).toBe(201)
    expect(
      await f.database.client.query('select * from enterprise_portfolio_authorizations'),
    ).toMatchObject({ rows: [] })
    expect(await f.database.client.query('select * from enterprise_budget_links')).toMatchObject({
      rows: [],
    })
    expect(
      await callRoute(
        routes.portfolioAuthorize,
        f.request(`${base}/portfolios/${view.identity.id}/authorizations`, 'POST', {
          dataMode: 'demo',
          evaluationRunId: evaluation.id,
          fingerprint: evaluation.document.fingerprint,
          decisionRecordId: (selected.body as { id: string }).id,
          expectedCurrentAuthorizationId: null,
          limit: { amount: '10000000', currency: 'KRW' },
          reason: '품질 미확인',
          conditions: [],
          budgetBasis: 'period_cost',
        }),
        params,
      ),
    ).toMatchObject({ status: 422 })
    const auditBefore = await f.database.client.query('select count(*) as count from audit_events')
    const list = await callRoute(
      routes.portfolioEvaluations,
      f.request(
        `${base}/portfolio-evaluations?dataMode=demo&portfolioId=${view.identity.id}&limit=1`,
      ),
      { organizationId: ORG_ID },
    )
    expect(list.status).toBe(200)
    expect(list.headers.get('cache-control')).toBe('private, no-store')
    expect(await f.database.client.query('select count(*) as count from audit_events')).toEqual(
      auditBefore,
    )
    const response = await routes.portfolioExport(
      f.request(
        `${base}/portfolios/${view.identity.id}/evaluations/${evaluation.id}/export`,
        'POST',
        { dataMode: 'demo', fingerprint: evaluation.document.fingerprint, format: 'csv' },
      ),
      { params: Promise.resolve({ ...params, evaluationRunId: evaluation.id }) },
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('x-evaluation-fingerprint')).toBe(evaluation.document.fingerprint)
    expect(await response.text()).toContain(evaluation.document.fingerprint)
    await f.role('viewer')
    expect(
      await callRoute(
        routes.portfolioDecide,
        f.request(`${base}/portfolios/${view.identity.id}/decisions`, 'POST', selectionBody),
        params,
      ),
    ).toMatchObject({ status: 403 })
  })
  it('범위가 달라진 cursor는 거부하며 GET은 평가·선택 행을 추가하지 않는다', async () => {
    const view = await create(),
      p = await preview(view),
      params = { organizationId: ORG_ID, portfolioId: view.identity.id }
    for (let index = 0; index < 2; index++)
      expect(
        (
          await callRoute(
            routes.portfolioFreeze,
            f.request(`${base}/portfolios/${view.identity.id}/evaluations`, 'POST', {
              dataMode: 'demo',
              revisionId: view.revision.id,
              expectedGeneration: 1,
              previewFingerprint: p.fingerprint,
            }),
            params,
          )
        ).status,
      ).toBe(201)
    const result = await callRoute(
      routes.portfolioEvaluations,
      f.request(
        `${base}/portfolio-evaluations?dataMode=demo&portfolioId=${view.identity.id}&limit=1`,
      ),
      { organizationId: ORG_ID },
    )
    const cursor = (result.body as { nextCursor: string }).nextCursor
    expect(cursor).toBeTruthy()
    const before = await f.database.client.query(
      'select count(*) as count from enterprise_portfolio_evaluations',
    )
    expect(
      await callRoute(
        routes.portfolioEvaluations,
        f.request(
          `${base}/portfolio-evaluations?dataMode=customer&portfolioId=${view.identity.id}&limit=1&cursor=${encodeURIComponent(cursor)}`,
        ),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 422 })
    expect(
      await f.database.client.query(
        'select count(*) as count from enterprise_portfolio_evaluations',
      ),
    ).toEqual(before)
  })
  it('의존 포함 미리보기와 취소는 원본 선택·예약을 보존하고 포함은 기대 개정으로 저장한다', async () => {
    const tx = f.dependencies.unitOfWork,
      decision = new EnterpriseDecisions(f.dependencies)
    const original = await tx.readSnapshot((reader) =>
      reader.cases.getRevision(f.scope, f.choice.caseRevisionId),
    )
    if (!original) throw Error('안건 필요')
    const target = {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    }
    const second = await decision.create(f.context, {
      scope: f.scope,
      logicalCommandId: randomUUID(),
      fields: {
        name: '선행 S 가정',
        purpose: '다른 안건의 실행 선행',
        decisionType: 'operating_model',
        ownerRole: '운영',
        targets: [target],
        period: f.period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: ['baseline', 'support'].map((key) => ({
          key,
          name: key,
          changeType: 'api',
          period: f.period,
          costCoverage: 'unknown',
          missingCostFields: ['boundary'],
          qualityRatio: null,
          outcome: { status: 'unknown' as const, reasonCode: 'UNCONFIRMED' },
          components: [
            { target, execution: null, period: f.period, humanMinutes: '40', costLines: [] },
          ],
          assumptions: [],
          evidence: [],
        })),
      },
    })
    const targetInput = {
      scope: f.scope,
      caseId: second.decisionCase.id,
      expectedCaseRevisionId: second.revision.id,
    }
    const p = await decision.preview(f.context, targetInput),
      e = await decision.freeze(f.context, {
        ...targetInput,
        previewFingerprint: p.previewFingerprint,
        logicalCommandId: randomUUID(),
      })
    const dependentId = randomUUID(),
      support = {
        ...f.choice,
        id: dependentId,
        caseRevisionId: second.revision.id,
        alternativeRevisionId: second.alternatives[1]!.id,
        evaluationRunId: e.id,
        evaluationFingerprint: e.document.fingerprint,
      }
    const view = await create({
      ...fields(f.portfolio),
      choices: [{ ...f.choice, dependsOnChoiceIds: [dependentId] }, support],
    })
    const input = {
      scope: f.scope,
      portfolioId: view.identity.id,
      revisionId: view.revision.id,
      selectedChoiceIds: [f.choice.id],
    }
    const before = await commands.read(
      f.context,
      { scope: f.scope, entityId: view.identity.id },
      'portfolio',
    )
    const previewed = await commands.previewDependencies(f.context, input)
    expect(previewed.addedChoiceIds).toEqual([dependentId])
    expect(previewed.resourcesReserved).toBe(false)
    expect(
      await commands.read(f.context, { scope: f.scope, entityId: view.identity.id }, 'portfolio'),
    ).toEqual(before)
    const included = await commands.includeDependencies(f.context, {
      ...input,
      expectedGeneration: 1,
      previewFingerprint: previewed.fingerprint,
    })
    expect(included.revision.selectedChoiceIds).toEqual([f.choice.id, dependentId])
    await expect(
      commands.includeDependencies(f.context, {
        ...input,
        expectedGeneration: 1,
        previewFingerprint: previewed.fingerprint,
      }),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(await f.database.client.query('select * from enterprise_budget_links')).toMatchObject({
      rows: [],
    })
  })
})
