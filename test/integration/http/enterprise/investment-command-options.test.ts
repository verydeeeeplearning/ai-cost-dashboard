import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { InvestmentCommandOptions } from '@/application/enterprise/dtos/investment-command-options'
import { createInvestmentCommandOptionsFixture } from '../../../support/investment-command-options'
import { callRoute } from '../../../support/http'

describe('서버 승인·예산 옵션으로 연결하는 실제 합성 SQL/HTTP', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentCommandOptionsFixture>>
  beforeAll(async () => {
    fixture = await createInvestmentCommandOptionsFixture()
  }, 120_000)
  afterAll(async () => {
    if (fixture)
      process.stdout.write(JSON.stringify({ syntheticStepTimings: fixture.timings }) + '\n')
    await fixture?.f.database.close()
  })

  it('ID·기간 매핑·배정 금액은 조회한 옵션을 쓰며 선택·승인·예약·연결 뒤 GET도 복원합니다', async () => {
    const { f, post, routes, fixed, readOptions } = fixture
    const counts = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_budget_links) links,(select count(*)::int from enterprise_portfolio_authorizations) authorizations',
        )
      ).rows[0]
    const beforeGet = await counts()
    const initial = await readOptions()
    expect(initial.status, JSON.stringify(initial.body)).toBe(200)
    const first = initial.body as InvestmentCommandOptions
    expect(first.actions.select.allowed).toBe(true)
    expect(first.actions.approve.allowed).toBe(false)
    expect(first.budgetTargets).toMatchObject([
      {
        projectId: fixture.project.id,
        baselineId: fixture.baseline.id,
        periodMappingRevisionId: fixture.mappingRevisionId,
        amount: { amount: fixture.baseline.snapshot.periods[0]!.amount, currency: 'USD' },
        allowed: false,
      },
    ])
    expect(await counts()).toEqual(beforeGet)
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '합성 명시적 투자 선택',
      expectedCurrentDecisionId: first.portfolio.current.decision?.id ?? null,
    })
    expect(selected.status, JSON.stringify(selected.body)).toBe(201)
    const afterSelected = await readOptions()
    expect(afterSelected.status, JSON.stringify(afterSelected.body)).toBe(200)
    const selectedOptions = afterSelected.body as InvestmentCommandOptions
    expect(selectedOptions.actions.approve.allowed).toBe(true)
    const basis = selectedOptions.approvalBases.find((item) => item.basis === 'period_cost')!
    expect(basis.allowed).toBe(true)
    const approved = await post(routes.portfolioAuthorize, 'authorizations', {
      ...fixed,
      decisionRecordId: selectedOptions.portfolio.current.decision!.id,
      expectedCurrentAuthorizationId: selectedOptions.portfolio.current.authorization?.id ?? null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: basis.basis,
      reason: '합성 시연 한도 결정이며 TCA 총액이 아닙니다.',
      conditions: [],
    })
    expect(approved.status, JSON.stringify(approved.body)).toBe(201)
    const available = await readOptions()
    expect(available.status, JSON.stringify(available.body)).toBe(200)
    const options = available.body as InvestmentCommandOptions
    const target = options.budgetTargets.find((item) => item.allowed)!
    expect(target).toBeTruthy()
    const allocationId = randomUUID()
    const authorizationId = options.portfolio.current.authorization!.id
    const reserved = await post(routes.portfolioBudget, 'budget-links', {
      command: 'reserve',
      expectedAuthorizationId: authorizationId,
      allocationId,
      expectedCurrentLinkId: null,
      amount: target.amount,
    })
    expect(reserved.status, JSON.stringify(reserved.body)).toBe(201)
    const reservedView = await readOptions()
    expect(reservedView.status, JSON.stringify(reservedView.body)).toBe(200)
    const reserveOptions = reservedView.body as InvestmentCommandOptions
    expect(reserveOptions.actions.link.allowed).toBe(true)
    const reservation = reserveOptions.portfolio.current.budget!.links.find(
      (row) => row.allocationId === allocationId && row.status === 'reserved',
    )!
    const linked = await post(routes.portfolioBudget, 'budget-links', {
      command: 'link',
      expectedAuthorizationId: authorizationId,
      allocationId: reservation.allocationId,
      expectedCurrentLinkId: reservation.id,
      projectId: target.projectId,
      baselineId: target.baselineId,
      periodMappingRevisionId: target.periodMappingRevisionId,
    })
    expect(linked).toMatchObject({ status: 201, body: { baselineReapproved: false } })
    const beforeRead = await counts()
    const restored = await readOptions()
    expect(restored.status, JSON.stringify(restored.body)).toBe(200)
    expect(restored.body).toMatchObject({
      portfolio: {
        current: {
          budget: {
            links: expect.arrayContaining([
              expect.objectContaining({ status: 'linked', allocationId, amount: target.amount }),
            ]),
          },
        },
      },
      budgetTargets: [
        expect.objectContaining({ allowed: false, reasonCode: 'BASELINE_ALREADY_LINKED' }),
      ],
      actions: { release: { allowed: true }, approve: { allowed: false } },
    })
    expect(await counts()).toEqual(beforeRead)
    const linkedOptions = restored.body as InvestmentCommandOptions
    const current = linkedOptions.portfolio.current.budget!.links.find(
      (row) => row.status === 'linked',
    )!
    const revision = linkedOptions.portfolio.portfolio.revision
    expect(
      await post(routes.portfolioRevise, 'revisions', {
        expectedRevisionId: revision.id,
        expectedGeneration: linkedOptions.portfolio.portfolio.identity.generation,
        fields: {
          name: revision.name,
          purpose: revision.purpose,
          period: revision.period,
          currency: revision.currency,
          baselineRevisionId: revision.baselineRevisionId,
          choices: revision.choices,
          selectedChoiceIds: revision.selectedChoiceIds,
          resourcePoolRevisionIds: revision.resourcePoolRevisionIds,
          constraints: revision.constraints,
        },
      }),
    ).toMatchObject({ status: 201 })
    expect(await readOptions()).toMatchObject({
      status: 200,
      body: {
        actions: {
          reserve: { allowed: false },
          link: { allowed: false },
          release: { allowed: true },
        },
      },
    })
    expect(
      await post(routes.portfolioBudget, 'budget-links', {
        command: 'release',
        expectedAuthorizationId: authorizationId,
        allocationId: current.allocationId,
        expectedCurrentLinkId: current.id,
      }),
    ).toMatchObject({ status: 201 })
    expect(await readOptions()).toMatchObject({
      status: 200,
      body: { actions: { release: { allowed: false } } },
    })
    await f.role('editor')
    const revoked = await readOptions()
    expect(revoked).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect(JSON.stringify(revoked.body)).not.toContain(fixture.baseline.snapshot.periods[0]!.amount)
  }, 180_000)

  it('중복 고정 평가 query와 customer 모드를 활성화하지 않습니다', async () => {
    const { f, optionsRoute, params, view, fixed } = fixture
    const path = `/api/organizations/${f.scope.organizationId}/enterprise/views/portfolios/${view.identity.id}/command-options`
    const pin = `evaluationId=${fixed.evaluationRunId}&fingerprint=${fixed.fingerprint}`
    expect(
      await callRoute(
        optionsRoute,
        f.request(`${path}?dataMode=demo&${pin}&evaluationId=${fixed.evaluationRunId}`),
        params,
      ),
    ).toMatchObject({ status: 400 })
    expect(
      await callRoute(optionsRoute, f.request(`${path}?dataMode=customer&${pin}`), params),
    ).toMatchObject({ status: 422, body: { code: 'ENGINE_VERSION_UNAVAILABLE' } })
  })
})
