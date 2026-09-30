import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  ScheduledCheckRecord,
  ScheduledCheckStore,
  ScheduledCheckType,
} from '@/application/platform/ports/scheduled-checks'
import type { PlatformDatabase } from './platform-database'

interface Row {
  check_type: ScheduledCheckType
  checked_on: unknown
  payload: unknown
  created_at: unknown
}

const dateText = (value: unknown) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
const isoOf = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()

const recordOf = (row: Row | undefined): ScheduledCheckRecord | null =>
  row === undefined
    ? null
    : {
        checkType: row.check_type,
        checkedOn: dateText(row.checked_on),
        payload: row.payload,
        createdAt: isoOf(row.created_at),
      }

/** 예약 확인 결과의 DB 저장소다(2D 7-4). 같은 종류·날짜의 결과는 기본 키로 1건만 저장한다. */
export class DbScheduledCheckStore implements ScheduledCheckStore {
  constructor(private readonly database: PlatformDatabase) {}

  async find(checkType: ScheduledCheckType, checkedOn: string) {
    const result = await this.database
      .execute(sql`select check_type, checked_on, payload, created_at
      from scheduled_checks where check_type=${checkType} and checked_on=${checkedOn}::date`)
    return recordOf(result.rows[0] as Row | undefined)
  }

  async latest(checkType: ScheduledCheckType) {
    const result = await this.database
      .execute(sql`select check_type, checked_on, payload, created_at
      from scheduled_checks where check_type=${checkType} order by checked_on desc limit 1`)
    return recordOf(result.rows[0] as Row | undefined)
  }

  async save(checkType: ScheduledCheckType, checkedOn: string, payload: unknown) {
    const result = await this.database.execute(sql`insert into scheduled_checks
        (check_type, checked_on, payload)
      values (${checkType}, ${checkedOn}::date, ${JSON.stringify(payload)}::jsonb)
      on conflict (check_type, checked_on) do nothing
      returning check_type`)
    return result.rows.length === 1
  }
}
