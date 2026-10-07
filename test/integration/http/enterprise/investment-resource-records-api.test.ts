import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
const base = `/api/organizations/${ORG_ID}/enterprise`,
  evidence = [
    {
      scope: 'public' as const,
      dataType: 'synthetic_fixture' as const,
      revisionId: 'resource-api-fixture-v1',
      applicabilityRevisionId: 'resource-api-usage-v1',
    },
  ]
describe('자원 원천·사용·배부의 HTTP 저장과 재조회', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>,
    commands: EnterpriseInvestments,
    routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  beforeEach(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const deps = {
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    }
    commands = new EnterpriseInvestments(deps)
    routes = createEnterpriseInvestmentRoutes(deps)
  })
  afterEach(async () => f.database.close())
  async function pool(sensitive = false) {
    const line = {
      id: randomUUID(),
      economicEventId: randomUUID(),
      sourceLineKey: 'support-source',
      cost: calculatedCost(Money.of(Decimal.parse('3000000'), 'KRW')),
      recognitionBasis: 'period_cost' as const,
      period: f.period,
      inclusion: 'included' as const,
      exclusionReason: null,
      includedInEconomicEventId: null,
      provenance: {
        sourceKind: sensitive ? ('commercial_contract' as const) : ('synthetic_fixture' as const),
        syntheticDependency: true,
      },
    }
    return commands.reviseResource(f.context, {
      scope: f.scope,
      fields: {
        name: '계획 S',
        lifecycle: 'planned',
        kind: 'gpu',
        period: f.period,
        unit: 'gpu_hour',
        populationId: 'usage-cohort',
        capacity: null,
        currency: 'KRW',
        costLines: [line],
      },
    })
  }
  it('demo 실제 사용 mock을 가정·합성으로 보존하고 저장·재방문·반복 클릭에서 source와 감사를 중복하지 않는다', async () => {
    const fixed = await pool(),
      key = randomUUID(),
      body = {
        dataMode: 'demo',
        source: {
          poolRevisionId: fixed.revision.id,
          serviceId: f.service.service.id,
          serviceRevisionId: f.service.revision.id,
          kind: 'actual',
          quantity: {
            value: '40',
            unit: 'gpu_hour',
            populationId: 'usage-cohort',
            period: f.period,
          },
          measurementDatasetRevisionId: null,
          datumBasis: 'assumed',
          completeness: 'complete',
          syntheticDependency: true,
          evidence,
        },
      }
    const send = () =>
      callRoute(
        routes.resourceUsageSourceCreate,
        f.request(`${base}/resource-usage-sources`, 'POST', body, key),
        { organizationId: ORG_ID },
      )
    const created = await send()
    expect(created.status).toBe(201)
    expect((await send()).body).toEqual(created.body)
    const revision = created.body as { id: string; sourceUsageId: string }
    expect(
      (await f.database.client.query('select id from enterprise_resource_usage_sources')).rows,
    ).toHaveLength(1)
    expect(
      await callRoute(
        routes.resourceUsageRead,
        f.request(`${base}/resource-usage-revisions/${revision.id}?dataMode=demo`),
        { organizationId: ORG_ID, revisionId: revision.id },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        revision: { quantity: { value: '40' } },
        result: {
          actual: '40',
          utilization: null,
          capacityStatus: 'unknown',
          technicalSloValidated: false,
        },
      },
    })
    const source = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.resources.getUsageSource(f.scope, revision.sourceUsageId),
    )
    expect(source).toMatchObject({
      datumBasis: 'assumed',
      syntheticDependency: true,
      measurementDatasetRevisionId: null,
    })
    await f.role('viewer')
    expect(await send()).toMatchObject({ status: 403 })
  })
  it('원천300만의60/30/미배분10을 고정 정책으로 저장하며 같은 source를 이중 집계하지 않는다', async () => {
    const fixed = await pool(),
      service = await new BusinessServices(f.dependencies).create(f.context, {
        scope: f.scope,
        fields: {
          name: 'C 업무',
          purpose: '공유 자원 수요',
          ownerRole: '운영',
          consumerScope: '고객',
          organizationalUnitId: null,
          effectivePeriod: f.period,
        },
      })
    const created = await callRoute(
      routes.resourceAllocationCreate,
      f.request(`${base}/resource-allocations`, 'POST', {
        dataMode: 'demo',
        fields: {
          poolRevisionId: fixed.revision.id,
          sourceCostLineId: fixed.revision.costLines[0]!.id,
          policy: { kind: 'fixed_ratio', minorUnit: '1' },
          recipients: [
            { serviceRevisionId: f.service.revision.id, weight: '0.6' },
            { serviceRevisionId: service.revision.id, weight: '0.3' },
          ],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const body = created.body as {
      revision: { id: string }
      result: { allocations: { amount: { amount: string } }[]; unallocated: { amount: string } }
    }
    expect(body.result.allocations.map((row) => row.amount.amount).sort()).toEqual([
      '1800000',
      '900000',
    ])
    expect(body.result.unallocated.amount).toBe('300000')
    expect(
      await callRoute(
        routes.resourceAllocationRead,
        f.request(`${base}/resource-allocation-revisions/${body.revision.id}?dataMode=demo`),
        { organizationId: ORG_ID, revisionId: body.revision.id },
      ),
    ).toMatchObject({ status: 200, body })
  })
  it('민감 계약 비용을 자원 원천·배부 preview 차액으로 읽거나 재전송하지 못한다', async () => {
    const fixed = await pool(true)
    await f.role('editor')
    expect(
      await callRoute(
        routes.resourceRead,
        f.request(
          `${base}/resource-pools/${fixed.identity.id}?dataMode=demo&revisionId=${fixed.revision.id}`,
        ),
        { organizationId: ORG_ID, resourceId: fixed.identity.id },
      ),
    ).toMatchObject({ status: 403 })
    expect(
      await callRoute(
        routes.resourceAllocationCreate,
        f.request(`${base}/resource-allocations`, 'POST', {
          dataMode: 'demo',
          fields: {
            poolRevisionId: fixed.revision.id,
            sourceCostLineId: fixed.revision.costLines[0]!.id,
            policy: { kind: 'fixed_ratio', minorUnit: '1' },
            recipients: [{ serviceRevisionId: f.service.revision.id, weight: '0.6' }],
          },
        }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 403 })
    expect(
      (await f.database.client.query('select id from enterprise_resource_allocations')).rows,
    ).toHaveLength(0)
  })
})
