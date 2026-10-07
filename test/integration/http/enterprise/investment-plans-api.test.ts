import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseInvestmentPlanRoutes } from '@/infrastructure/http/routes/enterprise-investment-plans-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
const evidence = [
  {
    scope: 'public',
    dataType: 'synthetic_fixture',
    revisionId: 'investment-terms-v1',
    applicabilityRevisionId: 'investment-case-v1',
  },
]
const period = { start: '2026-10-01T00:00:00Z', end: '2027-10-01T00:00:00Z', timeZone: 'UTC' }
const contractFields = {
  name: '합성 선납 약정',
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
  paymentEvents: [
    {
      id: 'synthetic-prepaid',
      at: period.start,
      amount: { amount: '-24000000', currency: 'KRW' },
      kind: 'payment',
      paymentStatus: 'paid',
      confidence: 'hypothesis',
      evidence,
    },
  ],
  evidence,
}
const base = `/api/organizations/${ORG_ID}/enterprise`
describe('소비·자본의 합성 HTTP→UoW→격리 DB', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  let plans: ReturnType<typeof createEnterpriseInvestmentPlanRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({
        resources: true,
        commercial_contracts: true,
        portfolios: true,
      }),
    }
    routes = createEnterpriseInvestmentRoutes(deps)
    plans = createEnterpriseInvestmentPlanRoutes(deps)
  })
  afterEach(async () => f.database.close())
  it('가정 계약 지급은 서버 개정에 묶고 3개월 소비·정정은 과거 원장을 보존한다', async () => {
    const result = await callRoute(
      routes.contractCreate,
      f.request(`${base}/commercial-contracts`, 'POST', {
        dataMode: 'demo',
        fields: contractFields,
      }),
      { organizationId: ORG_ID },
    )
    expect(result.status).toBe(201)
    const contract = result.body as {
      identity: { id: string }
      revision: { id: string; paymentEvents: { originRevision: { revisionId: string } }[] }
    }
    expect(contract.revision.paymentEvents[0]?.originRevision.revisionId).toBe(contract.revision.id)
    const fields = {
      contractRevision: { entityId: contract.identity.id, revisionId: contract.revision.id },
      period: { ...period, end: '2027-01-01T00:00:00Z' },
      unit: 'contract_credit_krw',
      sku: 'synthetic-api',
      region: 'synthetic-region',
      opening: '24000000',
      expiresAt: null,
      events: [1, 2, 3].map((month) => ({
        id: `month-${month}`,
        at: `2026-${String(9 + month).padStart(2, '0')}-15T00:00:00Z`,
        kind: 'consumption',
        value: '2000000',
        unit: 'contract_credit_krw',
        sku: 'synthetic-api',
        region: 'synthetic-region',
        evidence,
      })),
    }
    const path = `${base}/commercial-contracts/${contract.identity.id}/consumptions`,
      params = { organizationId: ORG_ID, contractId: contract.identity.id }
    const first = await callRoute(
      plans.consumptionCreate,
      f.request(path, 'POST', { dataMode: 'demo', fields }),
      params,
    )
    expect(first).toMatchObject({
      status: 201,
      body: { balance: { closing: '18000000' }, paymentCreated: false, confidence: 'hypothesis' },
    })
    const view = first.body as { identity: { id: string }; revision: { id: string } }
    const corrected = await callRoute(
      plans.consumptionRevise,
      f.request(`${path}/${view.identity.id}/revisions`, 'POST', {
        dataMode: 'demo',
        fields: { ...fields, events: fields.events.slice(0, 2) },
        expectedRevisionId: view.revision.id,
        expectedGeneration: 1,
      }),
      { ...params, consumptionId: view.identity.id },
    )
    expect(corrected).toMatchObject({ status: 201, body: { balance: { closing: '20000000' } } })
    expect(
      await callRoute(
        plans.consumptionRevise,
        f.request(`${path}/${view.identity.id}/revisions`, 'POST', {
          dataMode: 'demo',
          fields,
          expectedRevisionId: view.revision.id,
          expectedGeneration: 1,
        }),
        { ...params, consumptionId: view.identity.id },
      ),
    ).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
    expect(
      await callRoute(
        plans.consumptionRead,
        f.request(
          `${base}/contract-consumptions/${view.identity.id}?dataMode=customer&revisionId=${view.revision.id}`,
        ),
        { organizationId: ORG_ID, consumptionId: view.identity.id },
      ),
    ).toMatchObject({ status: 404 })
    await expect(
      f.database.client.query(
        'update enterprise_contract_consumption_event_claims set event_id=$1',
        ['changed'],
      ),
    ).rejects.toThrow()
    const correctedView = corrected.body as { revision: { id: string } }
    expect(
      await callRoute(
        plans.consumptionRevise,
        f.request(`${path}/${view.identity.id}/revisions`, 'POST', {
          dataMode: 'demo',
          fields: {
            ...fields,
            period: {
              ...fields.period,
              start: '2027-01-01T00:00:00Z',
              end: '2027-04-01T00:00:00Z',
            },
            opening: '20000000',
            events: [{ ...fields.events[0]!, at: '2027-01-15T00:00:00Z' }],
          },
          expectedRevisionId: correctedView.revision.id,
          expectedGeneration: 2,
        }),
        { ...params, consumptionId: view.identity.id },
      ),
    ).toMatchObject({ status: 422 })
    const old = await callRoute(
      plans.consumptionRead,
      f.request(
        `${base}/contract-consumptions/${view.identity.id}?dataMode=demo&revisionId=${view.revision.id}`,
      ),
      { organizationId: ORG_ID, consumptionId: view.identity.id },
    )
    expect(old).toMatchObject({
      status: 200,
      body: { revision: { consumption: { closing: '18000000' } } },
    })
    const repeated = await callRoute(
      plans.consumptionCreate,
      f.request(path, 'POST', { dataMode: 'demo', fields }),
      params,
    )
    expect(repeated.status).toBe(422)
    expect(
      (await f.database.client.query('select id from enterprise_contract_consumptions')).rows,
    ).toHaveLength(1)
  })
  it('구매 가정의 12개월 원가800만·현금1680만을 독립 oracle로 확인하고 지급을 실행하지 않는다', async () => {
    const fields = {
      name: '합성 GPU 구매',
      plan: {
        kind: 'purchase',
        startsAt: period.start,
        confidence: 'hypothesis',
        evidence,
        monthlyOperatingCost: { amount: '400000', currency: 'KRW' },
        purchasePrice: { amount: '12000000', currency: 'KRW' },
        lifeMonths: 36,
        residualValue: { amount: '2400000', currency: 'KRW' },
      },
      period,
      recognitionMonths: 12,
      managementPolicy: 'straight_line_management',
      payments: Array.from({ length: 12 }, (_, index) => ({
        id: `operating-${index}`,
        at: new Date(Date.UTC(2026, 9 + index, 15)).toISOString(),
        amount: { amount: '-400000', currency: 'KRW' },
        kind: 'payment',
        paymentStatus: 'due',
        confidence: 'hypothesis',
        evidence,
      })),
      quotedSale: null,
    }
    const key = randomUUID(),
      path = `${base}/capital-plans`,
      params = { organizationId: ORG_ID }
    const send = () =>
      callRoute(
        plans.capitalCreate,
        f.request(path, 'POST', { dataMode: 'demo', fields }, key),
        params,
      )
    const first = await send()
    expect(first).toMatchObject({
      status: 201,
      body: {
        periodCost: { status: 'calculated', value: { amount: '8000000' } },
        cash: { outflow: { amount: '16800000' } },
        purchaseExecuted: false,
        legalAccountingConfirmed: false,
      },
    })
    expect(await send()).toMatchObject({ status: first.status, body: first.body })
    expect(
      (await f.database.client.query('select id from enterprise_capital_plans')).rows,
    ).toHaveLength(1)
    expect(
      await callRoute(
        plans.capitalCreate,
        f.request(path, 'POST', { dataMode: 'demo', fields: { ...fields, recognitionMonths: 36 } }),
        params,
      ),
    ).toMatchObject({ status: 422 })
    expect(
      await callRoute(
        plans.capitalCreate,
        f.request(path, 'POST', {
          dataMode: 'demo',
          fields: { ...fields, plan: { ...fields.plan, confidence: 'confirmed' } },
        }),
        params,
      ),
    ).toMatchObject({ status: 422 })
    expect(
      (await f.database.client.query('select id from enterprise_capital_plans')).rows,
    ).toHaveLength(1)
    await f.role('viewer')
    expect(await send()).toMatchObject({ status: 403 })
  })
  it('권리 reader가 없는 조직 체결 근거의 저장소422 뒤 identity와 감사가 함께 rollback된다', async () => {
    const before = (await f.database.client.query('select id from audit_events')).rows.length
    const internal = {
      scope: 'organization',
      organizationId: ORG_ID,
      dataMode: 'demo',
      dataType: 'commercial_contract',
      revisionId: randomUUID(),
      applicabilityRevisionId: randomUUID(),
    }
    const result = await callRoute(
      routes.contractCreate,
      f.request(`${base}/commercial-contracts`, 'POST', {
        dataMode: 'demo',
        fields: { ...contractFields, evidence: [internal], paymentEvents: [] },
      }),
      { organizationId: ORG_ID },
    )
    expect(result.status).toBe(422)
    expect(
      (await f.database.client.query('select id from enterprise_commercial_contracts')).rows,
    ).toHaveLength(0)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(before)
  })
})
