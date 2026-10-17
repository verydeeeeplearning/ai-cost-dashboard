import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const runId = process.argv[2] ?? randomUUID(),
  env = {}
for (const [k, v] of Object.entries(process.env))
  if (
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|NUMBER_OF_PROCESSORS)$/i.test(
      k,
    )
  )
    env[k] = v
Object.assign(env, {
  ENTERPRISE_TEST_STORAGE_RUN_ID: runId,
  NODE_OPTIONS: '--max-old-space-size=8192 --conditions=react-server',
  NEXT_TELEMETRY_DISABLED: '1',
})
const execute = (mode) =>
  new Promise((ready, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', 'test/support/presentation-review-crash.mjs', mode],
      { env, stdio: 'inherit', windowsHide: true },
    )
    child.once('error', reject)
    child.once('exit', ready)
  })
console.log('REVIEW_CRASH_START', runId)
if (!process.argv[2]) assert.equal(await execute('--new'), 86)
const root = resolve('.data/enterprise-test-runs', runId)
const witness = JSON.parse(await readFile(resolve(root, 'review-crash-witness.json'), 'utf8'))
assert.equal(witness.runId, runId)
assert.equal(await execute('--resume'), 0)
const result = JSON.parse(await readFile(resolve(root, 'review-crash-recovered.json'), 'utf8'))
await writeFile(
  `docs/operations/customer-presentation-scenarios/verification-20261016/review-crash-result-${runId}.json`,
  JSON.stringify({ witness, result }, null, 2),
  { flag: 'wx' },
)
console.log('REVIEW_CRASH_VERIFIED', runId)
