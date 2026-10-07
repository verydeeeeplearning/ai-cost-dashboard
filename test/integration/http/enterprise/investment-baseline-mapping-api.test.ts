import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
const base = `/api/organizations/${ORG_ID}/enterprise`
describe('구형 승인 예산과 투자 매핑의 HTTP 독립성', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>,
    routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  beforeEach(async () => {
    f = await createInvestmentFixture('USD', 'demo')
    routes = createEnterpriseInvestmentRoutes({
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    })
  })
  afterEach(async () => f.database.close())
  it('승인 원본 해시·선택기간을 대사하고 명시 매핑은 예산 승인·투자 한도를 바꾸지 않는다', async () => {
    const project = await f.project(),
      scenario = await f.scenario(project.id),
      budget = createBudgetApiRoutes(f.deps)
    const approved = await callRoute(
      budget.F2,
      f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: scenario.run.id,
        reason: '구형 승인 원본',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(approved.status).toBe(201)
    const baseline = (
      approved.body as { baseline: { id: string; snapshot: { periods: { periodId: string }[] } } }
    ).baseline
    const snapshot = (
      await f.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const fields = {
      baselineId: baseline.id,
      projectId: project.id,
      sourceSnapshotHash: investmentDigest(snapshot),
      selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
      period: f.period,
      budgetBasis: 'period_cost',
      interpretation: '구형 선택 기간을 투자 검토 기간으로 해석한 명시 가정',
      evidence: [
        {
          scope: 'public',
          dataType: 'user_assumption',
          revisionId: 'mapping-policy-synthetic-v1',
          applicabilityRevisionId: 'selected-periods-review-v1',
        },
      ],
    }
    const before = (
      await f.database.client.query('select id,status,snapshot from budget_baselines')
    ).rows
    expect(
      await callRoute(
        routes.baselineMappingCreate,
        f.request(`${base}/baseline-mappings`, 'POST', {
          dataMode: 'demo',
          fields: { ...fields, sourceSnapshotHash: '0'.repeat(64) },
        }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 500, body: { code: 'INTEGRITY_VIOLATION' } })
    expect(
      (await f.database.client.query('select id from enterprise_baseline_mappings')).rows,
    ).toHaveLength(0)
    const key = randomUUID(),
      body = { dataMode: 'demo', fields },
      send = () =>
        callRoute(
          routes.baselineMappingCreate,
          f.request(`${base}/baseline-mappings`, 'POST', body, key),
          { organizationId: ORG_ID },
        )
    const created = await send()
    expect(created).toMatchObject({
      status: 201,
      body: { baselineApprovalChanged: false, portfolioAuthorizationCreated: false },
    })
    expect((await send()).body).toEqual(created.body)
    const revision = (created.body as { revision: { id: string; entityId: string } }).revision
    expect(
      await callRoute(
        routes.baselineMappingRead,
        f.request(`${base}/baseline-mapping-revisions/${revision.id}?dataMode=demo`),
        { organizationId: ORG_ID, revisionId: revision.id },
      ),
    ).toMatchObject({ status: 200, body: { ...fields, id: revision.id } })
    expect(
      (await f.database.client.query('select id,status,snapshot from budget_baselines')).rows,
    ).toEqual(before)
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
    await f.role('editor')
    expect(await send()).toMatchObject({ status: 403 })
  })
})
