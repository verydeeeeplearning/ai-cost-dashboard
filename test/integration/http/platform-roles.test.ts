import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createPlatformRoleApiRoutes } from '@/infrastructure/http/routes/platform-role-api'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'
import { USER_ID, SECOND_USER_ID } from '../../support/platform-db'

describe('플랫폼 역할 API R1~R3', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    await f.database.client.query(
      "insert into platform_roles (user_id, role, source) values ($1,'platform_admin','environment')",
      [USER_ID],
    )
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [],
      platformRoles: ['platform_admin'],
    })
  })
  afterEach(async () => f.database.close())
  function send(
    action: 'R1' | 'R2' | 'R3',
    body: unknown = { role: 'price_publisher', reason: '가격 발행 담당 지정' },
    key = randomUUID(),
  ) {
    const routes = createPlatformRoleApiRoutes(f.deps)
    const path =
      action === 'R1'
        ? '/api/platform/roles?email=member%40example.com'
        : '/api/platform/roles/' + SECOND_USER_ID + (action === 'R2' ? '/grant' : '/revoke')
    return callRoute(
      routes[action],
      f.request(path, action === 'R1' ? 'GET' : 'POST', action === 'R1' ? undefined : body, key),
      action === 'R1' ? {} : { userId: SECOND_USER_ID },
    )
  }
  it('정확한 등록 사용자 조회와 역할 부여·회수·동일 요청 재전송은 감사 1개씩 유지한다', async () => {
    const found = await send('R1')
    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toContain('no-store')
    expect(found.body).toMatchObject({ items: [{ user: { id: SECOND_USER_ID } }] })
    const key = randomUUID()
    const granted = await send('R2', undefined, key)
    expect(granted.status).toBe(200)
    expect((await send('R2', undefined, key)).body).toEqual(granted.body)
    expect((await send('R3')).status).toBe(200)
    expect((await send('R3')).status).toBe(200)
    const audits = await f.database.client.query(
      "select organization_id, action from audit_events where action like 'platform_role.%' order by id",
    )
    expect(audits.rows).toEqual([
      { organization_id: null, action: 'platform_role.granted' },
      { organization_id: null, action: 'platform_role.revoked' },
    ])
  })
  it('관리자 역할을 회수한 뒤 성공한 요청을 재전송해도 과거 본문을 반환하지 않는다', async () => {
    const key = randomUUID()
    expect((await send('R2', undefined, key)).status).toBe(200)
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    expect(await send('R2', undefined, key)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    })
  })
  it('조직 관리자와 공개 가격 발행자는 역할 관리와 사용자 조회를 실행할 수 없다', async () => {
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: 'org', roles: ['admin'] }],
      platformRoles: ['price_publisher'],
    })
    expect((await send('R1')).status).toBe(403)
    expect((await send('R2')).status).toBe(403)
  })
  it('삭제 사용자는 404이고 잘못된 역할·이유는 422이며 알 수 없는 필드는 400이다', async () => {
    for (const body of [
      { role: 'platform_admin', reason: '잘못된 역할' },
      { role: 'price_publisher', reason: '' },
    ])
      expect((await send('R2', body)).status).toBe(422)
    expect(
      (await send('R2', { role: 'price_publisher', reason: '역할 변경', scope: 'public' })).status,
    ).toBe(400)
    await f.database.client.query(
      'update users set deleted_at=now(), email=null, display_name=null where id=$1',
      [SECOND_USER_ID],
    )
    expect((await send('R2')).status).toBe(404)
  })
  it('검색어 없는 목록은 열거하지 않고 거부하며 검색 이메일은 로그에 기록하지 않는다', async () => {
    const logs: string[] = []
    const routes = createPlatformRoleApiRoutes({ ...f.deps, log: (line) => logs.push(line) })
    expect((await callRoute(routes.R1, f.request('/api/platform/roles'))).status).toBe(422)
    const response = await callRoute(
      routes.R1,
      f.request('/api/platform/roles?email=member%40example.com'),
    )
    expect(response.status).toBe(200)
    expect(logs.join('')).not.toContain('member')
    expect(JSON.stringify(response.body)).not.toContain('clerk')
  })
})
