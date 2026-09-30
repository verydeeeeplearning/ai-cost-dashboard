import { sql } from 'drizzle-orm'
import { check, date, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * 예약 확인 작업의 날짜별 결과다(2D 7-4). 집계기 교차 검증 보고서와 Epoch AI 성능 자료의 변경 확인 결과를 저장한다.
 * 결과는 발행 후보나 가격 개정을 만들지 않으며, 같은 종류·날짜의 결과는 1건만 저장한다.
 */
export const scheduledChecks = pgTable(
  'scheduled_checks',
  {
    checkType: text('check_type').notNull(),
    checkedOn: date('checked_on', { mode: 'string' }).notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'pk_scheduled_checks', columns: [table.checkType, table.checkedOn] }),
    check(
      'ck_scheduled_checks_type',
      sql`${table.checkType} in ('aggregator_cross_check','model_performance_source')`,
    ),
    check('ck_scheduled_checks_payload', sql`jsonb_typeof(${table.payload}) = 'object'`),
  ],
)
