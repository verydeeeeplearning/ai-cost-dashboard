import { spawn } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { join, sep } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { drizzle } from 'drizzle-orm/pglite'
import { afterEach, describe, expect, it } from 'vitest'
import { runDatabaseSetup } from '@/infrastructure/db/deploy-run'
import { expectedMigrations, migratePglite } from '@/infrastructure/db/migrate'
import { valueOrThrow } from '@/application/errors'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('테스트 포트를 확인하지 못했다.')
  }
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error === undefined ? resolve() : reject(error))),
  )
  return address.port
}

async function deployExit(
  port: number,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const localUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`
  const child = spawn(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/db-deploy.ts', '--local'],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: localUrl,
        DATABASE_URL_UNPOOLED: localUrl,
        DATABASE_POOL_MAX: '1',
        PLATFORM_REQUIRED: 'database',
        VERCEL_ENV: '',
      },
      windowsHide: true,
    },
  )
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8')
  })
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
  })
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  return { code, stdout, stderr }
}

describe('마이그레이션과 기준정보 적재 절차', () => {
  const clients: PGlite[] = []
  const servers: PGLiteSocketServer[] = []
  const migrationFolders: string[] = []

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.stop()))
    await Promise.all(clients.splice(0).map((client) => client.close()))
    mkdirSync(join(process.cwd(), 'node_modules', '.cache'), { recursive: true })
    const cacheRoot = realpathSync(join(process.cwd(), 'node_modules', '.cache'))
    for (const folder of migrationFolders.splice(0)) {
      const target = realpathSync(folder)
      if (!target.startsWith(`${cacheRoot}${sep}`)) {
        throw new Error('마이그레이션 테스트 폴더가 작업 공간 밖에 있다.')
      }
      rmSync(target, { recursive: true, force: true })
    }
  })

  async function emptyDatabase() {
    const client = new PGlite()
    clients.push(client)
    await client.waitReady
    return { client, db: drizzle({ client }) }
  }

  it('빈 DB에 배포 절차를 실행하면, 마이그레이션과 기준정보 적재를 완료한다', async () => {
    const { client, db } = await emptyDatabase()

    const result = await runDatabaseSetup(db, () => migratePglite(db))

    expect(result).toMatchObject({ status: 'added', auditAction: 'reference_release.loaded' })
    const migrations = await client.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    )
    const releases = await client.query<{ count: number }>(
      'select count(*)::int as count from reference_releases',
    )
    const catalogs = await client.query<{ count: number }>(
      'select count(*)::int as count from model_catalogs',
    )
    expect(migrations.rows[0]?.count).toBe(expectedMigrations().length)
    expect(releases.rows[0]?.count).toBe(1)
    expect(catalogs.rows[0]?.count).toBe(1)
  })

  it('배포 절차를 두 번 실행하면, 두 번째는 변경이 없다', async () => {
    const { client, db } = await emptyDatabase()
    await runDatabaseSetup(db, () => migratePglite(db))
    const before = await client.query<{ content_hash: string; loaded_at: Date }>(
      'select content_hash, loaded_at from reference_releases',
    )

    const result = await runDatabaseSetup(db, () => migratePglite(db))

    expect(result).toMatchObject({ status: 'unchanged', auditAction: null })
    const after = await client.query<{ content_hash: string; loaded_at: Date }>(
      'select content_hash, loaded_at from reference_releases',
    )
    expect(after.rows).toEqual(before.rows)
  })

  it('새 현재 버전과 출처 설정이 있어도 재배포는 포인터·개정·설정을 초기화하지 않는다', async () => {
    const { client, db } = await emptyDatabase()
    await runDatabaseSetup(db, () => migratePglite(db))
    const loader = new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(db),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    })
    valueOrThrow(
      await loader.execute({
        releaseDocument: { ...workbookRelease, releaseId: 'published-new' },
        catalogDocument: { ...workbookCatalog, releaseId: 'published-new' },
        isDefault: false,
      }),
    )
    await client.query(
      "update catalog_release_heads set current_release_id='published-new',generation=generation+1 where scope_key='public'",
    )
    await client.query(`insert into catalog_sources
      (id,scope_key,kind,connector_type,parser_version,enabled,freshness_hours,target_filter,warning_policy)
      values ('00000000-0000-4000-8000-000000000911','public','price','openrouter','v2',true,72,
        '{"models":["kept"]}','{"stale":"warning"}')`)
    const head = (await client.query('select * from catalog_release_heads')).rows
    const sources = (await client.query('select * from catalog_sources')).rows
    const revisions = (await client.query('select * from reference_revisions order by id')).rows
    const result = await runDatabaseSetup(db, () => migratePglite(db))
    expect(result.status).toBe('unchanged')
    expect((await client.query('select * from catalog_release_heads')).rows).toEqual(head)
    expect((await client.query('select * from catalog_sources')).rows).toEqual(sources)
    expect((await client.query('select * from reference_revisions order by id')).rows).toEqual(
      revisions,
    )
    expect((await client.query('select id from reference_releases where is_default')).rows).toEqual(
      [{ id: 'published-new' }],
    )
  })

  it('기존 데이터가 있는 PGlite DB에 나머지 마이그레이션을 적용해도, 기존 행을 유지한다', async () => {
    const { client, db } = await emptyDatabase()
    const drizzleFolder = join(process.cwd(), 'drizzle')
    const cacheRoot = join(process.cwd(), 'node_modules', '.cache')
    mkdirSync(cacheRoot, { recursive: true })
    const foundationFolder = mkdtempSync(join(cacheRoot, 'foundation-migration-'))
    migrationFolders.push(foundationFolder)
    mkdirSync(join(foundationFolder, 'meta'))
    copyFileSync(
      join(drizzleFolder, '0000_foundation.sql'),
      join(foundationFolder, '0000_foundation.sql'),
    )
    const journal = JSON.parse(
      readFileSync(join(drizzleFolder, 'meta', '_journal.json'), 'utf8'),
    ) as {
      entries: readonly unknown[]
    }
    writeFileSync(
      join(foundationFolder, 'meta', '_journal.json'),
      JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }),
    )
    await migratePglite(db, foundationFolder)
    await client.exec(
      'create table existing_rows (id integer primary key); insert into existing_rows values (7);',
    )

    const result = await runDatabaseSetup(db, () => migratePglite(db))

    expect(result.status).toBe('added')
    const existing = await client.query<{ id: number }>('select id from existing_rows')
    const migrations = await client.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    )
    expect(existing.rows).toEqual([{ id: 7 }])
    expect(migrations.rows[0]?.count).toBe(expectedMigrations().length)
  })

  it('db:deploy --local 명령은 빈 PGlite 소켓 DB에 마이그레이션과 기준정보를 적용한다', async () => {
    const { client } = await emptyDatabase()
    const port = await freePort()
    const server = new PGLiteSocketServer({ db: client, port, host: '127.0.0.1' })
    servers.push(server)
    await server.start()

    const result = await deployExit(port)

    expect(result.code).toBe(0)
    expect(result.stdout).toContain(
      '새로 적용한 마이그레이션: 0000_foundation, 0001_reference_data',
    )
    expect(result.stdout).toContain('기준정보 적재: added')
    expect(result.stdout).toContain('초기 공개 포인터를 추가했다.')
    const rows = await client.query<{ count: number }>(
      'select count(*)::int as count from reference_releases',
    )
    expect(rows.rows[0]?.count).toBe(1)
  })

  it('같은 릴리스 ID에 다른 내용이 있으면, 배포 절차가 실패 종료 코드를 반환한다', async () => {
    const { client, db } = await emptyDatabase()
    await migratePglite(db)
    const conflicting = { ...workbookRelease, title: '이미 저장한 다른 기준정보' }
    const conflictingHash = await contentHash(conflicting, new Sha256Hasher())
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(db),
        parser: new BundledReferenceReleaseParser(),
        hasher: new Sha256Hasher(),
      }).execute({
        releaseDocument: conflicting,
        catalogDocument: workbookCatalog,
        isDefault: true,
      }),
    )
    const port = await freePort()
    const server = new PGLiteSocketServer({ db: client, port, host: '127.0.0.1' })
    servers.push(server)
    await server.start()

    const result = await deployExit(port)

    expect(result.code).toBe(1)
    expect(result.stderr).toContain('REFERENCE_DATA_CONFLICT')
    const rows = await client.query<{ content_hash: string }>(
      'select content_hash from reference_releases',
    )
    expect(rows.rows[0]?.content_hash).toBe(conflictingHash)
  })
})
