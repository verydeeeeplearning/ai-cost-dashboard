import { afterAll, beforeAll, expect, it } from 'vitest'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type { DecisionCommercialPlanView } from '@/application/enterprise/dtos/decision-commercial-plan'
import { createDecisionCommercialFixture } from '../../../support/decision-commercial-plan'
import { callRoute } from '../../../support/http'
import { createDecisionCommercialRoutes } from '@/infrastructure/http/routes/enterprise-decision-commercial-api'
let fixture: Awaited<ReturnType<typeof createDecisionCommercialFixture>>
beforeAll(async () => {
  fixture = await createDecisionCommercialFixture()
}, 120_000)
afterAll(async () => fixture?.f.database.close())
it('원천·mapping 재입력 없이 합성 feed를 고정·갱신하고 상품 가정과 분리하여 다시 조회한다', async () => {
  const before = await fixture.read()
  expect(before.status).toBe(200)
  expect((before.body as DecisionCommercialPlanView).feed.allowed).toBe(true)
  expect((before.body as DecisionCommercialPlanView).preview.revenue).toMatchObject({
    status: 'unknown',
    reasonCode: 'REVENUE_MISSING',
  })
  const first = await fixture.refresh('standard')
  expect(first.status, JSON.stringify(first.body)).toBe(201)
  const firstView = first.body as ObservationViewDto
  const fixed = await fixture.read(firstView.revision.id)
  expect(fixed.status).toBe(200)
  const firstFixed = fixed.body as DecisionCommercialPlanView
  expect(firstFixed.preview.revenue).toMatchObject({
    status: 'calculated',
    revenue: '5000',
    basis: 'assumed',
    syntheticDependency: true,
  })
  expect(firstFixed.preview.result.observedRevenue).toBeNull()
  expect(firstFixed.syntheticRevenueContribution).toEqual({ amount: '-7000', currency: 'USD' })
  const second = await fixture.refresh('refund', {
    id: firstView.revision.id,
    entityId: firstView.revision.entityId,
    generation: firstView.generation,
  })
  expect(second.status, JSON.stringify(second.body)).toBe(201)
  const secondView = second.body as ObservationViewDto
  const updated = await fixture.read(secondView.revision.id)
  expect(updated.status).toBe(200)
  expect((updated.body as DecisionCommercialPlanView).preview.revenue).toMatchObject({
    revenue: '4700',
  })
  expect((updated.body as DecisionCommercialPlanView).plan.revision.payloadHash).toBe(
    firstFixed.plan.revision.payloadHash,
  )
  const stale = await fixture.refresh('standard', {
    id: firstView.revision.id,
    entityId: firstView.revision.entityId,
    generation: firstView.generation,
  })
  expect(stale.status).toBeGreaterThanOrEqual(400)
  const again = await fixture.refresh('standard', {
    id: secondView.revision.id,
    entityId: secondView.revision.entityId,
    generation: secondView.generation,
  })
  expect(again.status, JSON.stringify(again.body)).toBe(201)
  expect((await fixture.read(firstView.revision.id)).status).toBe(200)
}, 120_000)
it('중복 query·다른 조직·customer 합성 실행은 거절한다', async () => {
  const duplicate = await callRoute(
    fixture.routes.read,
    fixture.f.request(`${fixture.path}?dataMode=demo&dataMode=demo`),
    fixture.params,
  )
  expect(duplicate.status).toBe(400)
  const customer = await callRoute(
    fixture.routes.read,
    fixture.f.request(`${fixture.path}?dataMode=customer`),
    fixture.params,
  )
  expect(customer.status).toBe(422)
  const otherOrganizationId = '00000000-0000-4000-8000-000000009999'
  const other = await callRoute(
    fixture.routes.read,
    fixture.f.request(
      `${fixture.path.replace(fixture.f.scope.organizationId, otherOrganizationId)}?dataMode=demo`,
    ),
    { ...fixture.params, organizationId: otherOrganizationId },
  )
  expect(other.status).toBeGreaterThanOrEqual(400)
})
it('확정 뒤 audit가 실패하면 import·고정 매출과 head 변경을 함께 rollback한다', async () => {
  const counts = async () =>
    (
      await fixture.f.database.client.query<{ imports: string; revisions: string }>(
        "select (select count(*)::text from observation_revenue_imports where organization_id=$1) as imports, (select count(*)::text from observation_revisions where organization_id=$1 and record_kind='revenue_dataset') as revisions",
        [fixture.f.scope.organizationId],
      )
    ).rows[0]
  const before = await counts()
  const routes = createDecisionCommercialRoutes({
    ...fixture.deps,
    recordObservationAudit: async (tx, context, event) => {
      if (event.action === 'measurement.confirmed') throw new Error('synthetic late audit failure')
      await fixture.deps.recordObservationAudit(tx, context, event)
    },
  })
  const result = await callRoute(
    routes.refresh,
    fixture.f.request(`${fixture.path}/synthetic-revenue`, 'POST', {
      dataMode: 'demo',
      feedKey: 'standard',
      expectedRevisionId: null,
      expectedGeneration: 0,
    }),
    fixture.params,
  )
  expect(result.status).toBe(500)
  expect(await counts()).toEqual(before)
})
