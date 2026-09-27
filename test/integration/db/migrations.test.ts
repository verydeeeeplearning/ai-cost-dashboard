import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterEach, describe, expect, it } from 'vitest'
import { migratePglite } from '@/infrastructure/db/migrate'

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

  it('적용을 다시 실행해도 변경이 없다', async () => {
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
})
