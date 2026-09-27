import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterEach, describe, expect, it } from 'vitest'
import { checkAppliedMigrations } from '@/infrastructure/db/deploy'
import {
  APPLIED_MIGRATIONS_QUERY,
  expectedMigrations,
  migratePglite,
  toAppliedMigrations,
  type AppliedMigrationRow,
} from '@/infrastructure/db/migrate'

const MIGRATION_FILES = readdirSync(join(process.cwd(), 'drizzle')).filter((name) =>
  name.endsWith('.sql'),
)

describe('마이그레이션 적용', () => {
  const clients: PGlite[] = []

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()))
  })

  async function emptyDatabase(): Promise<PGlite> {
    const client = new PGlite()
    clients.push(client)
    await client.waitReady
    return client
  }

  async function appliedCount(client: PGlite): Promise<number> {
    const result = await client.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    )
    return result.rows[0]?.count ?? -1
  }

  async function schemaObjects(client: PGlite): Promise<string[]> {
    const result = await client.query<{ name: string }>(
      `select 'function:' || p.proname as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
       union all
       select 'table:' || table_name from information_schema.tables where table_schema = 'public'
       order by 1`,
    )
    return result.rows.map((row) => row.name)
  }

  it('모든 마이그레이션을 빈 DB에 적용하고, 적용 기록 수가 파일 수와 같다', async () => {
    // Arrange
    const client = await emptyDatabase()

    // Act
    await migratePglite(drizzle({ client }))

    // Assert
    expect(await appliedCount(client)).toBe(MIGRATION_FILES.length)
  })

  it('마이그레이션 적용을 다시 실행해도, 적용 기록 수와 스키마 객체가 변경되지 않는다', async () => {
    // Arrange
    const client = await emptyDatabase()
    const db = drizzle({ client })
    await migratePglite(db)
    const before = await schemaObjects(client)

    // Act
    await migratePglite(db)

    // Assert
    expect(await appliedCount(client)).toBe(MIGRATION_FILES.length)
    expect(await schemaObjects(client)).toEqual(before)
  })

  it('적용 기록의 해시와 시각은 마이그레이션 파일과 같고, 적용 기록이 파일과 다르면, 대조가 차이를 보고한다', async () => {
    // Arrange
    const client = await emptyDatabase()
    await migratePglite(drizzle({ client }))
    const applied = async () =>
      toAppliedMigrations((await client.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)).rows)
    const expected = expectedMigrations()

    // Act
    const before = checkAppliedMigrations(expected, await applied())
    await client.query(
      `update drizzle.__drizzle_migrations set hash = 'edited' where created_at = $1`,
      [expected[0]?.when],
    )
    const after = checkAppliedMigrations(expected, await applied())

    // Assert
    expect(expected.map((migration) => `${migration.tag}.sql`)).toEqual(MIGRATION_FILES)
    expect(before).toEqual([])
    expect(after).toEqual([`적용한 내용과 파일 내용이 다르다: ${expected[0]?.tag}`])
  })
})
