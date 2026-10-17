import { isAbsolute } from 'node:path'
import { performance } from 'node:perf_hooks'
import { assertEnterpriseTestStorageBudget } from './enterprise-test-storage-budget.mjs'

const [root, limitText] = process.argv.slice(2)
const maxBytes = Number(limitText)
if (
  process.argv.length !== 4 ||
  !root ||
  !isAbsolute(root) ||
  !limitText ||
  !Number.isFinite(maxBytes) ||
  maxBytes < 0
)
  throw new Error('TEST_STORAGE_ARGUMENTS: 절대 루트와 유효한 바이트 상한이 필요합니다.')
const start = performance.now()
const checked = await assertEnterpriseTestStorageBudget(root, 0, maxBytes)
process.stdout.write(
  JSON.stringify({
    ...checked,
    guardPid: process.pid,
    guardParentPid: process.ppid,
    durationMs: performance.now() - start,
  }) + '\n',
)
