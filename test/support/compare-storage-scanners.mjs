import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { enterpriseTestStorageBytes } from './enterprise-test-storage-budget.mjs'
const execute = promisify(execFile),
  source = resolve('test/support/enterprise-test-storage-scan.py'),
  rows = []
for (const id of ['2de93eb8-b9f2-40bc-8bcf-6a83978facf3', 'd890ada8-7b20-4aea-8933-fac7a0212b76']) {
  const root = resolve('.data/enterprise-test-runs', id)
  const owner = JSON.parse(await readFile(resolve(root, 'build-owner.json'), 'utf8'))
  const finished = JSON.parse(await readFile(resolve(root, 'build-result.json'), 'utf8'))
  assert.equal(finished.code, 0)
  assert.equal(owner.runId, id)
  const samples = []
  for (const method of ['node', 'python', 'python', 'node']) {
    const start = performance.now()
    let bytes
    if (method === 'node') bytes = await enterpriseTestStorageBytes(root)
    else {
      const { stdout } = await execute('python', ['-X', 'utf8', source, root], {
        windowsHide: true,
        encoding: 'utf8',
      })
      bytes = JSON.parse(stdout).logicalBytes
    }
    samples.push({ method, bytes, elapsedMs: performance.now() - start })
  }
  assert.ok(samples.every((s) => s.bytes === samples[0].bytes))
  rows.push({ id, root, samples })
  console.log('SCAN_COMPARISON', JSON.stringify(rows.at(-1)))
}
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'storage-scan-comparison-' + randomUUID() + '.json',
)
await writeFile(
  output,
  JSON.stringify(
    {
      source,
      sourceHash: createHash('sha256')
        .update(await readFile(source))
        .digest('hex'),
      originalNodeHash: createHash('sha256')
        .update(await readFile('test/support/enterprise-test-storage-budget.mjs'))
        .digest('hex'),
      rows,
      note: '종료한 소유 빌드 두 개를 읽기 전용으로 교차 측정했습니다. 전체 coverage가 동시에 실행 중인 보조 탐색 비교이며 앱 응답 성능 측정이 아닙니다.',
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log('SCAN_COMPARISON_RESULT', output)
