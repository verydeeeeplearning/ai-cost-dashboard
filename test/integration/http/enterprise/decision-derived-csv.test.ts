import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDecisionCommercialFixture } from '../../../support/decision-commercial-plan'
import { ReadCommercialCsv } from '@/application/enterprise/use-cases/read-commercial-csv'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { createEnterpriseDerivedCsvRoutes } from '@/infrastructure/http/routes/enterprise-derived-csv-api'
import { callRoute } from '../../../support/http'
let fixture: Awaited<ReturnType<typeof createDecisionCommercialFixture>>
beforeAll(async () => {
  fixture = await createDecisionCommercialFixture()
}, 120_000)
afterAll(async () => fixture?.f.database.close())
it('정상 저장한 합성 매출 CSV는 정밀 고정 값을 보존하고 보고 권리 회수 뒤 반환하지 않는다', async () => {
  const saved = await fixture.refresh('standard')
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  const revenue = (saved.body as ObservationViewDto).revision
  const reader = new ReadCommercialCsv(fixture.deps)
  const input = {
    scope: fixture.f.scope,
    planRevisionId: fixture.plan.id,
    expectedPlanHash: fixture.plan.payloadHash,
    revenueRevisionId: revenue.id,
    expectedRevenueHash: revenue.payloadHash,
    recognitionPolicy: 'service_period' as const,
  }
  const csv = await reader.execute(fixture.f.context, input)
  expect(csv.content).toContain('5000')
  expect(csv.content).toContain('"syntheticDependency","true"')
  expect(csv.contentHash).toBe(await fixture.deps.hasher.sha256Hex(csv.content))
  const unsupported = async (): Promise<never> => {
    throw new Error('이 fixture는 상품 CSV만 검증합니다.')
  }
  const routes = createEnterpriseDerivedCsvRoutes({
    ...fixture.deps,
    comparisons: { readInSnapshot: unsupported, listInSnapshot: unsupported },
    attributions: { listInSnapshot: unsupported },
  })
  const path = `${fixture.path}/csv?${new URLSearchParams({ dataMode: 'demo', recognitionPolicy: 'service_period', expectedPlanHash: fixture.plan.payloadHash, revenueRevisionId: revenue.id, expectedRevenueHash: revenue.payloadHash })}`
  const response = await routes.commercial(fixture.f.request(path), {
    params: Promise.resolve(fixture.params),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
  expect(await response.text()).toBe(csv.content)
  expect(
    (await callRoute(routes.commercial, fixture.f.request(`${path}&dataMode=demo`), fixture.params))
      .status,
  ).toBe(400)
  const sourceContext = {
    scope: 'organization' as const,
    organizationId: fixture.f.scope.organizationId,
    dataMode: 'demo' as const,
  }
  const prior = await fixture.f.common.readSnapshot(async (tx) => {
    const control = await tx.evidence.getSourceControl(
      sourceContext,
      fixture.prepared.sourceRevisionId,
    )
    if (!control?.currentRightsRevisionId) throw new Error('합성 원천 권리가 필요합니다.')
    const rights = await tx.evidence.getRightsRevision(
      sourceContext,
      control.currentRightsRevisionId,
    )
    if (!rights) throw new Error('고정 권리가 필요합니다.')
    return { control, rights }
  })
  const reviewer = new ReviewEnterpriseSourceRights({
    uow: fixture.f.common,
    clock: { now: () => fixture.f.context.now.toISOString() },
    ids: fixture.deps.ids,
    hasher: fixture.deps.hasher,
  })
  const revoked = await reviewer.execute(
    fixture.f.context.actor,
    sourceContext,
    fixture.prepared.sourceRevisionId,
    { ...prior.rights, permissions: { ...prior.rights.permissions, internal_report: 'denied' } },
    { revisionId: prior.rights.id, generation: prior.control.rightsGeneration },
  )
  const stored = await fixture.f.observations.read(fixture.f.context, {
    scope: fixture.f.scope,
    recordKind: 'revenue_dataset',
    revisionId: revenue.id,
  })
  expect(stored.revision).toEqual(revenue)
  // 이 경로는 고정 자료 열기가 아니라 상품·매출의 새 비교 계산입니다.
  expect((await fixture.read(revenue.id)).status).toBe(403)
  await expect(reader.execute(fixture.f.context, input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
  expect(await callRoute(routes.commercial, fixture.f.request(path), fixture.params)).toMatchObject(
    {
      status: 403,
      body: { code: 'EVIDENCE_ACCESS_REVOKED', retryable: false },
    },
  )
  await reviewer.execute(
    fixture.f.context.actor,
    sourceContext,
    fixture.prepared.sourceRevisionId,
    prior.rights,
    { revisionId: revoked.id, generation: prior.control.rightsGeneration + 1 },
  )
  expect((await fixture.read(revenue.id)).status).toBe(200)
  expect(await reader.execute(fixture.f.context, input)).toEqual(csv)
  expect(fixture.plan.payloadHash).toBe(input.expectedPlanHash)
  expect(revenue.payloadHash).toBe(input.expectedRevenueHash)
}, 120_000)
