import { spawn } from 'node:child_process'
import { open, readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const root = resolve('.'),
  mode = process.argv[2],
  id = randomUUID()
assert.ok(['light', 'coverage', 'static', 'focused'].includes(mode))
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'gates-' + id,
)
await mkdir(output, { recursive: false })
const pnpm = resolve(process.env.APPDATA, 'npm/node_modules/pnpm/bin/pnpm.cjs')
await readFile(pnpm)
const env = {}
for (const [k, v] of Object.entries(process.env))
  if (
    v !== undefined &&
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|NUMBER_OF_PROCESSORS)$/i.test(
      k,
    )
  )
    env[k] = v
Object.assign(env, { NEXT_TELEMETRY_DISABLED: '1', ENTERPRISE_TEST_STORAGE_RUN_ID: id })
if (mode === 'static') {
  const buildId = process.argv[3]
  assert.match(buildId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  const run = resolve('.data/enterprise-test-runs', buildId)
  const owner = JSON.parse(await readFile(resolve(run, 'build-owner.json'), 'utf8'))
  const result = JSON.parse(await readFile(resolve(run, 'build-result.json'), 'utf8'))
  assert.equal(owner.runtime, null)
  assert.equal(owner.root, root)
  assert.equal(result.code, 0)
  env.NEXT_DIST_DIR = resolve(owner.workspace, '.next')
}
const commands =
  mode === 'light'
    ? [['typecheck'], ['lint'], ['format:check'], ['lint:arch'], ['db:check'], ['audit', '--prod']]
    : mode === 'coverage'
      ? [
          [
            'test:coverage',
            '--maxWorkers=1',
            '--coverage.reportsDirectory=' + resolve(output, 'coverage'),
          ],
        ]
      : mode === 'focused'
        ? [
            [
              'exec',
              'vitest',
              'run',
              'test/integration/db/enterprise/observation-references-coverage.test.ts',
              'test/integration/http/enterprise/decision-native-gpu-axis-jobs.test.ts',
              'test/integration/http/enterprise/presentation-seed-coordinator.test.ts',
              '--project=db',
              '--maxWorkers=1',
            ],
          ]
        : [['check:static']]
const results = []
for (const args of commands) {
  const log = resolve(output, args[0].replaceAll(':', '-') + '.log'),
    fd = await open(log, 'wx'),
    startedAt = new Date().toISOString(),
    start = Date.now()
  console.log('GATE_START', JSON.stringify({ id, args, log }))
  const child = spawn(process.execPath, [pnpm, ...args], {
    cwd: root,
    env,
    stdio: ['ignore', fd.fd, fd.fd],
    windowsHide: true,
  })
  const code = await new Promise((ok, no) => {
    child.once('error', no)
    child.once('exit', (c) => ok(c ?? 1))
  })
  await fd.close()
  const result = {
    args,
    log,
    startedAt,
    finishedAt: new Date().toISOString(),
    elapsedMs: Date.now() - start,
    code,
  }
  results.push(result)
  await writeFile(
    resolve(output, 'result-' + results.length + '.json'),
    JSON.stringify(
      { id, mode, environment: 'OS-only environment; no env files loaded by this runner', results },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log('GATE_RESULT', JSON.stringify(result))
}
process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0
