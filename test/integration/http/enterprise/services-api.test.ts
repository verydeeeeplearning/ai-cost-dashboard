import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const fields = {
  dataMode: 'demo',
  name: '문의 응대',
  purpose: '정확한 문의 완료',
  ownerRole: '업무 책임자',
  consumerScope: '국내 고객',
  organizationalUnitId: null,
  effectivePeriod: {
    start: '2026-10-01T00:00:00Z',
    end: '2027-01-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  },
}
const path = `/api/organizations/${ORG_ID}/enterprise/services`

describe('전사 업무 HTTP 저장·조회', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    routes = createEnterpriseServiceRoutes({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ services: true }),
    })
  })
  afterEach(async () => f.database.close())

  it('본문의 서버 권한 필드를 거부하고 실제 개정과 고정 조회를 연결한다', async () => {
    expect(
      await callRoute(
        routes.servicesCreate,
        f.request(path, 'POST', { ...fields, createdBy: randomUUID() }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 400 })
    const created = await callRoute(routes.servicesCreate, f.request(path, 'POST', fields), {
      organizationId: ORG_ID,
    })
    expect(created.status).toBe(201)
    const view = created.body as { service: { id: string }; revision: { id: string } }
    const fixed = await callRoute(
      routes.serviceRead,
      f.request(`${path}/${view.service.id}?dataMode=demo&revisionId=${view.revision.id}`),
      { organizationId: ORG_ID, serviceId: view.service.id },
    )
    expect(fixed).toMatchObject({ status: 200, body: created.body })
    expect(
      (
        await callRoute(routes.servicesList, f.request(`${path}?dataMode=demo`), {
          organizationId: ORG_ID,
        })
      ).body,
    ).toMatchObject({ items: [created.body], nextCursor: null })
  })

  it('성공 재전송도 현재 역할을 검사하고 새 업무를 중복 생성하지 않는다', async () => {
    await f.role('editor')
    const key = randomUUID()
    const send = () =>
      callRoute(routes.servicesCreate, f.request(path, 'POST', fields, key), {
        organizationId: ORG_ID,
      })
    const first = await send()
    expect(first.status).toBe(201)
    expect(await send()).toMatchObject({ status: first.status, body: first.body })
    await f.role('viewer')
    expect(await send()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect((await f.database.client.query('select id from business_services')).rows).toHaveLength(1)
  })

  it('목록 커서를 다른 자료 모드에 재사용하지 못한다', async () => {
    for (const name of ['첫 업무', '다음 업무'])
      await callRoute(routes.servicesCreate, f.request(path, 'POST', { ...fields, name }), {
        organizationId: ORG_ID,
      })
    const first = await callRoute(routes.servicesList, f.request(`${path}?dataMode=demo&limit=1`), {
      organizationId: ORG_ID,
    })
    expect(first.status).toBe(200)
    const { nextCursor } = first.body as { nextCursor: string }
    expect(nextCursor).toBeTypeOf('string')
    expect(
      await callRoute(
        routes.servicesList,
        f.request(`${path}?dataMode=customer&limit=1&cursor=${nextCursor}`),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 400 })
    const second = await callRoute(
      routes.servicesList,
      f.request(`${path}?dataMode=demo&limit=1&cursor=${nextCursor}`),
      { organizationId: ORG_ID },
    )
    expect(second.status).toBe(200)
    expect((second.body as { items: unknown[] }).items).toHaveLength(1)
  })
})
