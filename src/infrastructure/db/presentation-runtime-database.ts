import 'server-only'
import { randomUUID } from 'node:crypto'
import {
  lstat,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  statfs,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import type { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  APPLIED_MIGRATIONS_QUERY,
  expectedMigrations,
  migratePglite,
  toAppliedMigrations,
  type AppliedMigrationRow,
} from './migrate'

interface RuntimeStorageBudget {
  preflight(additionalBytes?: number): Promise<unknown>
  reserve(purpose: string): Promise<string>
  record(kind: string, details: Record<string, unknown>): Promise<void>
  closed(directory: string, purpose: string): Promise<void>
}
interface RuntimeStorageOptions {
  readonly runId: string
  readonly datasetVersion: string
  readonly budget: RuntimeStorageBudget
  readonly storageBytes: (directory: string) => Promise<number>
  readonly createClient: (directory: string) => PGlite
}
interface Owner {
  readonly format: 'presentation-runtime-database/1'
  readonly runId: string
  readonly directory: string
  readonly datasetVersion: string
  readonly state: 'initializing' | 'ready' | 'failed'
  readonly migrations: ReturnType<typeof expectedMigrations>
  readonly createdAt: string
}
const purpose = 'presentation-runtime'
const limit = 512 * 1024 ** 2
const validateOptions = (options: RuntimeStorageOptions) => {
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(options.runId) ||
    !/^enterprise-presentation\/[a-z0-9][a-z0-9-]{0,79}$/.test(options.datasetVersion)
  )
    throw new PlatformError('MALFORMED_REQUEST')
}
async function location(options: RuntimeStorageOptions, directory: string) {
  validateOptions(options)
  const actual = resolve(directory),
    runRoot = resolve('.data/enterprise-test-runs', options.runId)
  if (dirname(actual) !== runRoot || !/^disk-[1-8]-presentation-runtime$/.test(basename(actual)))
    throw new PlatformError('MALFORMED_REQUEST')
  if ((await lstat(actual)).isSymbolicLink() || (await realpath(actual)) !== actual)
    throw new PlatformError('MALFORMED_REQUEST')
  const slot = basename(actual).split('-')[1]
  const reservation: unknown = JSON.parse(
    await readFile(resolve(runRoot, `disk-slot-${slot}.json`), 'utf8'),
  )
  if (
    !reservation ||
    typeof reservation !== 'object' ||
    !('directory' in reservation) ||
    reservation.directory !== actual ||
    !('purpose' in reservation) ||
    reservation.purpose !== purpose
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    directory: actual,
    ownerFile: actual + '.owner.json',
    lockFile: actual + '.runtime.lock',
  }
}
async function preflight(options: RuntimeStorageOptions, directory?: string) {
  validateOptions(options)
  await options.budget.preflight()
  const available = await statfs(resolve('.'))
  if (available.bavail * available.bsize < 16 * 1024 ** 3)
    throw new PlatformError('VALIDATION_BLOCKED', 'PRESENTATION_STORAGE_SPACE')
  if (directory && (await options.storageBytes(directory)) > limit)
    throw new PlatformError('VALIDATION_BLOCKED', 'PRESENTATION_STORAGE_SIZE')
}
async function lock(file: string) {
  try {
    const handle = await open(file, 'wx', 0o600)
    try {
      await handle.writeFile(
        JSON.stringify({
          pid: process.pid,
          token: randomUUID(),
          createdAt: new Date().toISOString(),
        }),
      )
    } catch (error) {
      await handle.close()
      await unlink(file)
      throw error
    }
    return handle
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new PlatformError('REVISION_CONFLICT')
    throw error
  }
}
async function publish(file: string, owner: Owner, create = false) {
  if (create) {
    await writeFile(file, JSON.stringify(owner, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    return
  }
  const pending = file + `.${randomUUID()}.pending`,
    handle = await open(pending, 'wx', 0o600)
  try {
    await handle.writeFile(JSON.stringify(owner, null, 2) + '\n')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await rename(pending, file)
}
async function checkMigrations(client: PGlite, migrations: Owner['migrations']) {
  const actual = toAppliedMigrations(
    (await client.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)).rows,
  )
  const expected = migrations.map((m) => ({ hash: m.hash, createdAt: m.when }))
  if (canonicalJson(actual) !== canonicalJson(expected))
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION', 'PRESENTATION_MIGRATION_MISMATCH')
}
async function businessContents(client: PGlite) {
  const tables = (
    await client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name",
    )
  ).rows.map((r) => r.table_name)
  if (!tables.length || tables.some((name) => !/^[a-z_][a-z0-9_]*$/.test(name)))
    throw new PlatformError('INTEGRITY_VIOLATION')
  return (
    await client.query<{ name: string; count: string; digest: string }>(
      tables
        .map(
          (name) =>
            `select '${name}' name, count(*)::text count, md5(coalesce(string_agg(h, '' order by h), '')) digest from (select md5(row_to_json(t)::text) h from "${name}" t) s`,
        )
        .join(' union all '),
    )
  ).rows
}
function connected(
  options: RuntimeStorageOptions,
  paths: Awaited<ReturnType<typeof location>>,
  client: PGlite,
  lease: Awaited<ReturnType<typeof lock>>,
) {
  let closing: Promise<void> | undefined
  return {
    client,
    db: drizzle({ client }),
    directory: paths.directory,
    ownerFile: paths.ownerFile,
    runId: options.runId,
    assertStorage: () => preflight(options, paths.directory),
    close: () =>
      (closing ??= (async () => {
        let closed = false
        try {
          await client.close()
          closed = true
          await options.budget.closed(paths.directory, purpose)
        } finally {
          if (closed) {
            await lease.close()
            await unlink(paths.lockFile)
          }
        }
      })()),
  }
}

/** 새로 예약한 디스크만 초기화하며, 기존 폴더를 삭제하지 않습니다. */
export async function createPresentationRuntimeDatabase(options: RuntimeStorageOptions) {
  await preflight(options)
  const paths = await location(options, await options.budget.reserve(purpose))
  if ((await readdir(paths.directory)).length !== 0) throw new PlatformError('INTEGRITY_VIOLATION')
  const lease = await lock(paths.lockFile)
  const initial: Owner = {
    format: 'presentation-runtime-database/1',
    runId: options.runId,
    directory: paths.directory,
    datasetVersion: options.datasetVersion,
    state: 'initializing',
    migrations: expectedMigrations(),
    createdAt: new Date().toISOString(),
  }
  let client: PGlite | undefined
  let ownerCreated = false
  try {
    await publish(paths.ownerFile, initial, true)
    ownerCreated = true
    client = options.createClient(paths.directory)
    await client.waitReady
    await options.budget.record('presentation-disk-opened', {
      directory: paths.directory,
      ownerFile: paths.ownerFile,
    })
    await migratePglite(drizzle({ client }))
    await checkMigrations(client, initial.migrations)
    await preflight(options, paths.directory)
    await publish(paths.ownerFile, { ...initial, state: 'ready' })
    return connected(options, paths, client, lease)
  } catch (error) {
    if (client) await client.close()
    try {
      if (ownerCreated) await publish(paths.ownerFile, { ...initial, state: 'failed' })
    } finally {
      await lease.close()
      await unlink(paths.lockFile)
    }
    throw error
  }
}

/** 소유·자료판·migration이 같은 디스크만 다시 엽니다. 불일치 시 재생성하지 않습니다. */
export async function reopenPresentationRuntimeDatabase(
  options: RuntimeStorageOptions & { readonly directory: string },
) {
  return openExistingPresentationDatabase(options)
}

/** 운영 DB와 분리된 소유 디스크를 명시적으로 이행합니다. 기존 migration 수정은 허용하지 않습니다. */
export async function upgradePresentationRuntimeDatabase(
  options: RuntimeStorageOptions & {
    readonly directory: string
    readonly expectedPreviousMigrations: Owner['migrations']
  },
) {
  return openExistingPresentationDatabase(options, options.expectedPreviousMigrations)
}

async function openExistingPresentationDatabase(
  options: RuntimeStorageOptions & { readonly directory: string },
  upgradeFrom?: Owner['migrations'],
) {
  const paths = await location(options, options.directory)
  await preflight(options, paths.directory)
  let raw: Owner
  try {
    raw = JSON.parse(await readFile(paths.ownerFile, 'utf8')) as Owner
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION', 'PRESENTATION_OWNER_UNAVAILABLE')
  }
  if (!raw || typeof raw !== 'object') throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    raw.format !== 'presentation-runtime-database/1' ||
    raw.state !== 'ready' ||
    raw.runId !== options.runId ||
    raw.directory !== paths.directory ||
    raw.datasetVersion !== options.datasetVersion ||
    !Array.isArray(raw.migrations)
  )
    throw new PlatformError(
      'UNSUPPORTED_SCHEMA_VERSION',
      'PRESENTATION_OWNER_OR_MIGRATION_MISMATCH',
    )
  const target = expectedMigrations()
  const same = canonicalJson(raw.migrations) === canonicalJson(target)
  if (upgradeFrom) {
    if (
      canonicalJson(raw.migrations) !== canonicalJson(upgradeFrom) ||
      raw.migrations.length >= target.length ||
      canonicalJson(raw.migrations) !== canonicalJson(target.slice(0, raw.migrations.length))
    )
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION', 'PRESENTATION_UPGRADE_PREFIX_MISMATCH')
  } else if (!same) {
    throw new PlatformError(
      'UNSUPPORTED_SCHEMA_VERSION',
      'PRESENTATION_OWNER_OR_MIGRATION_MISMATCH',
    )
  }
  const lease = await lock(paths.lockFile)
  let client: PGlite | undefined
  try {
    client = options.createClient(paths.directory)
    await client.waitReady
    if (upgradeFrom) {
      const contents = await businessContents(client),
        intent = { owner: raw, target, contents },
        intentFile = paths.ownerFile + `.upgrade-${target.at(-1)!.hash}.json`
      try {
        await writeFile(intentFile, JSON.stringify(intent, null, 2) + '\n', {
          flag: 'wx',
          mode: 0o600,
        })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        if (canonicalJson(JSON.parse(await readFile(intentFile, 'utf8'))) !== canonicalJson(intent))
          throw new PlatformError('INTEGRITY_VIOLATION', 'PRESENTATION_UPGRADE_INTENT_MISMATCH')
      }
      const applied = toAppliedMigrations(
        (await client.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)).rows,
      )
      const previous = raw.migrations.map((m) => ({ hash: m.hash, createdAt: m.when })),
        current = target.map((m) => ({ hash: m.hash, createdAt: m.when }))
      if (canonicalJson(applied) === canonicalJson(previous))
        await migratePglite(drizzle({ client }))
      else if (canonicalJson(applied) !== canonicalJson(current))
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION', 'PRESENTATION_MIGRATION_MISMATCH')
      await checkMigrations(client, target)
      if (canonicalJson(await businessContents(client)) !== canonicalJson(contents))
        throw new PlatformError('INTEGRITY_VIOLATION', 'PRESENTATION_UPGRADE_CHANGED_BUSINESS_DATA')
      await preflight(options, paths.directory)
      await publish(paths.ownerFile, { ...raw, migrations: target })
      await options.budget.record('presentation-disk-upgraded', {
        directory: paths.directory,
        intentFile,
        previousMigrations: raw.migrations.length,
        migrations: target.length,
      })
    } else await checkMigrations(client, raw.migrations)
    await options.budget.record('presentation-disk-reopened', {
      directory: paths.directory,
      ownerFile: paths.ownerFile,
    })
    return connected(options, paths, client, lease)
  } catch (error) {
    if (client) await client.close()
    await lease.close()
    await unlink(paths.lockFile)
    throw error
  }
}
