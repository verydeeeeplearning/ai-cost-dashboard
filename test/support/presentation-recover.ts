import { readFile, rename, lstat, realpath } from 'node:fs/promises'
import { resolve, dirname, basename } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import { expectedMigrations } from '@/infrastructure/db/migrate'
import { canonicalJson } from '@/application/mappers/canonical-json'

/** 종료가 확인된 이 실행의 잠금만 보존 이동합니다. 활성·소유 불명 잠금은 건드리지 않습니다. */
export async function recoverPresentationLock(
  runId: string,
  directory: string,
  datasetVersion: string,
) {
  z.uuid().parse(runId)
  const root = resolve('.data/enterprise-test-runs', runId),
    actual = resolve(directory)
  if (
    dirname(actual) !== root ||
    !/^disk-[1-8]-presentation-runtime$/.test(basename(actual)) ||
    (await realpath(actual)) !== actual ||
    (await lstat(actual)).isSymbolicLink()
  )
    throw new Error('복구할 저장소의 소유 경로가 다릅니다.')
  const owner = JSON.parse(await readFile(actual + '.owner.json', 'utf8')) as Record<
    string,
    unknown
  >
  if (
    owner.format !== 'presentation-runtime-database/1' ||
    owner.runId !== runId ||
    owner.directory !== actual ||
    owner.datasetVersion !== datasetVersion ||
    owner.state !== 'ready' ||
    canonicalJson(owner.migrations) !== canonicalJson(expectedMigrations())
  )
    throw new Error('복구할 저장소의 소유·자료판·migration이 다릅니다.')
  const file = actual + '.runtime.lock',
    raw = await readFile(file, 'utf8'),
    lease = z
      .strictObject({
        pid: z.number().int().positive(),
        token: z.uuid(),
        createdAt: z.iso.datetime(),
      })
      .parse(JSON.parse(raw))
  if ((await lstat(file)).isSymbolicLink()) throw new Error('잠금 파일의 소유 경로가 다릅니다.')
  let gone = false
  try {
    process.kill(lease.pid, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') gone = true
    else throw error
  }
  if (!gone || (await readFile(file, 'utf8')) !== raw)
    throw new Error('잠금 소유 프로세스의 종료를 확인하지 못했습니다.')
  const archive = file + '.abandoned-' + randomUUID()
  await rename(file, archive)
  return { pid: lease.pid, archive, sha256: createHash('sha256').update(raw).digest('hex') }
}
