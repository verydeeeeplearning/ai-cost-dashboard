import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBillingApiRoutes } from '@/infrastructure/http/routes/billing-api'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>

const HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id,note'
const row = (project: string, note: string) =>
  `acct,2026-09-01,2026-09-02,cost,r-${randomUUID()},reported_cost,10,USD,charge,${project},${note}`

describe('실적 자료의 비밀 값·조직 격리(2C 7-10, Test 7.28)', () => {
  let f: Fixture
  let routes: ReturnType<typeof createBillingApiRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    routes = createBillingApiRoutes(f.deps)
  })
  afterEach(async () => f.database.close())

  const upload = (rows: readonly string[], organizationId = ORG_ID) =>
    callRoute(
      routes.M5,
      f.request(`/api/organizations/${organizationId}/billing/imports`, 'POST', {
        provider: 'openai',
        fileName: 'billing.csv',
        content: [HEADER, ...rows].join('\n'),
      }),
      { organizationId },
    )
  const count = async (sql: string) =>
    Number((await f.database.client.query<{ c: string }>(sql)).rows[0]!.c)

  it('선택 텍스트 열에 키 원문이나 이메일이 있으면 파일 전체를 422로 거부하고, 원문 바이트와 배치를 저장하지 않는다', async () => {
    // Act
    const key = await upload([row('proj_a', '정상'), row('proj_a', 'sk-proj-abcdefghijklmnop1234')])
    const email = await upload([row('owner@example.com', '')])

    // Assert
    for (const response of [key, email]) {
      expect(response.status).toBe(422)
      expect(response.body).toMatchObject({
        code: 'INVALID_IMPORT',
        fieldErrors: [expect.objectContaining({ path: 'file', code: 'SECRET_VALUE' })],
      })
      expect(JSON.stringify(response.body)).not.toContain('sk-proj-')
      expect(JSON.stringify(response.body)).not.toContain('owner@example.com')
    }
    expect(await count('select count(*) as c from billing_imports')).toBe(0)
    expect(
      await count("select count(*) as c from source_evidence where source_url like 'upload:%'"),
    ).toBe(0)
  })

  it('다른 조직의 구성원은 배치 상세·목록을 존재 여부를 알 수 없는 404로 거부한다', async () => {
    // Arrange
    const created = await upload([row('proj_a', '')])
    const importId = (created.body as { import: { id: string } }).import.id
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: SECOND_ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    })

    // Act
    const detail = await callRoute(routes.M6, f.request(`/api/billing/imports/${importId}`), {
      importId,
    })
    const list = await callRoute(
      routes.M5L,
      f.request(`/api/organizations/${ORG_ID}/billing/imports`),
      { organizationId: ORG_ID },
    )

    // Assert
    expect(created.status).toBe(201)
    expect(detail.status).toBe(404)
    expect(list.status).toBe(404)
  })
})
