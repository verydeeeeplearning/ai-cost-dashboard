import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const MIGRATION_COUNT = readdirSync(join(process.cwd(), 'drizzle')).filter((name) =>
  name.endsWith('.sql'),
).length

describe('PGlite 테스트 DB 도구', () => {
  const databases: TestDatabase[] = []

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((database) => database.close()))
  })

  async function open(): Promise<TestDatabase> {
    const database = await createTestDatabase()
    databases.push(database)
    return database
  }

  it('PGlite 템플릿에 마이그레이션을 적용하고, 복제한 두 DB의 변경은 서로에게 반영되지 않는다', async () => {
    // Arrange
    const first = await open()
    const second = await open()

    // Act
    await first.client.exec(
      'create table harness_probe (id integer primary key); insert into harness_probe values (1);',
    )

    // Assert
    const applied = await second.client.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    )
    expect(applied.rows[0]?.count).toBe(MIGRATION_COUNT)
    const probe = await second.client.query<{ name: string | null }>(
      "select to_regclass('public.harness_probe')::text as name",
    )
    expect(probe.rows[0]?.name).toBeNull()
    const own = await first.client.query<{ count: number }>(
      'select count(*)::int as count from harness_probe',
    )
    expect(own.rows[0]?.count).toBe(1)
  })

  it('Drizzle 인스턴스와 PGlite 클라이언트는 같은 DB를 사용한다', async () => {
    // Arrange
    const database = await open()
    await database.client.exec('create table harness_value (value integer not null)')

    // Act
    await database.client.query('insert into harness_value values (7)')
    const result = await database.db.execute<{ value: number }>('select value from harness_value')

    // Assert
    expect(result.rows).toEqual([{ value: 7 }])
  })
})
