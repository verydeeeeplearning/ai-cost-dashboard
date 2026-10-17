import { execFile } from 'node:child_process'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

const execute = promisify(execFile)
const program = resolve('test/support/enterprise-test-storage-postflight.mjs')
describe('격리한 종료 후 전량 검사', () => {
  it('정확한 상한은 허용하고 1바이트 초과는 거부하며 원본을 변경하지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-postflight-cli-'))
    const path = join(root, 'retained.bin'),
      bytes = Buffer.alloc(12, 17)
    await writeFile(path, bytes, { flag: 'wx' })
    const { stdout } = await execute(process.execPath, [program, root, '12'])
    expect(JSON.parse(stdout)).toMatchObject({
      root,
      logicalBytes: 12,
      maxTotalBytes: 12,
      additionalBytes: 0,
      guardParentPid: process.pid,
    })
    await expect(execute(process.execPath, [program, root, '11'])).rejects.toThrow(
      'TEST_STORAGE_TOTAL',
    )
    expect(await readFile(path)).toEqual(bytes)
  })
  it.each([
    ['.', '12'],
    [tmpdir(), 'NaN'],
  ])('잘못된 루트·상한 %s %s는 검사 전에 거부한다', async (root, limit) => {
    await expect(execute(process.execPath, [program, root, limit])).rejects.toThrow(
      'TEST_STORAGE_ARGUMENTS',
    )
  })
})
