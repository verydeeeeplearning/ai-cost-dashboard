import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { restoreBackup } from '../src/infrastructure/db/backup'

async function main() {
  if (existsSync('.env.backup.local')) process.loadEnvFile('.env.backup.local')
  const passphrase = process.env.BACKUP_PASSPHRASE,
    path = process.argv[2]
  if (!passphrase || !path) throw new Error('백업 암호와 파일이 필요하다.')
  const file = resolve(path)
  if ((await stat(file)).size > 513 * 1024 * 1024)
    throw new Error('백업 파일이 허용 크기를 초과했다.')
  const archive = await readFile(file)
  const snapshot = await restoreBackup(archive, passphrase)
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
  console.error('격리 복원 확인에 실패했다. 파일, 암호와 백업 생성 상태를 확인해야 한다.')
  process.exitCode = 1
})
