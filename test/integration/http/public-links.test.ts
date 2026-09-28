import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createPublicLinkApiRoutes } from '@/infrastructure/http/routes/public-link-api'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'
import type { IssuedPublicLinkDto } from '@/application/platform/dtos/sharing'
import { ORG_ID, SECOND_USER_ID } from '../../support/platform-db'

describe('공개 링크 API G1~G6', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let queries: string[]
  beforeEach(async () => {
    queries = []
    f = await createProjectHttpFixture((query) => queries.push(query))
  })
  afterEach(async () => f.database.close())
  async function setup() {
    const project = await f.project(),
      saved = await f.scenario(project.id)
    const routes = createPublicLinkApiRoutes({
      ...f.deps,
      tokens: { randomToken: async () => 'C'.repeat(43) },
    })
    const key = randomUUID(),
      path = `/api/scenario-revisions/${saved.revision.id}/public-links`
    const issued = await callRoute(
      routes.G2,
      f.request(path, 'POST', { acknowledged: true }, key),
      { revisionId: saved.revision.id },
    )
    expect(issued.status).toBe(201)
    return { project, saved, routes, key, path, issued: issued.body as IssuedPublicLinkDto }
  }
  it('원문 토큰은 멱등 응답에도 저장하지 않고, 같은 요청은 다시 발급하지 않는다', async () => {
    const s = await setup()
    const stored = await f.database.client.query(
      'select response_body from idempotency_keys where key=$1',
      [s.key],
    )
    expect(JSON.stringify(stored.rows)).not.toContain(s.issued.token!)
    const replay = await callRoute(
      s.routes.G2,
      f.request(s.path, 'POST', { acknowledged: true }, s.key),
      { revisionId: s.saved.revision.id },
    )
    expect(replay).toMatchObject({
      status: 201,
      body: { link: { id: s.issued.link.id }, token: null, url: null },
    })
    expect(
      (await f.database.client.query('select count(*)::int as count from public_links')).rows,
    ).toEqual([{ count: 1 }])
  })
  it('조회·목록·내보내기·폐기의 계약과 익명 캐시 머리글을 확인한다', async () => {
    const s = await setup(),
      headers = { 'X-Share-Token': s.issued.token! }
    queries.length = 0
    const response = await s.routes.G5(
      new Request('https://example.test/api/shared-revision', { headers }),
      { params: Promise.resolve({}) },
    )
    expect(response.status).toBe(200)
    expect(queries.length).toBeGreaterThan(0)
    expect(queries.some((query) => /\b(insert|update|delete|truncate)\b/i.test(query))).toBe(false)
    for (const [name, value] of [
      ['Cache-Control', 'no-store'],
      ['X-Robots-Tag', 'noindex, nofollow'],
      ['Referrer-Policy', 'no-referrer'],
    ] as const)
      expect(response.headers.get(name)).toBe(value)
    expect((await response.json()).scenarioName).toBe('기본안')
    expect(
      (await callRoute(s.routes.G1, f.request(s.path), { revisionId: s.saved.revision.id })).body,
    ).toMatchObject({ items: [{ id: s.issued.link.id }] })
    expect(
      (
        await callRoute(s.routes.G4, f.request(`/api/organizations/${ORG_ID}/public-links`), {
          organizationId: ORG_ID,
        })
      ).body,
    ).toMatchObject({
      items: [{ project: { id: s.project.id }, scenario: { id: s.saved.scenario.id } }],
    })
    expect(
      (
        await s.routes.G6(
          new Request('https://example.test/api/shared-revision/export?format=csv', { headers }),
          { params: Promise.resolve({}) },
        )
      ).status,
    ).toBe(200)
    const revoke = await callRoute(
      s.routes.G3,
      f.request(`/api/public-links/${s.issued.link.id}/revoke`, 'POST', {}),
      { linkId: s.issued.link.id },
    )
    expect(revoke).toMatchObject({ status: 200, body: { revokedAt: expect.any(String) } })
    const errors = []
    for (const token of [s.issued.token!, 'Z'.repeat(43), 'malformed']) {
      const r = await s.routes.G5(
        new Request('https://example.test/api/shared-revision', {
          headers: { 'X-Share-Token': token },
        }),
        { params: Promise.resolve({}) },
      )
      expect(r.status).toBe(404)
      const { requestId, ...body } = await r.json()
      expect(typeof requestId).toBe('string')
      errors.push(body)
    }
    expect(errors[0]).toEqual(errors[1])
    expect(errors[1]).toEqual(errors[2])
  })
  it('권한 없는 사용자는 발급·관리할 수 없다', async () => {
    const s = await setup()
    await f.role('viewer')
    expect(
      (
        await callRoute(s.routes.G2, f.request(s.path, 'POST', { acknowledged: true }), {
          revisionId: s.saved.revision.id,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await callRoute(s.routes.G4, f.request(`/api/organizations/${ORG_ID}/public-links`), {
          organizationId: ORG_ID,
        })
      ).status,
    ).toBe(403)
  })
  it.each(['role', 'membership', 'account'] as const)(
    '%s를 잃은 뒤 같은 발급 요청을 재전송하면, 이전 성공 응답을 반환하지 않는다',
    async (change) => {
      const s = await setup()
      await f.role('editor')
      const key = randomUUID()
      const routes = createPublicLinkApiRoutes({
        ...f.deps,
        tokens: { randomToken: async () => 'D'.repeat(43) },
      })
      const replay = () =>
        callRoute(routes.G2, f.request(s.path, 'POST', { acknowledged: true }, key), {
          revisionId: s.saved.revision.id,
        })
      expect((await replay()).status).toBe(201)
      // 행위자 스냅숏은 그대로 두고, DB의 현재 자격을 바꾼다.
      if (change === 'role')
        await f.database.client.query(
          "update memberships set roles = array['viewer'] where user_id=$1",
          [SECOND_USER_ID],
        )
      else if (change === 'membership')
        await f.database.client.query(
          "update memberships set status='removed', removed_at=now() where user_id=$1",
          [SECOND_USER_ID],
        )
      else
        await f.database.client.query(
          'update users set deleted_at=now(), email=null, display_name=null where id=$1',
          [SECOND_USER_ID],
        )
      const denied = await replay()
      expect(denied.status).toBe(change === 'role' ? 403 : change === 'membership' ? 404 : 401)
      expect(denied.body).not.toHaveProperty('link')
      expect(
        (await f.database.client.query('select count(*)::int as count from public_links')).rows,
      ).toEqual([{ count: 2 }])
    },
  )
})
