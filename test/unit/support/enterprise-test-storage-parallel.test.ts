import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile, link, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

const execute = promisify(execFile)
const program = resolve('test/support/enterprise-test-storage-scan-parallel.py')
it('병렬 전량 검사는 빈 파일·깊은 경로·hardlink의 논리 크기를 보존하고 junction을 따라가지 않습니다', async () => {
  const root = await mkdtemp(join(tmpdir(), 'enterprise-parallel-scan-'))
  const nested = join(root, ...Array.from({ length: 8 }, (_, i) => 'retained-long-directory-' + i))
  await mkdir(nested, { recursive: true })
  const original = join(nested, 'retained.bin')
  const bytes = Buffer.alloc(123, 17)
  await writeFile(original, bytes, { flag: 'wx' })
  await writeFile(join(root, 'zero'), Buffer.alloc(0), { flag: 'wx' })
  await link(original, join(root, 'hardlink.bin'))
  const checked = JSON.parse((await execute('python', ['-X', 'utf8', program, root])).stdout)
  expect(checked).toMatchObject({ root, logicalBytes: 246 })
  expect(await readFile(original)).toEqual(bytes)
  const external = await mkdtemp(join(tmpdir(), 'enterprise-parallel-outside-'))
  await writeFile(join(external, 'outside.bin'), Buffer.alloc(1000), { flag: 'wx' })
  await symlink(external, join(root, 'forbidden-link'), 'junction')
  await expect(execute('python', ['-X', 'utf8', program, root])).rejects.toThrow(
    'TEST_STORAGE_LINK',
  )
  expect(await readFile(original)).toEqual(bytes)
})
