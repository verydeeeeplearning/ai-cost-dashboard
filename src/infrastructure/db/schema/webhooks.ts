import { index, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/** Svix 메시지 ID로 웹훅의 중복 처리와 재전송을 구분한다. */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    svixId: text('svix_id').primaryKey(),
    eventType: text('event_type').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ix_webhook_events_received_at').on(table.receivedAt)],
)
