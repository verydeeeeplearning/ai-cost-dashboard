import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
const base = `/api/organizations/${ORG_ID}/enterprise`,
  won = (value: string) => Money.of(Decimal.parse(value), 'KRW')
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'investment-comparison-v1',
    applicabilityRevisionId: 'synthetic-economics-v1',
  },
]
describe('저장한 원천 개정의 투자 비교 HTTP', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>,
    commands: EnterpriseInvestments,
    routes: ReturnType<typeof createEnterpriseInvestmentComparisonRoutes>
  beforeEach(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const deps = {
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    }
    commands = new EnterpriseInvestments(deps)
    routes = createEnterpriseInvestmentComparisonRoutes(deps)
  })
  afterEach(async () => f.database.close())
  const line = (
    amount: string,
    period: Awaited<ReturnType<typeof createInvestmentFixture>>['period'],
  ) => ({
    id: randomUUID(),
    economicEventId: randomUUID(),
    sourceLineKey: randomUUID(),
    cost: calculatedCost(won(amount)),
    recognitionBasis: 'period_cost' as const,
    period,
    inclusion: 'included' as const,
    exclusionReason: null,
    includedInEconomicEventId: null,
    provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
  })
  it('배부액을 사용하지 않고 고정 원천의900만→700만·회피200만과 미확인 제거를 분리한다', async () => {
    const costLines = ['2000000', '4000000', '3000000'].map((amount) => line(amount, f.period))
    const fields = {
      name: '고정 조직 원천',
      lifecycle: 'planned' as const,
      kind: 'support' as const,
      period: f.period,
      unit: 'person_minute' as const,
      populationId: 'hypothetical-organization',
      capacity: null,
      currency: 'KRW',
      costLines,
    }
    const pool = await commands.reviseResource(f.context, { scope: f.scope, fields })
    const input = {
      dataMode: 'demo',
      currency: 'KRW',
      period: f.period,
      basis: 'period_cost',
      sources: costLines.map((line, index) => ({
        resourceId: pool.identity.id,
        resourceRevisionId: pool.revision.id,
        costLineId: line.id,
        kind: index === 2 ? 'shared' : 'direct',
        removed: index === 0,
        removable: index === 0 ? true : null,
      })),
    }
    const send = () =>
      callRoute(
        routes.resourceChangePreview,
        f.request(`${base}/resource-change-previews`, 'POST', input),
        { organizationId: ORG_ID },
      )
    const first = await send()
    expect(first).toMatchObject({
      status: 200,
      body: {
        persisted: false,
        result: {
          before: { amount: '9000000' },
          after: { status: 'calculated', value: { amount: '7000000' } },
          avoided: { status: 'calculated', value: { amount: '2000000' } },
          allocationAmountIsAvoidedCost: false,
        },
      },
    })
    await commands.reviseResource(f.context, {
      scope: f.scope,
      entityId: pool.identity.id,
      expectedRevisionId: pool.revision.id,
      expectedGeneration: 1,
      fields: {
        ...fields,
        costLines: costLines.map((line) => ({ ...line, cost: calculatedCost(won('9000000')) })),
      },
    })
    expect((await send()).body).toEqual(first.body)
    expect(
      await callRoute(
        routes.resourceChangePreview,
        f.request(`${base}/resource-change-previews`, 'POST', {
          ...input,
          sources: input.sources.map((source) => ({ ...source, removable: null })),
        }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({
      status: 200,
      body: { result: { avoided: { status: 'unknown', reasonCode: 'REMOVAL_TERMS_UNCONFIRMED' } } },
    })
  })
  it('같은 공유 원천의 배부 변경에서 한 팀 감소와 다른 팀 증가를 함께 반환한다', async () => {
    const sharedLine = line('3000000', f.period)
    const pool = await commands.reviseResource(f.context, {
      scope: f.scope,
      fields: {
        name: '공유 지원 공수',
        lifecycle: 'available',
        kind: 'support',
        period: f.period,
        unit: 'person_minute',
        populationId: 'synthetic-support',
        capacity: null,
        currency: 'KRW',
        costLines: [sharedLine],
      },
    })
    const second = await new BusinessServices(f.dependencies).create(f.context, {
      scope: f.scope,
      fields: {
        name: '지원 부담 증가 팀',
        purpose: '같은 원천의 배부 변화',
        ownerRole: '운영',
        consumerScope: '내부',
        organizationalUnitId: null,
        effectivePeriod: f.period,
      },
    })
    const allocationFields = (a: string, b: string) => ({
      poolRevisionId: pool.revision.id,
      sourceCostLineId: sharedLine.id,
      policy: { kind: 'fixed_ratio' as const, minorUnit: '1' },
      recipients: [
        { serviceRevisionId: f.service.revision.id, weight: a },
        { serviceRevisionId: second.revision.id, weight: b },
      ],
    })
    const before = await commands.reviseAllocation(f.context, {
      scope: f.scope,
      fields: allocationFields('0.6', '0.3'),
    })
    const after = await commands.reviseAllocation(f.context, {
      scope: f.scope,
      entityId: before.revision.entityId,
      expectedRevisionId: before.revision.id,
      expectedGeneration: 1,
      fields: allocationFields('0.5', '0.4'),
    })
    const body = {
      dataMode: 'demo',
      currency: 'KRW',
      period: f.period,
      basis: 'period_cost',
      sources: [
        {
          resourceId: pool.identity.id,
          resourceRevisionId: pool.revision.id,
          costLineId: sharedLine.id,
          kind: 'shared',
          removed: false,
          removable: null,
        },
      ],
      allocationChanges: [
        { beforeRevisionId: before.revision.id, afterRevisionId: after.revision.id },
      ],
    }
    const rows = (
      await f.database.client.query('select id from enterprise_resource_allocation_revisions')
    ).rows
    const response = await callRoute(
      routes.resourceChangePreview,
      f.request(`${base}/resource-change-previews`, 'POST', body),
      { organizationId: ORG_ID },
    )
    expect(response).toMatchObject({
      status: 200,
      body: {
        persisted: false,
        result: {
          before: { amount: '3000000' },
          after: { status: 'calculated', value: { amount: '3000000' } },
          avoided: { status: 'calculated', value: { amount: '0' } },
          allocationAmountIsAvoidedCost: false,
          allocationImpacts: [
            {
              sourceCostLineId: sharedLine.id,
              netSourceChange: { amount: '0' },
              unallocated: {
                before: { amount: '300000' },
                after: { amount: '300000' },
                delta: { amount: '0' },
              },
            },
          ],
        },
      },
    })
    const impacts = (
      response.body as {
        result: {
          allocationImpacts: {
            recipients: {
              serviceRevisionId: string
              delta: { amount: string }
              direction: string
            }[]
          }[]
        }
      }
    ).result.allocationImpacts[0]!
    expect(
      impacts.recipients.find((row) => row.serviceRevisionId === f.service.revision.id),
    ).toMatchObject({ direction: 'decreased', delta: { amount: '-300000' } })
    expect(
      impacts.recipients.find((row) => row.serviceRevisionId === second.revision.id),
    ).toMatchObject({ direction: 'increased', delta: { amount: '300000' } })
    expect(
      (await f.database.client.query('select id from enterprise_resource_allocation_revisions'))
        .rows,
    ).toEqual(rows)
    await f.role('viewer')
    expect(
      (
        await callRoute(
          routes.resourceChangePreview,
          f.request(`${base}/resource-change-previews`, 'POST', { ...body, dataMode: 'customer' }),
          { organizationId: ORG_ID },
        )
      ).status,
    ).toBe(404)
  })
  async function contract(name: string, amounts: string[], period = f.period) {
    return commands.reviseContract(f.context, {
      scope: f.scope,
      fields: {
        name,
        counterparty: '합성 공급자',
        status: 'hypothesis',
        currency: 'KRW',
        effectivePeriod: period,
        publicPriceReleaseId: null,
        executedAt: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'non_cancellable',
        recognitionPolicyRevisionId: null,
        paymentEvents: amounts.map((amount, index) => ({
          id: `event-${index}`,
          at: new Date(Date.parse(period.start) + index * 86400000).toISOString(),
          amount: won(amount),
          kind: amount.startsWith('-') ? 'payment' : 'operating_net',
          paymentStatus: 'due',
          confidence: 'hypothesis',
          evidence,
        })),
        evidence,
      },
    })
  }
  it('유지300만·전환610만·증분310만을 재현하며 기존 의무 누락은 보류한다', async () => {
    const keep = await contract('기존 계약', ['-1000000', '-1000000', '-1000000']),
      next = await contract('전환·중복 운영', ['-3100000'])
    const a = { entityId: keep.identity.id, revisionId: keep.revision.id },
      b = { entityId: next.identity.id, revisionId: next.revision.id }
    const body = {
      dataMode: 'demo',
      currency: 'KRW',
      period: f.period,
      asOf: f.period.start,
      keep: [a],
      change: [a, b],
    }
    expect(
      await callRoute(
        routes.contractTransitionPreview,
        f.request(`${base}/contract-transition-previews`, 'POST', body),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        result: {
          cash: { keepOutflow: { amount: '3000000' }, switchOutflow: { amount: '6100000' } },
          incrementalOutflow: { status: 'calculated', value: { amount: '3100000' } },
          periodCost: { status: 'unknown' },
        },
      },
    })
    expect(
      await callRoute(
        routes.contractTransitionPreview,
        f.request(`${base}/contract-transition-previews`, 'POST', { ...body, change: [b] }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        result: {
          incrementalOutflow: { status: 'unknown', reasonCode: 'REMAINING_OBLIGATIONS_OMITTED' },
        },
      },
    })
  })
  it('고정 사건의NPV50,000,000/121과2년말 회수를 계산하고 할인율 누락은NPV만 보류한다', async () => {
    const fields = {
      name: f.portfolio.name,
      purpose: f.portfolio.purpose,
      period: f.period,
      currency: 'KRW',
      baselineRevisionId: null,
      choices: f.portfolio.choices,
      selectedChoiceIds: f.portfolio.selectedChoiceIds,
      resourcePoolRevisionIds: [],
      constraints: [],
    }
    const portfolio = await commands.revisePortfolio(f.context, { scope: f.scope, fields })
    const period = { ...f.period, end: '2029-10-01T00:00:00Z' }
    const values = ['-10000000', '6000000', '6000000']
    const cash = await commands.reviseContract(f.context, {
      scope: f.scope,
      fields: {
        name: '고정 증분 현금 가정',
        counterparty: '합성 조직',
        status: 'hypothesis',
        currency: 'KRW',
        effectivePeriod: period,
        publicPriceReleaseId: null,
        executedAt: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'non_cancellable',
        recognitionPolicyRevisionId: null,
        evidence,
        paymentEvents: values.map((amount, index) => ({
          id: `cash-${index}`,
          at: `${2026 + index}-10-01T00:00:00Z`,
          amount: won(amount),
          kind: index === 0 ? 'payment' : 'operating_net',
          paymentStatus: 'due',
          confidence: 'hypothesis',
          evidence,
        })),
      },
    })
    const body = {
      dataMode: 'demo',
      currency: 'KRW',
      period,
      baselineRevision: { entityId: portfolio.identity.id, revisionId: portfolio.revision.id },
      cashBasis: 'nominal',
      rateBasis: 'nominal',
      operatingCostsIncluded: true,
      policy: { kind: 'periodic_discrete', version: 1, rate: '0.1', allowNegativeRate: false },
      sources: [
        {
          kind: 'contract',
          revision: { entityId: cash.identity.id, revisionId: cash.revision.id },
          scenario: 'change',
          periodIndices: { 'cash-0': 0, 'cash-1': 1, 'cash-2': 2 },
        },
      ],
    }
    const preview = await callRoute(
      routes.investmentCashFlowPreview,
      f.request(`${base}/investment-cash-flow-previews`, 'POST', body),
      { organizationId: ORG_ID },
    )
    expect(preview).toMatchObject({
      status: 200,
      body: {
        persisted: false,
        result: {
          npv: { status: 'calculated', value: { amount: '413223.140495867769' } },
          cashTotal: { amount: '2000000' },
          paybackAt: '2028-10-01T00:00:00.000Z',
        },
      },
    })
    expect(
      await callRoute(
        routes.investmentCashFlowPreview,
        f.request(`${base}/investment-cash-flow-previews`, 'POST', {
          ...body,
          policy: { ...body.policy, rate: null },
        }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        result: {
          npv: { status: 'unknown', reasonCode: 'MISSING_DISCOUNT_RATE' },
          cashTotal: { amount: '2000000' },
          paybackAt: '2028-10-01T00:00:00.000Z',
        },
      },
    })
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_evaluations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
  })
})
