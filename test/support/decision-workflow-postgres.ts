import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrateNodePostgres, expectedMigrations } from '@/infrastructure/db/migrate'

/** 명시한 localhost 시험 포트에 새 DB를 만들고 종료 후에도 자료를 보존합니다. */
export async function createDecisionWorkflowPostgres(onQuery?: (query: string) => void) {
  const port = Number(process.env.ENTERPRISE_TEST_POSTGRES_PORT)
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
    throw new Error('격리 PostgreSQL 시험 포트가 필요합니다.')
  const options = {
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password: '',
    ssl: false as const,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    idle_in_transaction_session_timeout: 20000,
  }
  const control = new Pool({ ...options, database: 'acdb_integration', max: 1 }),
    databaseName = `dwi44_${randomUUID().replaceAll('-', '')}`
  try {
    await control.query(`CREATE DATABASE "${databaseName}"`)
  } finally {
    await control.end()
  }
  const pool = new Pool({
    ...options,
    database: databaseName,
    max: 8,
    application_name: 'enterprise-dwi44-commands',
  })
  let closed = false
  const close = async () => {
    if (!closed) {
      closed = true
      await pool.end()
    }
  }
  try {
    const db = drizzle({ client: pool, logger: onQuery ? { logQuery: onQuery } : false })
    await migrateNodePostgres(db)
    const migrations = await pool.query<{ hash: string; created_at: string }>(
      'select hash,created_at from drizzle.__drizzle_migrations order by created_at',
    )
    if (
      JSON.stringify(
        migrations.rows.map((row) => ({ hash: row.hash, when: Number(row.created_at) })),
      ) !== JSON.stringify(expectedMigrations().map((row) => ({ hash: row.hash, when: row.when })))
    )
      throw new Error('시험 DB migration 해시가 현재 소스와 다릅니다.')
    return { client: pool, db, pool, databaseName, close }
  } catch (error) {
    await close()
    throw error
  }
}

export function postgresBarrier() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

export async function waitForPostgresLock(pool: Pool, pid: number) {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    const state = await pool.query<{ waiting: boolean }>(
      "select wait_event_type='Lock' as waiting from pg_stat_activity where pid=$1",
      [pid],
    )
    if (state.rows[0]?.waiting) return
    await new Promise((done) => setTimeout(done, 20))
  }
  throw new Error('다른 PostgreSQL 연결의 실제 잠금 대기를 확인하지 못했습니다.')
}
