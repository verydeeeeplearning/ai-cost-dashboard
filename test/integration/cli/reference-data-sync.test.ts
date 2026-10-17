import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('실제 동기화 CLI 진입점이 TS 모듈을 읽고 미설정 상태에서 외부 조회 없이 정상 종료한다', async () => {
  const root = process.cwd()
  const cwd = resolve(root, '.data/enterprise-test-runs', randomUUID(), 'reference-cli-entry')
  await mkdir(cwd, { recursive: true })
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', resolve(root, 'scripts/data-sync.mts'), '--optional'],
    {
      cwd,
      timeout: 20_000,
      windowsHide: true,
      env: { ...process.env, REFERENCE_DATA_SYNC_URL: '' },
    },
  )
  expect(JSON.parse(stdout.trim())).toMatchObject({
    event: 'reference_data_sync',
    status: 'unconfigured',
  })
  expect(
    JSON.parse(await readFile(join(cwd, '.data/reference-data/status.json'), 'utf8')),
  ).toMatchObject({ status: 'unconfigured', offline: true })
})
