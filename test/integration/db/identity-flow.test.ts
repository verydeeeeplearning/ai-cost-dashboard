import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EnsureCurrentUser } from '@/application/platform/use-cases/identity/ensure-current-user'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const USER_ID = '00000000-0000-4000-8000-000000000101'
const ORG_ID = '00000000-0000-4000-8000-000000000201'
const now = new Date('2026-09-01T00:00:00.000Z')

describe('첫 로그인 저장 흐름', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
  })

  afterEach(async () => {
    await database.close()
  })

  it('사용자, 조직, 관리자 자격, 사용량, 감사 기록을 한 번만 추가한다', async () => {
    const sequence = [USER_ID, ORG_ID]
    const useCase = new EnsureCurrentUser({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'owner@example.com',
          displayName: '관리자',
        }),
      },
      ids: { next: () => sequence.shift() ?? '00000000-0000-4000-8000-000000000999' },
      platformAdminEmails: [],
    })
    const context = {
      actor: { kind: 'registration_required' as const, clerkUserId: 'clerk-user-1' },
      requestId: 'request-1',
      now,
    }
    expect((await useCase.execute(context, 'clerk-user-1')).created).toBe(true)
    expect((await useCase.execute(context, 'clerk-user-1')).created).toBe(false)
    for (const table of [
      'users',
      'organizations',
      'memberships',
      'organization_usage',
      'audit_events',
    ]) {
      const result = await database.client.query<{ count: number }>(
        `select count(*)::int as count from ${table}`,
      )
      expect(result.rows[0]?.count).toBe(1)
    }
    const membership = await database.client.query<{ roles: string[] }>(
      'select roles from memberships',
    )
    expect(membership.rows[0]?.roles).toEqual(['admin'])
  })

  it('동시에 들어온 첫 로그인 요청 2개는 사용자와 개인 조직을 1개만 만든다', async () => {
    let sequence = 1
    const useCase = new EnsureCurrentUser({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'owner@example.com',
          displayName: '관리자',
        }),
      },
      ids: { next: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}` },
      platformAdminEmails: [],
    })
    const context = {
      actor: { kind: 'registration_required' as const, clerkUserId: 'clerk-user-1' },
      requestId: 'request-1',
      now,
    }
    const results = await Promise.all([
      useCase.execute(context, 'clerk-user-1'),
      useCase.execute({ ...context, requestId: 'request-2' }, 'clerk-user-1'),
    ])
    expect(results.map((result) => result.created).sort()).toEqual([false, true])
    expect((await database.client.query('select id from users')).rows).toHaveLength(1)
    expect((await database.client.query('select id from organizations')).rows).toHaveLength(1)
    expect((await database.client.query('select id from audit_events')).rows).toHaveLength(1)
  })
})
