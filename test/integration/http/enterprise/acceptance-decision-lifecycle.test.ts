import { recordEvidence } from '../../../support/enterprise-acceptance/record-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createAcceptanceAuthorizationFixture } from '../../../support/enterprise-acceptance/authorization-fixture'
import { createPfQ4ReviewFixture } from '../../../support/enterprise-pf-q4-review'
import {
  digest,
  portfolioOracle,
  rational,
} from '../../../support/enterprise-acceptance/numeric-oracles'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
import type { PortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'

let authorization: Awaited<ReturnType<typeof createAcceptanceAuthorizationFixture>> | undefined
let portfolio: Awaited<ReturnType<typeof createPfQ4ReviewFixture>> | undefined
afterEach(async () => {
  await authorization?.f.database.close()
  await portfolio?.database.close()
  authorization = undefined
  portfolio = undefined
})
const base = '/api/organizations/' + ORG_ID + '/enterprise'
const units = (amount: string): bigint => {
  const [whole, part = ''] = amount.split('.')
  return BigInt(whole!) * 10n ** 12n + BigInt(part.padEnd(12, '0'))
}
describe('V4 실제 고정 조합·선택·승인·예산 사건의 독립 검증', () => {
  it('[EE-FLOW-03 EE-MODEL-10 EE-SYS-08]선택→승인→400M예약→분할→연결은 기존 기준선 bytes와 한도를 보존한다', async () => {
    authorization = await createAcceptanceAuthorizationFixture()
    const { f, routes, post, fixed, evaluation } = authorization
    const project = await f.project(),
      scenario = await f.scenario(project.id)
    const approvedBudget = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request('/api/projects/' + project.id + '/budget-baselines', 'POST', {
        runId: scenario.run.id,
        reason: '선행 합성 예산 승인',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(approvedBudget.status, JSON.stringify(approvedBudget.body)).toBe(201)
    const baseline = (
      approvedBudget.body as {
        baseline: { id: string; snapshot: { periods: { periodId: string; amount: string }[] } }
      }
    ).baseline
    const fixedBytes = async () =>
      (
        await f.database.client.query(
          'select id,status,snapshot::text from budget_baselines order by id',
        )
      ).rows
    const original = await fixedBytes()
    const counts = async () =>
      (
        await f.database.client.query<{
          decisions: number
          authorizations: number
          links: number
          contracts: number
          observations: number
        }>(
          'select (select count(*)::int from enterprise_portfolio_decisions) decisions,(select count(*)::int from enterprise_portfolio_authorizations) authorizations,(select count(*)::int from enterprise_budget_links) links,(select count(*)::int from enterprise_commercial_contract_revisions) contracts,(select count(*)::int from observation_revisions) observations',
        )
      ).rows[0]!
    expect(await counts()).toEqual({
      decisions: 0,
      authorizations: 0,
      links: 0,
      contracts: 0,
      observations: 0,
    })
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '독립 선택 이유',
      expectedCurrentDecisionId: null,
    })
    expect(selected.status).toBe(201)
    expect(await counts()).toEqual({
      decisions: 1,
      authorizations: 0,
      links: 0,
      contracts: 0,
      observations: 0,
    })
    expect(await fixedBytes()).toEqual(original)
    const approved = await post(routes.portfolioAuthorize, 'authorizations', {
      ...fixed,
      decisionRecordId: (selected.body as { id: string }).id,
      expectedCurrentAuthorizationId: null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: 'period_cost',
      reason: '독립 한도 승인 이유',
      conditions: [],
    })
    expect(approved.status, JSON.stringify(approved.body)).toBe(201)
    expect(await counts()).toEqual({
      decisions: 1,
      authorizations: 1,
      links: 0,
      contracts: 0,
      observations: 0,
    })
    expect(await fixedBytes()).toEqual(original)
    const authorizationId = (approved.body as { id: string }).id
    const mapping = await callRoute(
      routes.baselineMappingCreate,
      f.request(base + '/baseline-mappings', 'POST', {
        dataMode: 'demo',
        fields: {
          baselineId: baseline.id,
          projectId: project.id,
          sourceSnapshotHash: digest(baseline.snapshot),
          selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
          period: f.period,
          budgetBasis: 'period_cost',
          interpretation: '고정 합성 예산 기간을 명시적으로 연결합니다.',
          evidence: [
            {
              scope: 'public',
              dataType: 'user_assumption',
              revisionId: 'numeric-baseline-v1',
              applicabilityRevisionId: 'demo-only-v1',
            },
          ],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(mapping.status, JSON.stringify(mapping.body)).toBe(201)
    const allocationId = randomUUID(),
      reserveKey = randomUUID()
    const reserveBody = {
      command: 'reserve',
      expectedAuthorizationId: authorizationId,
      allocationId,
      expectedCurrentLinkId: null,
      amount: { amount: '400000000', currency: 'USD' },
    }
    const reserved = await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)
    expect(reserved).toMatchObject({
      status: 201,
      body: {
        summary: {
          limitUsed: { amount: '400000000' },
          remaining: { amount: String(1_000_000_000n - 400_000_000n) },
          cashPaid: { amount: '0' },
        },
        baselineReapproved: false,
      },
    })
    expect(
      (await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)).body,
    ).toEqual(reserved.body)
    const firstId = randomUUID(),
      secondId = randomUUID(),
      firstAmount = baseline.snapshot.periods[0]!.amount
    const split = await post(routes.portfolioBudgetSplit, 'budget-splits', {
      expectedAuthorizationId: authorizationId,
      allocationId,
      expectedCurrentLinkId: (reserved.body as { link: { id: string } }).link.id,
      parts: [
        { allocationId: firstId, amount: { amount: firstAmount, currency: 'USD' } },
        {
          allocationId: secondId,
          amount: {
            amount: rational(400_000_000n * 10n ** 12n - units(firstAmount), 10n ** 12n),
            currency: 'USD',
          },
        },
      ],
    })
    expect(split.status, JSON.stringify(split.body)).toBe(201)
    const parts = (split.body as { next: { id: string; allocationId: string }[] }).next
    const part = parts.find((row) => row.allocationId === firstId)!
    const linked = await post(routes.portfolioBudget, 'budget-links', {
      command: 'link',
      expectedAuthorizationId: authorizationId,
      allocationId: firstId,
      expectedCurrentLinkId: part.id,
      baselineId: baseline.id,
      projectId: project.id,
      periodMappingRevisionId: (mapping.body as { revision: { id: string } }).revision.id,
    })
    await recordEvidence('budget-lifecycle', {
      selected,
      approved,
      reserved,
      split,
      linked,
      baselineBefore: original,
      baselineAfter: await fixedBytes(),
    })
    expect(linked, JSON.stringify(linked.body)).toMatchObject({
      status: 201,
      body: {
        link: { status: 'linked', baseline: { id: baseline.id } },
        summary: {
          limitUsed: { amount: '400000000' },
          remaining: { amount: '600000000' },
          cashPaid: { amount: '0' },
        },
        baselineReapproved: false,
      },
    })
    expect(await fixedBytes()).toEqual(original)
    const over = await post(routes.portfolioBudget, 'budget-links', {
      command: 'reserve',
      expectedAuthorizationId: authorizationId,
      allocationId: randomUUID(),
      expectedCurrentLinkId: null,
      amount: { amount: '600000001', currency: 'USD' },
    })
    expect(over.status).toBe(422)
    expect(await fixedBytes()).toEqual(original)
    expect(await counts()).toMatchObject({
      decisions: 1,
      authorizations: 1,
      contracts: 0,
      observations: 0,
    })
    const doc = (
      await f.database.client.query<{ document: PortfolioEvaluationDocument }>(
        'select payload as document from enterprise_portfolio_evaluations where id=$1',
        [evaluation.id],
      )
    ).rows[0]!.document
    expect(doc.result.costs.period_cost).toEqual({
      status: 'calculated',
      value: { amount: '1000', currency: 'USD' },
    })
    expect(doc.result.claimEligibility.realizedRoi).toBe(false)
  }, 60_000)

  it('[EE-MODEL-09 EE-FLOW-05 EE-FLOW-09 C05 EE-MODEL-05]A와C가 같은S를 참조해도10M·7800분은 한 번 집계하며 고정 조회는 정정 전 bytes다', async () => {
    portfolio = await createPfQ4ReviewFixture()
    const f = portfolio,
      fixed = f.fixed.document
    expect(fixed.result.costs.cash).toEqual({
      status: 'calculated',
      value: { amount: String(portfolioOracle.cash), currency: 'KRW' },
    })
    expect(fixed.result.humanMinutesByRole.engineer).toBe(String(portfolioOracle.minutes))
    expect(fixed.result.status).toBe('unknown')
    expect(fixed.result.claimEligibility).toMatchObject({
      realizedRoi: false,
      technicalSloValidated: false,
      optimal: false,
    })
    expect(fixed.inputManifestHash).toBe(digest(fixed.result.inputManifest))
    expect(fixed.resultHash).toBe(digest(fixed.result))
    const before = (
      await f.database.client.query(
        'select payload::text,fingerprint from enterprise_portfolio_evaluations where id=$1',
        [f.fixed.id],
      )
    ).rows
    const changed = await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      entityId: f.portfolio.identity.id,
      expectedRevisionId: f.portfolio.revision.id,
      expectedGeneration: 1,
      fields: {
        ...f.fields,
        constraints: [],
        choices: f.fields.choices.map((choice, index) =>
          index === 0 ? { ...choice, dependsOnChoiceIds: [f.choices[2]!.id] } : choice,
        ),
      },
    })
    const p = await callRoute(
      f.routes.portfolioPreview,
      f.request(base + '/portfolios/' + f.portfolio.identity.id + '/previews', 'POST', {
        dataMode: 'demo',
        revisionId: changed.revision.id,
      }),
      { organizationId: ORG_ID, portfolioId: f.portfolio.identity.id },
    )
    expect(p.status, JSON.stringify(p.body)).toBe(200)
    const result = (p.body as PortfolioEvaluationDocument).result
    expect(result.costs.cash).toEqual(fixed.result.costs.cash)
    expect(result.humanMinutesByRole.engineer).toBe(String(portfolioOracle.minutes))
    expect(result.sourceEconomicEventIds).toHaveLength(3)
    await recordEvidence('portfolio-immutable', {
      fixed,
      current: p.body,
      before,
      after: (
        await f.database.client.query(
          'select payload::text,fingerprint from enterprise_portfolio_evaluations where id=$1',
          [f.fixed.id],
        )
      ).rows,
    })
    expect(
      (
        await f.database.client.query(
          'select payload::text,fingerprint from enterprise_portfolio_evaluations where id=$1',
          [f.fixed.id],
        )
      ).rows,
    ).toEqual(before)
    const read = await createEnterpriseReviewRoutes(f.reviewDependencies).readReport(
      new Request(
        'https://example.test' +
          base +
          '/reviews/portfolio/' +
          f.fixed.id +
          '?dataMode=demo&expectedFingerprint=' +
          fixed.fingerprint +
          '&projection=full',
      ),
      {
        params: Promise.resolve({
          organizationId: ORG_ID,
          reportKind: 'portfolio',
          runId: f.fixed.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect((await read.json()).fixed.fingerprint).toBe(fixed.fingerprint)
    for (const table of [
      'enterprise_portfolio_decisions',
      'enterprise_portfolio_authorizations',
      'enterprise_budget_links',
    ])
      expect((await f.database.client.query('select id from ' + table)).rows).toHaveLength(0)
  }, 60_000)

  it('[EE-FLOW-08]선행S누락과현금·공수 초과는 고정 제약ID·대상·기간의 이유로 대사한다', async () => {
    portfolio = await createPfQ4ReviewFixture()
    const f = portfolio,
      cashId = randomUUID(),
      laborId = randomUUID()
    const changed = await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      entityId: f.portfolio.identity.id,
      expectedRevisionId: f.portfolio.revision.id,
      expectedGeneration: 1,
      fields: {
        ...f.fields,
        selectedChoiceIds: [f.choices[0]!.id, f.choices[1]!.id],
        constraints: [
          {
            id: cashId,
            kind: 'cash',
            period: f.period,
            limit: Money.of(Decimal.parse('6000000'), 'KRW'),
            costScope: 'direct_only',
          },
          {
            id: laborId,
            kind: 'human_minutes',
            period: f.period,
            roleId: 'engineer',
            limit: '5000',
          },
        ],
      },
    })
    const response = await callRoute(
      f.routes.portfolioPreview,
      f.request(base + '/portfolios/' + f.portfolio.identity.id + '/previews', 'POST', {
        dataMode: 'demo',
        revisionId: changed.revision.id,
      }),
      { organizationId: ORG_ID, portfolioId: f.portfolio.identity.id },
    )
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const doc = response.body as PortfolioEvaluationDocument
    expect(doc.result.status).toBe('violated')
    expect(doc.result.costs.cash).toMatchObject({
      status: 'calculated',
      value: { amount: String(4_000_000n + 3_000_000n) },
    })
    expect(doc.result.humanMinutesByRole.engineer).toBe(String(3600n + 1800n))
    expect(doc.result.missingDependencyChoiceIds).toContain(f.choices[2]!.id)
    await recordEvidence('constraint-reasons', {
      response,
      cashId,
      laborId,
      missingS: f.choices[2]!.id,
    })
    expect(doc.result.inputManifest.constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: cashId, kind: 'cash', period: f.period }),
        expect.objectContaining({
          id: laborId,
          kind: 'human_minutes',
          period: f.period,
          roleId: 'engineer',
        }),
      ]),
    )
    const excluded = {
      ...f.fields,
      choices: f.fields.choices.map((choice, index) =>
        index < 2 ? { ...choice, exclusiveGroupId: 'same-exclusive' } : choice,
      ),
    }
    const reject = await callRoute(
      f.routes.portfolioRevise,
      f.request(base + '/portfolios/' + f.portfolio.identity.id + '/revisions', 'POST', {
        dataMode: 'demo',
        expectedRevisionId: changed.revision.id,
        expectedGeneration: 2,
        fields: investmentToJson(excluded),
      }),
      { organizationId: ORG_ID, portfolioId: f.portfolio.identity.id },
    )
    expect(reject.status).toBe(422)
    expect(doc.result.constraints, JSON.stringify(doc.result.constraints)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: cashId, status: 'violated' }),
        expect.objectContaining({ id: laborId, status: 'violated' }),
      ]),
    )
  }, 60_000)
})
