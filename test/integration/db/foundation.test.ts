import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'

/** 트리거 오류는 SQLSTATE와 메시지로 확인한다. */
async function errorOf(
  action: () => Promise<unknown>,
): Promise<{ code: unknown; message: unknown }> {
  try {
    await action()
  } catch (error) {
    const record = error as { code?: unknown; message?: unknown }
    return { code: record.code, message: record.message }
  }
  throw new Error('작업이 실패하지 않았다')
}

describe('기반 트리거 함수(마이그레이션 0000)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await database.client.exec(`
      create table trigger_probe (id integer primary key, label text not null);
      create trigger trigger_probe_no_modify before update or delete on trigger_probe
        for each row execute function reject_modification();
      create trigger trigger_probe_no_truncate before truncate on trigger_probe
        for each statement execute function reject_truncate();
      insert into trigger_probe values (1, 'first');
    `)
  })

  afterEach(async () => {
    await database.close()
  })

  it('reject_modification()을 연결한 테스트 테이블은 INSERT를 허용한다', async () => {
    // Act
    await database.client.query("insert into trigger_probe values (2, 'second')")

    // Assert
    const rows = await database.client.query<{ count: number }>(
      'select count(*)::int as count from trigger_probe',
    )
    expect(rows.rows[0]?.count).toBe(2)
  })

  it.each([
    ['UPDATE', "update trigger_probe set label = 'changed' where id = 1"],
    ['DELETE', 'delete from trigger_probe where id = 1'],
  ])(
    'reject_modification()을 연결한 테스트 테이블의 %s는 P0001 IMMUTABLE_ROW:<테이블>로 실패한다',
    async (_, statement) => {
      // Act
      const error = await errorOf(() => database.client.query(statement))

      // Assert
      expect(error).toEqual({ code: 'P0001', message: 'IMMUTABLE_ROW:trigger_probe' })
    },
  )

  it('reject_truncate()를 연결한 테스트 테이블의 TRUNCATE는 실패한다', async () => {
    // Act
    const error = await errorOf(() => database.client.query('truncate trigger_probe'))

    // Assert
    expect(error).toEqual({ code: 'P0001', message: 'IMMUTABLE_ROW:trigger_probe' })
    const rows = await database.client.query<{ count: number }>(
      'select count(*)::int as count from trigger_probe',
    )
    expect(rows.rows[0]?.count).toBe(1)
  })
})
