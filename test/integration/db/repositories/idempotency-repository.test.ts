import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const createdAt = new Date('2026-09-01T00:00:00.000Z')
const record = (at = createdAt) => ({
  actorUserId: USER_ID,
  key: 'request_12345678',
  route: 'POST /api/projects',
  requestHash: 'a'.repeat(64),
  status: 'in_progress' as const,
  responseStatus: null,
  responseBody: null,
  createdAt: at,
  expiresAt: new Date(at.getTime() + 24 * 60 * 60 * 1000),
})

describe('멱등 키 저장소', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('같은 키의 기본키 충돌은 처리 중 기록을 반환한다', async () => {
    const repository = new DrizzleIdempotencyStore(database.db)
    expect(await repository.reserve(record(), createdAt)).toBeNull()
    const existing = await repository.reserve(record(), createdAt)
    expect(existing).toMatchObject({ status: 'in_progress' })
    expect(existing?.createdAt).toBeInstanceOf(Date)
    expect(
      await repository.complete(USER_ID, record().key, createdAt, 201, { id: 'project-1' }),
    ).toBe(true)
    expect(await repository.reserve(record(), createdAt)).toMatchObject({
      status: 'completed',
      responseStatus: 201,
    })
  })

  it('만료한 키는 다시 확보하고, 6분 넘은 처리 중 기록은 조건부로 이어받는다', async () => {
    const repository = new DrizzleIdempotencyStore(database.db)
    expect(await repository.reserve(record(), createdAt)).toBeNull()
    const takeoverAt = new Date(createdAt.getTime() + 6 * 60 * 1000 + 1)
    const next = record(takeoverAt)
    expect(await repository.takeOver(next, new Date(takeoverAt.getTime() - 6 * 60 * 1000))).toBe(
      true,
    )
    expect(await repository.complete(USER_ID, next.key, createdAt, 200, {})).toBe(false)
    await repository.release(USER_ID, next.key, createdAt)
    expect(await repository.reserve(next, takeoverAt)).toMatchObject({ status: 'in_progress' })
    const expiredAt = new Date(next.expiresAt.getTime() + 1)
    expect(await repository.reserve(record(expiredAt), expiredAt)).toBeNull()
  })
})
