import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { createPostgresBackup, restoreBackup } from '../src/infrastructure/db/backup'

async function main() {
  if (existsSync('.env.backup.local')) process.loadEnvFile('.env.backup.local')
  const url = process.env.BACKUP_DATABASE_URL,
    passphrase = process.env.BACKUP_PASSPHRASE
  if (!url || !passphrase) throw new Error('백업 비밀 값이 등록되지 않았다.')
  const file = resolve(
    process.argv[2] ?? `backups/${new Date().toISOString().replaceAll(':', '-')}.aicdb`,
  )
  const archive = await createPostgresBackup(
    url,
    passphrase,
    process.env.PG_DUMP_BIN?.trim() || 'pg_dump',
  )
  const snapshot = await restoreBackup(archive, passphrase)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, archive, { flag: 'wx', mode: 0o600 })
  console.log(
    JSON.stringify({
      file,
      sha256: createHash('sha256').update(archive).digest('hex'),
      verified: true,
      tables: snapshot.tables.map(({ schema, name, count }) => ({ schema, name, count })),
    }),
  )
}
main().catch(() => {
  console.error(
    '백업 생성·복원 확인에 실패했다. 비밀 값 등록, pg_dump 설치와 DB 상태를 확인해야 한다.',
  )
  process.exitCode = 1
})
