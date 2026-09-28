import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleActivityReader } from '@/infrastructure/db/repositories/activity-reader'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createOrganizationApiRoutes } from '@/infrastructure/http/routes/organization-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { callRoute } from '../../support/http'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import {
  seedProjectFoundation,
  insertRevision,
  insertRun,
  ORG_ID,
  SECOND_ORG_ID,
  USER_ID,
  SCENARIO_ID,
  REVISION_ID,
  RUN_ID,
} from '../../support/platform-project-db'

describe('합친 감사·개정·계산 이력', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
    await insertRevision(database)
    await insertRun(database, RUN_ID, 'completed')
    await database.client.query(
      "insert into audit_events (organization_id, actor_kind, actor_user_id, action, target_type, target_id, request_id, details, occurred_at) values ($1, 'user', $2, 'scenario.created', 'scenario', $3, 'audit-request', '{\"source\":\"editor\"}'::jsonb, '2026-09-28T00:00:00Z')",
      [ORG_ID, USER_ID, SCENARIO_ID],
    )
  })
  afterEach(async () => database.close())

  function handler() {
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('시험 설정을 해석하지 못했다.')
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    return createOrganizationApiRoutes({
      config: parsed.config,
      requestId: () => 'activity-request',
      now: () => 0,
      requestNow: () => new Date(),
      log: () => undefined,
      currentActor: {
        current: async () => ({
          kind: 'user' as const,
          userId: USER_ID,
          verifiedEmail: 'owner@example.com',
          memberships: [{ organizationId: ORG_ID, roles: ['admin'] as const }],
          platformRoles: [],
        }),
      },
      idempotency: {
        store: new DrizzleIdempotencyStore(database.db),
        unitOfWork,
        hasher: new Sha256Hasher(),
      },
      unitOfWork,
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'owner@example.com',
          displayName: '관리자',
        }),
      },
      ids: { next: () => RUN_ID },
      platformAdminEmails: [],
    }).B12
  }

  it('B12 계산 묶음은 실제 실행 기록을 반환한다', async () => {
    const response = await callRoute(
      handler(),
      new Request(
        `https://example.test/api/organizations/${ORG_ID}/audit-events?action=calculation`,
      ),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      items: [expect.objectContaining({ origin: 'calculation', id: RUN_ID })],
    })
  })

  it('B12는 UUID 이력 커서로 다음 페이지를 누락 없이 반환한다', async () => {
    const routes = handler()
    const first = await callRoute(
      routes,
      new Request(`https://example.test/api/organizations/${ORG_ID}/audit-events?limit=1`),
      { organizationId: ORG_ID },
    )
    const body = first.body as { items: { id: string }[]; nextCursor: string | null }
    expect(body.nextCursor).toBeTypeOf('string')
    const next = await callRoute(
      routes,
      new Request(
        `https://example.test/api/organizations/${ORG_ID}/audit-events?limit=50&cursor=${body.nextCursor}`,
      ),
      { organizationId: ORG_ID },
    )
    expect(next.status).toBe(200)
    expect((next.body as { items: unknown[] }).items).toHaveLength(2)
  })

  it('시간순으로 합치며, 다른 조직은 조회하지 않는다', async () => {
    const reader = new DrizzleActivityReader(database.db)
    const rows = await reader.list(ORG_ID, { limit: 50 })
    expect(rows).toHaveLength(3)
    expect(rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: REVISION_ID, origin: 'revision' })]),
    )
    expect(rows.map((row) => row.origin).sort()).toEqual(['audit', 'calculation', 'revision'])
    expect(rows.map((row) => row.occurredAt)).toEqual(
      [...rows.map((row) => row.occurredAt)].sort().reverse(),
    )
    expect(await reader.list(SECOND_ORG_ID, { limit: 50 })).toEqual([])
  })

  it('개정은 scenario 묶음이고, 실행은 calculation 묶음이다', async () => {
    const reader = new DrizzleActivityReader(database.db)
    expect(
      (await reader.list(ORG_ID, { limit: 50, group: 'scenario' })).map((row) => row.origin).sort(),
    ).toEqual(['audit', 'revision'])
    expect(await reader.list(ORG_ID, { limit: 50, group: 'calculation' })).toEqual([
      expect.objectContaining({ id: RUN_ID, action: 'calculation.completed' }),
    ])
  })

  it('UUID 이력과 마이크로초 시각을 커서로 이어서 조회한다', async () => {
    const reader = new DrizzleActivityReader(database.db)
    const first = (await reader.list(ORG_ID, { limit: 1 }))[0]!
    expect(first.occurredAt).toMatch(/\.\d{6}Z$/)
    const rest = await reader.list(ORG_ID, {
      limit: 50,
      cursor: {
        id: 0,
        occurredAt: new Date(first.occurredAt),
        origin: first.origin,
        resourceId: first.id,
        exactOccurredAt: first.occurredAt,
      },
    })
    expect(rest).toHaveLength(2)
    expect(rest.some((row) => row.id === first.id && row.origin === first.origin)).toBe(false)
  })
})
