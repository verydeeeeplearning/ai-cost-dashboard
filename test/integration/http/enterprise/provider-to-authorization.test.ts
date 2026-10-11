import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createProviderToAuthorizationFixture } from '../../../support/provider-to-authorization'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise`
describe('고정 공급단가·합성 사용량의 TCA에서 양수 승인과 프로젝트 예산을 연결합니다', () => {
  let fixture: Awaited<ReturnType<typeof createProviderToAuthorizationFixture>>
  beforeAll(async () => {
    fixture = await createProviderToAuthorizationFixture()
  }, 60_000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await fixture?.f.database.close()
  })
  it('양수 한도·배정·현재 권한·해제 후 재배정과 rollback을 SQL/HTTP로 확인합니다', async () => {
    const { f, routes, post, fixed } = fixture
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '합성 선택',
      expectedCurrentDecisionId: null,
    })
    expect(selected.status, JSON.stringify(selected.body)).toBe(201)
    const authBody = {
      ...fixed,
      decisionRecordId: (selected.body as { id: string }).id,
      expectedCurrentAuthorizationId: null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: 'period_cost',
      reason: '합성 투자 한도',
      conditions: ['체결·지급이나 실현 성과가 아닙니다.'],
    }
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from enterprise_budget_links) links,(select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_portfolio_authorizations) approvals',
        )
      ).rows[0]
    for (const limit of [
      { amount: '0', currency: 'USD' },
      { amount: '-1', currency: 'USD' },
      { amount: '1000000000', currency: 'KRW' },
    ]) {
      const before = await count()
      expect(
        await post(routes.portfolioAuthorize, 'authorizations', { ...authBody, limit }),
      ).toMatchObject({ status: 422 })
      expect(await count()).toEqual(before)
    }
    const key = randomUUID()
    const approved = await post(routes.portfolioAuthorize, 'authorizations', authBody, key)
    expect(approved.status, JSON.stringify(approved.body)).toBe(201)
    expect((await post(routes.portfolioAuthorize, 'authorizations', authBody, key)).body).toEqual(
      approved.body,
    )
    const authId = (approved.body as { id: string }).id
    const project = await f.project(),
      scenario = await f.scenario(project.id)
    const baselineResponse = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: scenario.run.id,
        reason: '기존 기준선 승인',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(baselineResponse.status).toBe(201)
    const baseline = (
      baselineResponse.body as {
        baseline: { id: string; snapshot: { periods: { periodId: string; amount: string }[] } }
      }
    ).baseline
    const before = (
      await f.database.client.query('select id,status,snapshot from budget_baselines')
    ).rows
    const snapshot = (
      await f.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const mapping = await callRoute(
      routes.baselineMappingCreate,
      f.request(`${base}/baseline-mappings`, 'POST', {
        dataMode: 'demo',
        fields: {
          baselineId: baseline.id,
          projectId: project.id,
          sourceSnapshotHash: investmentDigest(snapshot),
          selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
          period: f.period,
          budgetBasis: 'period_cost',
          interpretation: '합성 연간 검토기간 매핑. 기존 기준선을 다시 승인하지 않습니다.',
          evidence: [
            {
              scope: 'public',
              dataType: 'user_assumption',
              revisionId: 'synthetic-period-v1',
              applicabilityRevisionId: 'demo-only-v1',
            },
          ],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(mapping.status).toBe(201)
    const mappingId = (mapping.body as { revision: { id: string } }).revision.id

    const amount = baseline.snapshot.periods[0]!.amount
    const reserveBody = {
      command: 'reserve',
      expectedAuthorizationId: authId,
      allocationId: randomUUID(),
      expectedCurrentLinkId: null,
      amount: { amount, currency: 'USD' },
    }
    for (const invalid of [
      { amount: '0', currency: 'USD' },
      { amount: '-1', currency: 'USD' },
      { amount, currency: 'KRW' },
    ]) {
      const before = await count()
      expect(
        await post(routes.portfolioBudget, 'budget-links', { ...reserveBody, amount: invalid }),
      ).toMatchObject({ status: 422 })
      expect(await count()).toEqual(before)
    }
    const reserveKey = randomUUID()
    const reserved = await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)
    expect(reserved.status, JSON.stringify(reserved.body)).toBe(201)
    expect(
      (await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)).body,
    ).toEqual(reserved.body)
    const reservedId = (reserved.body as { link: { id: string } }).link.id
    const linked = await post(routes.portfolioBudget, 'budget-links', {
      command: 'link',
      expectedAuthorizationId: authId,
      allocationId: reserveBody.allocationId,
      expectedCurrentLinkId: reservedId,
      projectId: project.id,
      baselineId: baseline.id,
      periodMappingRevisionId: mappingId,
    })
    expect(linked).toMatchObject({
      status: 201,
      body: {
        link: { status: 'linked', amount: { amount, currency: 'USD' } },
        baselineReapproved: false,
      },
    })
    expect(
      (await f.database.client.query('select id,status,snapshot from budget_baselines')).rows,
    ).toEqual(before)
    const linkedId = (linked.body as { link: { id: string } }).link.id
    const releaseBody = {
      command: 'release',
      expectedAuthorizationId: authId,
      allocationId: reserveBody.allocationId,
      expectedCurrentLinkId: linkedId,
    }
    expect(await post(routes.portfolioBudget, 'budget-links', releaseBody)).toMatchObject({
      status: 201,
    })
    expect(await post(routes.portfolioBudget, 'budget-links', releaseBody)).toMatchObject({
      status: 409,
    })
    const replacement = await post(routes.portfolioAuthorize, 'authorizations', {
      ...authBody,
      expectedCurrentAuthorizationId: authId,
    })
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(201)
    const replacementId = (replacement.body as { id: string }).id
    const beforeOld = await count()
    expect(
      await post(routes.portfolioBudget, 'budget-links', {
        ...reserveBody,
        allocationId: randomUUID(),
      }),
    ).toMatchObject({ status: 409 })
    expect(await count()).toEqual(beforeOld)
    const full = {
      ...reserveBody,
      expectedAuthorizationId: replacementId,
      allocationId: randomUUID(),
      amount: authBody.limit,
    }
    const fullKey = randomUUID()
    const fullReserved = await post(routes.portfolioBudget, 'budget-links', full, fullKey)
    expect(fullReserved).toMatchObject({
      status: 201,
      body: { summary: { limitUsed: authBody.limit, remaining: { amount: '0', currency: 'USD' } } },
    })
    const beforeOver = await count()
    expect(
      await post(routes.portfolioBudget, 'budget-links', {
        ...full,
        allocationId: randomUUID(),
        amount: { amount: '1', currency: 'USD' },
      }),
    ).toMatchObject({ status: 422 })
    expect(await count()).toEqual(beforeOver)
    const id = (fullReserved.body as { link: { id: string } }).link.id
    expect(
      await post(routes.portfolioBudget, 'budget-links', {
        command: 'release',
        expectedAuthorizationId: replacementId,
        allocationId: full.allocationId,
        expectedCurrentLinkId: id,
      }),
    ).toMatchObject({ status: 201 })
    const originalAudit = f.dependencies.unitOfWork.writeSnapshot.bind(f.dependencies.unitOfWork)
    const fault = vi.spyOn(f.dependencies.unitOfWork, 'writeSnapshot').mockImplementation((work) =>
      originalAudit((tx) =>
        work({
          ...tx,
          audit: {
            ...tx.audit,
            append: async () => {
              throw new Error('synthetic audit fault')
            },
          },
        }),
      ),
    )
    const beforeFault = await count()
    expect(
      await post(routes.portfolioBudget, 'budget-links', { ...full, allocationId: randomUUID() }),
    ).toMatchObject({ status: 500 })
    expect(await count()).toEqual(beforeFault)
    fault.mockRestore()
    await f.role('editor')
    expect(await post(routes.portfolioAuthorize, 'authorizations', authBody, key)).toMatchObject({
      status: 403,
    })
    expect(await post(routes.portfolioBudget, 'budget-links', full, fullKey)).toMatchObject({
      status: 403,
    })
  }, 120_000)
})
