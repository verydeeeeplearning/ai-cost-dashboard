import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const period = { start: '2026-10-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const fields = {
  name: '공유 S',
  lifecycle: 'planned',
  kind: 'gpu',
  period,
  unit: 'gpu_hour',
  populationId: 'synthetic-support',
  capacity: null,
  currency: 'KRW',
  costLines: [],
}
const path = `/api/organizations/${ORG_ID}/enterprise/resource-pools`
describe('투자 leaf HTTP factory의 자원 저장 경계', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    routes = createEnterpriseInvestmentRoutes({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({
        resources: true,
        commercial_contracts: true,
        portfolios: true,
      }),
    })
  })
  afterEach(async () => f.database.close())
  it('엄격 본문·서버 생성 ID·저장된 개정 조회·낡은 generation을 검증한다', async () => {
    expect(
      await callRoute(
        routes.resourceCreate,
        f.request(path, 'POST', { dataMode: 'demo', fields, createdBy: randomUUID() }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 400 })
    const created = await callRoute(
      routes.resourceCreate,
      f.request(path, 'POST', { dataMode: 'demo', fields }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const view = created.body as {
      identity: { id: string; generation: number }
      revision: { id: string }
    }
    const params = { organizationId: ORG_ID, resourceId: view.identity.id }
    expect(
      await callRoute(
        routes.resourceRead,
        f.request(`${path}/${view.identity.id}?dataMode=demo`),
        params,
      ),
    ).toMatchObject({ status: 200, body: created.body })
    const revise = {
      dataMode: 'demo',
      expectedRevisionId: view.revision.id,
      expectedGeneration: 1,
      fields: { ...fields, name: '공유 S 수정' },
    }
    expect(
      await callRoute(
        routes.resourceRevise,
        f.request(`${path}/${view.identity.id}/revisions`, 'POST', revise),
        params,
      ),
    ).toMatchObject({ status: 201 })
    expect(
      await callRoute(
        routes.resourceRevise,
        f.request(`${path}/${view.identity.id}/revisions`, 'POST', revise),
        params,
      ),
    ).toMatchObject({ status: 409 })
  })
  it('반복 클릭은 한 자원만 만들며 역할 회수 뒤 replay는 금액과 본문을 반환하지 않는다', async () => {
    const key = randomUUID()
    const send = () =>
      callRoute(routes.resourceCreate, f.request(path, 'POST', { dataMode: 'demo', fields }, key), {
        organizationId: ORG_ID,
      })
    const first = await send()
    expect(first.status).toBe(201)
    expect(await send()).toMatchObject({ status: first.status, body: first.body })
    await f.role('viewer')
    expect(await send()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect(
      (await f.database.client.query('select id from enterprise_resource_pools')).rows,
    ).toHaveLength(1)
  })
})
