import { sql } from 'drizzle-orm'
import type { WebhookEventStore } from '@/application/platform/ports/webhook-event-store'
import type { PlatformDatabase } from './platform-database'

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000

/** 새 이벤트를 기록할 때 만료 기록을 정리하고, 같은 메시지 ID는 다시 처리하지 않는다. */
export class DrizzleWebhookEventStore implements WebhookEventStore {
  constructor(private readonly database: PlatformDatabase) {}

  async claim(svixId: string, eventType: string, receivedAt: Date): Promise<boolean> {
    const expiredBefore = new Date(receivedAt.getTime() - RETENTION_MS)
    await this.database.execute(sql`
      delete from webhook_events where received_at < ${expiredBefore}
    `)
    const inserted = await this.database.execute(sql`
      insert into webhook_events (svix_id, event_type, received_at)
      values (${svixId}, ${eventType}, ${receivedAt})
      on conflict (svix_id) do nothing returning svix_id
    `)
    return inserted.rows.length === 1
  }
}
