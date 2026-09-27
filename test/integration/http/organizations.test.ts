import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import { parsePlatformConfig, type PlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createOrganizationApiRoutes } from '@/infrastructure/http/routes/organization-api'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { callRoute } from '../../support/http'
import {
  ORG_ID,
  SECOND_ORG_ID,
  SECOND_USER_ID,
  USER_ID,
  seedPlatformIdentity,
} from '../../support/platform-db'

const NOW = new Date('2026-09-02T00:00:00.000Z')
const admin: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [
    { organizationId: ORG_ID, roles: ['admin'] },
    { organizationId: SECOND_ORG_ID, roles: ['admin'] },
  ],
  platformRoles: [],
}
const editor: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}

function config(): PlatformConfig {
  const parsed = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error('테스트 설정이 올바르지 않다.')
  return parsed.config
}

function request(
  path: string,
  options: { method?: string; body?: unknown; key?: string; bearer?: boolean } = {},
) {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {}
  if (method !== 'GET') {
    headers.Origin = 'https://example.test'
    headers.Authorization = options.bearer === false ? '' : 'Bearer session-token'
    if (options.key !== undefined) headers['Idempotency-Key'] = options.key
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  }
  return new Request(`https://example.test${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
}

describe('조직 API B1~B12와 계정 API C1~C2', () => {
  let database: TestDatabase
  let actor: Actor
  let sequence: number
  let requestNumber: number

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    actor = admin
    sequence = 1
    requestNumber = 0
  })

  afterEach(async () => {
    await database.close()
  })

  function routes() {
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    return createOrganizationApiRoutes({
      config: config(),
      requestId: () => `request-${++requestNumber}`,
      now: () => 1000,
      requestNow: () => NOW,
      log: () => undefined,
      currentActor: { current: async () => actor },
      idempotency: {
        store: new DrizzleIdempotencyStore(database.db),
        unitOfWork,
        hasher: new Sha256Hasher(),
      },
      unitOfWork,
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'member@example.com',
          displayName: '구성원',
        }),
      },
      ids: { next: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}` },
      platformAdminEmails: [],
    })
  }

  it('B1~B12와 C1의 조회 경로는 요청한 목록과 페이지 구조를 반환한다', async () => {
    const handlers = routes()
    const cases = [
      ['B1', '/api/organizations', {}, 'items'],
      ['B3', `/api/organizations/${ORG_ID}/members`, { organizationId: ORG_ID }, 'items'],
      ['B6', `/api/organizations/${ORG_ID}/invitations`, { organizationId: ORG_ID }, 'items'],
      ['B9', '/api/me/invitations', {}, 'items'],
      ['B12', `/api/organizations/${ORG_ID}/audit-events`, { organizationId: ORG_ID }, 'items'],
      ['C1', '/api/me', {}, 'provisioned'],
    ] as const
    for (const [id, path, params, field] of cases) {
      const response = await callRoute(handlers[id], request(path), params)
      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty(field)
    }
  })

  it('B2의 감사 기록은 응답 요청 ID와 같고, 같은 멱등 키의 재전송은 변경을 반복하지 않는다', async () => {
    const handlers = routes()
    const path = `/api/organizations/${ORG_ID}`
    const first = await callRoute(
      handlers.B2,
      request(path, { method: 'PATCH', body: { name: '새 조직' }, key: 'rename_request_1' }),
      { organizationId: ORG_ID },
    )
    const second = await callRoute(
      handlers.B2,
      request(path, { method: 'PATCH', body: { name: '새 조직' }, key: 'rename_request_1' }),
      { organizationId: ORG_ID },
    )
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.body).toEqual(first.body)
    expect(second.headers.get('x-request-id')).not.toBe(first.headers.get('x-request-id'))
    const audit = await database.client.query<{ request_id: string }>(
      "select request_id from audit_events where action = 'organization.renamed'",
    )
    expect(audit.rows).toEqual([{ request_id: first.headers.get('x-request-id') }])
  })

  it('B2~B8은 다른 조직 404, 같은 조직의 권한 부족 403을 구분하고 요청 ID를 포함한다', async () => {
    actor = editor
    const handlers = routes()
    const other = await callRoute(
      handlers.B2,
      request(`/api/organizations/${SECOND_ORG_ID}`, {
        method: 'PATCH',
        body: { name: '변경' },
        key: 'other_org_1',
      }),
      { organizationId: SECOND_ORG_ID },
    )
    const forbidden = await callRoute(
      handlers.B2,
      request(`/api/organizations/${ORG_ID}`, {
        method: 'PATCH',
        body: { name: '변경' },
        key: 'same_org_1',
      }),
      { organizationId: ORG_ID },
    )
    expect(other).toMatchObject({ status: 404, body: { code: 'NOT_FOUND', retryable: false } })
    expect(forbidden).toMatchObject({ status: 403, body: { code: 'FORBIDDEN', retryable: false } })
    expect((other.body as { requestId: string }).requestId).toBe(other.headers.get('x-request-id'))
    expect((forbidden.body as { requestId: string }).requestId).toBe(
      forbidden.headers.get('x-request-id'),
    )
  })

  it('B4~B8과 B10~B11의 변경 경로는 역할과 초대 상태를 저장한다', async () => {
    const handlers = routes()
    const memberPath = `/api/organizations/${ORG_ID}/members/${SECOND_USER_ID}`
    expect(
      (
        await callRoute(
          handlers.B4,
          request(memberPath, {
            method: 'PATCH',
            body: { roles: ['budget_approver'] },
            key: 'change_roles_1',
          }),
          { organizationId: ORG_ID, userId: SECOND_USER_ID },
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await callRoute(
          handlers.B5,
          request(memberPath, { method: 'DELETE', key: 'remove_member_1' }),
          { organizationId: ORG_ID, userId: SECOND_USER_ID },
        )
      ).status,
    ).toBe(200)
    const invitationPath = `/api/organizations/${ORG_ID}/invitations`
    const created = await callRoute(
      handlers.B7,
      request(invitationPath, {
        method: 'POST',
        body: { email: 'member@example.com', roles: ['viewer'] },
        key: 'create_invite_1',
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const invitationId = (created.body as { id: string }).id
    expect(
      (
        await callRoute(
          handlers.B8,
          request(`/api/invitations/${invitationId}/revoke`, {
            method: 'POST',
            body: {},
            key: 'revoke_invite_1',
          }),
          { invitationId },
        )
      ).status,
    ).toBe(200)
    const another = await callRoute(
      handlers.B7,
      request(invitationPath, {
        method: 'POST',
        body: { email: 'other@example.com', roles: ['viewer'] },
        key: 'create_invite_2',
      }),
      { organizationId: ORG_ID },
    )
    expect(another.status).toBe(201)
  })

  it('C2는 등록 전 사용자에게 개인 조직을 만들고, 멱등 키 없이 응답한다', async () => {
    await database.close()
    database = await createTestDatabase()
    actor = { kind: 'registration_required', clerkUserId: 'clerk-new-user' }
    const handlers = routes()
    const response = await callRoute(handlers.C2, request('/api/me', { method: 'POST', body: {} }))
    expect(response).toMatchObject({ status: 200, body: { created: true, provisioned: true } })
    expect((await database.client.query('select id from organizations')).rows).toHaveLength(1)
  })

  it('B10과 B11은 현재 확인된 이메일의 초대를 수락하거나 거절한다', async () => {
    await database.client.query(
      "update memberships set status = 'removed', removed_at = now() where organization_id = $1 and user_id = $2",
      [ORG_ID, SECOND_USER_ID],
    )
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ($1, $2, 'member@example.com', array['viewer']::text[], 'pending', $3,
               '2026-09-08T00:00:00.000Z')`,
      ['00000000-0000-4000-8000-000000000301', ORG_ID, USER_ID],
    )
    actor = editor
    const handlers = routes()
    const firstId = '00000000-0000-4000-8000-000000000301'
    const accepted = await callRoute(
      handlers.B10,
      request(`/api/invitations/${firstId}/accept`, {
        method: 'POST',
        body: {},
        key: 'accept_invite_1',
      }),
      { invitationId: firstId },
    )
    expect(accepted).toMatchObject({ status: 200, body: { organization: { id: ORG_ID } } })
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ($1, $2, 'member@example.com', array['viewer']::text[], 'pending', $3,
               '2026-09-08T00:00:00.000Z')`,
      ['00000000-0000-4000-8000-000000000302', ORG_ID, USER_ID],
    )
    const secondId = '00000000-0000-4000-8000-000000000302'
    const declined = await callRoute(
      handlers.B11,
      request(`/api/invitations/${secondId}/decline`, {
        method: 'POST',
        body: {},
        key: 'decline_invite_1',
      }),
      { invitationId: secondId },
    )
    expect(declined).toMatchObject({ status: 200, body: { status: 'declined' } })
    const rows = await database.client.query<{ status: string }>(
      'select status from invitations order by id',
    )
    expect(rows.rows.map((row) => row.status)).toEqual(['accepted', 'declined'])
  })

  it('B3, B6, B12는 고정 순서의 목록을 커서로 나눠 반환한다', async () => {
    const handlers = routes()
    const membersPath = `/api/organizations/${ORG_ID}/members`
    const firstMembers = await callRoute(handlers.B3, request(`${membersPath}?limit=1`), {
      organizationId: ORG_ID,
    })
    const memberCursor = (firstMembers.body as { nextCursor: string }).nextCursor
    expect(memberCursor).toEqual(expect.any(String))
    const nextMembers = await callRoute(
      handlers.B3,
      request(`${membersPath}?limit=1&cursor=${encodeURIComponent(memberCursor)}`),
      { organizationId: ORG_ID },
    )
    expect((nextMembers.body as { items: unknown[] }).items).toHaveLength(1)
    expect((nextMembers.body as { nextCursor: string | null }).nextCursor).toBeNull()

    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values
       ('00000000-0000-4000-8000-000000000301', $1, 'first@example.com', array['viewer']::text[], 'pending', $2, '2026-09-08T00:00:00.000Z'),
       ('00000000-0000-4000-8000-000000000302', $1, 'second@example.com', array['viewer']::text[], 'pending', $2, '2026-09-08T00:00:00.000Z')`,
      [ORG_ID, USER_ID],
    )
    const invitePath = `/api/organizations/${ORG_ID}/invitations`
    const firstInvites = await callRoute(handlers.B6, request(`${invitePath}?limit=1`), {
      organizationId: ORG_ID,
    })
    const inviteCursor = (firstInvites.body as { nextCursor: string }).nextCursor
    expect(inviteCursor).toEqual(expect.any(String))
    const nextInvites = await callRoute(
      handlers.B6,
      request(`${invitePath}?limit=1&cursor=${encodeURIComponent(inviteCursor)}`),
      { organizationId: ORG_ID },
    )
    expect((nextInvites.body as { items: unknown[] }).items).toHaveLength(1)

    const organizationPath = `/api/organizations/${ORG_ID}`
    for (const [name, key] of [
      ['첫 변경', 'rename_page_1'],
      ['두 번째 변경', 'rename_page_2'],
    ]) {
      expect(
        (
          await callRoute(
            handlers.B2,
            request(organizationPath, { method: 'PATCH', body: { name }, key }),
            { organizationId: ORG_ID },
          )
        ).status,
      ).toBe(200)
    }
    const auditPath = `/api/organizations/${ORG_ID}/audit-events`
    const firstAudit = await callRoute(
      handlers.B12,
      request(`${auditPath}?limit=1&action=organization`),
      { organizationId: ORG_ID },
    )
    const auditCursor = (firstAudit.body as { nextCursor: string }).nextCursor
    expect(auditCursor).toEqual(expect.any(String))
    const nextAudit = await callRoute(
      handlers.B12,
      request(`${auditPath}?limit=1&action=organization&cursor=${encodeURIComponent(auditCursor)}`),
      { organizationId: ORG_ID },
    )
    expect((nextAudit.body as { items: unknown[] }).items).toHaveLength(1)
    expect((nextAudit.body as { nextCursor: string | null }).nextCursor).toBeNull()
  })

  it('B3~B7과 B12는 다른 조직 404와 같은 조직의 권한 부족 403을 구분한다', async () => {
    actor = editor
    const handlers = routes()
    const cases = [
      { id: 'B3', method: 'GET', suffix: '/members', body: undefined },
      { id: 'B4', method: 'PATCH', suffix: `/members/${USER_ID}`, body: { roles: ['viewer'] } },
      { id: 'B5', method: 'DELETE', suffix: `/members/${USER_ID}`, body: undefined },
      { id: 'B6', method: 'GET', suffix: '/invitations', body: undefined },
      {
        id: 'B7',
        method: 'POST',
        suffix: '/invitations',
        body: { email: 'new@example.com', roles: ['viewer'] },
      },
      { id: 'B12', method: 'GET', suffix: '/audit-events?action=calculation', body: undefined },
    ] as const
    for (const [index, entry] of cases.entries()) {
      const invoke = (organizationId: string) =>
        callRoute(
          handlers[entry.id],
          request(`/api/organizations/${organizationId}${entry.suffix}`, {
            method: entry.method,
            body: entry.body,
            key: `permission_${index}_${organizationId === ORG_ID ? 'same' : 'other'}`,
          }),
          { organizationId, userId: USER_ID },
        )
      expect(await invoke(SECOND_ORG_ID)).toMatchObject({
        status: 404,
        body: { code: 'NOT_FOUND' },
      })
      expect(await invoke(ORG_ID)).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    }
  })

  it('B8은 다른 조직의 초대 ID를 404로 숨기고, 같은 조직의 권한 부족은 403이다', async () => {
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values
       ('00000000-0000-4000-8000-000000000301', $1, 'first@example.com', array['viewer']::text[], 'pending', $3, '2026-09-08T00:00:00.000Z'),
       ('00000000-0000-4000-8000-000000000302', $2, 'second@example.com', array['viewer']::text[], 'pending', $3, '2026-09-08T00:00:00.000Z')`,
      [ORG_ID, SECOND_ORG_ID, USER_ID],
    )
    actor = editor
    const handlers = routes()
    for (const [id, code, status] of [
      ['00000000-0000-4000-8000-000000000302', 'NOT_FOUND', 404],
      ['00000000-0000-4000-8000-000000000301', 'FORBIDDEN', 403],
    ] as const) {
      const response = await callRoute(
        handlers.B8,
        request(`/api/invitations/${id}/revoke`, { method: 'POST', body: {}, key: `revoke_${id}` }),
        { invitationId: id },
      )
      expect(response).toMatchObject({ status, body: { code } })
    }
  })

  it('감사 기록 추가가 실패하면, 조직 변경과 멱등 처리 중 기록을 되돌리고 같은 키로 재시도한다', async () => {
    await database.client.exec(`
      create function reject_test_audit() returns trigger language plpgsql as $$
      begin raise exception using errcode = 'P0001', message = 'audit blocked'; end; $$;
      create trigger reject_test_audit_insert before insert on audit_events
        for each row execute function reject_test_audit();
    `)
    const handlers = routes()
    const path = `/api/organizations/${ORG_ID}`
    const send = () =>
      callRoute(
        handlers.B2,
        request(path, {
          method: 'PATCH',
          body: { name: '원자성 확인' },
          key: 'atomic_rename_1',
        }),
        { organizationId: ORG_ID },
      )
    expect((await send()).status).toBe(500)
    expect(
      (
        await database.client.query<{ name: string }>(
          'select name from organizations where id = $1',
          [ORG_ID],
        )
      ).rows[0]?.name,
    ).toBe('첫 조직')
    expect((await database.client.query('select id from audit_events')).rows).toEqual([])
    expect((await database.client.query('select key from idempotency_keys')).rows).toEqual([])

    await database.client.exec('drop trigger reject_test_audit_insert on audit_events;')
    expect((await send()).status).toBe(200)
    expect(
      (
        await database.client.query<{ name: string }>(
          'select name from organizations where id = $1',
          [ORG_ID],
        )
      ).rows[0]?.name,
    ).toBe('원자성 확인')
    expect((await database.client.query('select id from audit_events')).rows).toHaveLength(1)
    expect((await database.client.query('select key from idempotency_keys')).rows).toHaveLength(1)
  })

  it('경로 ID와 목록 조회 조건이 잘못되면, 요청 오류를 반환한다', async () => {
    const handlers = routes()
    const badId = await callRoute(
      handlers.B2,
      request('/api/organizations/not-a-uuid', {
        method: 'PATCH',
        body: { name: '변경' },
        key: 'bad_path_1',
      }),
      { organizationId: 'not-a-uuid' },
    )
    expect(badId).toMatchObject({ status: 400, body: { code: 'MALFORMED_REQUEST' } })
    for (const [id, path] of [
      ['B3', `/api/organizations/${ORG_ID}/members?limit=0`],
      ['B6', `/api/organizations/${ORG_ID}/invitations?status=unknown`],
      ['B12', `/api/organizations/${ORG_ID}/audit-events?cursor=invalid`],
      ['B12', `/api/organizations/${ORG_ID}/audit-events?actorUserId=invalid`],
      ['B12', `/api/organizations/${ORG_ID}/audit-events?action=calculation&cursor=invalid`],
      ['B12', `/api/organizations/${ORG_ID}/audit-events?action=calculation&from=invalid`],
      [
        'B12',
        `/api/organizations/${ORG_ID}/audit-events?action=calculation&from=2026-09-02T00%3A00%3A00.000Z&to=2026-09-01T00%3A00%3A00.000Z`,
      ],
    ] as const) {
      const response = await callRoute(handlers[id], request(path), { organizationId: ORG_ID })
      expect(response).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    }
  })
})
