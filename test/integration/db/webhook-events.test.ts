import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleWebhookEventStore } from '@/infrastructure/db/repositories/webhook-event-store'
import { createTestDatabase, type TestDatabase } from '../../support/db'

describe('Clerk 웹훅 수신 기록(마이그레이션 0003)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
  })

  afterEach(async () => {
    await database.close()
  })

  it('같은 svix-id는 한 번만 처리하도록 기본키로 막는다', async () => {
    const store = new DrizzleWebhookEventStore(database.db)
    const now = new Date('2026-09-28T00:00:00.000Z')
    expect(await store.claim('msg_1', 'user.deleted', now)).toBe(true)
    expect(await store.claim('msg_1', 'user.deleted', now)).toBe(false)
    expect(
      (
        await database.client.query<{ svix_id: string; event_type: string }>(
          'select svix_id, event_type from webhook_events',
        )
      ).rows,
    ).toEqual([{ svix_id: 'msg_1', event_type: 'user.deleted' }])
  })

  it('새 이벤트를 기록할 때 30일이 지난 수신 기록을 삭제한다', async () => {
    const store = new DrizzleWebhookEventStore(database.db)
    await database.client.query(
      `insert into webhook_events (svix_id, event_type, received_at)
       values ('msg_old', 'user.updated', '2026-08-01T00:00:00.000Z')`,
    )
    await store.claim('msg_new', 'user.updated', new Date('2026-09-28T00:00:00.000Z'))
    expect(
      (await database.client.query<{ svix_id: string }>('select svix_id from webhook_events')).rows,
    ).toEqual([{ svix_id: 'msg_new' }])
  })
})
