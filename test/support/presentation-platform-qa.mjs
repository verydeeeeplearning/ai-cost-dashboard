import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { mkdir, readFile, writeFile, open } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
import { assertEnterpriseTestStorageBudget } from './enterprise-test-storage-budget.mjs'

const ordinaryBuild = process.argv[2],
  root = resolve('.'),
  executionId = randomUUID(),
  output = resolve(
    'docs/operations/customer-presentation-scenarios/remediation-20261017',
    'platform-' + executionId,
  ),
  require = createRequire(import.meta.url)
assert.match(ordinaryBuild ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const owner = JSON.parse(
    await readFile(
      resolve('.data/enterprise-test-runs', ordinaryBuild, 'build-owner.json'),
      'utf8',
    ),
  ),
  result = JSON.parse(
    await readFile(
      resolve('.data/enterprise-test-runs', ordinaryBuild, 'build-result.json'),
      'utf8',
    ),
  )
assert.equal(owner.root, root)
assert.equal(owner.runtime, null)
assert.notEqual(owner.platform, true)
assert.equal(result.code, 0)
await assertEnterpriseTestStorageBudget(undefined, 512 * 1024 ** 2)
const { stdout: globalStorageOutput } = await promisify(execFile)(
  'python',
  [
    '-X',
    'utf8',
    resolve(root, 'test/support/presentation-storage-survey.py'),
    String(512 * 1024 ** 2),
  ],
  { cwd: root, windowsHide: true, maxBuffer: 256 * 1024, encoding: 'utf8' },
)
assert.equal(JSON.parse(globalStorageOutput).canStart, true)
console.log('PLATFORM_GLOBAL_STORAGE', globalStorageOutput.trim())
await mkdir(output, { recursive: false })
process.loadEnvFile('.env.platform.local')
const env = {}
for (const [name, value] of Object.entries(process.env))
  if (
    value !== undefined &&
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|NUMBER_OF_PROCESSORS)$/i.test(
      name,
    )
  )
    env[name] = value
Object.assign(env, {
  NEXT_TELEMETRY_DISABLED: '1',
  NODE_OPTIONS: '--max-old-space-size=8192',
  ENTERPRISE_TEST_STORAGE_RUN_ID: executionId,
})
for (const name of [
  'CLERK_SECRET_KEY',
  'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
  ...['ADMIN', 'EDITOR', 'APPROVER', 'VIEWER', 'OTHER_EDITOR'].map(
    (role) => `PLATFORM_TEST_${role}_EMAIL`,
  ),
]) {
  assert.ok(process.env[name]?.trim())
  env[name] = process.env[name]
}
assert.ok(
  env.CLERK_SECRET_KEY.startsWith('sk_test_') &&
    env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith('pk_test_'),
)
async function listening(port) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    const finish = (value) => {
      socket.destroy()
      resolve(value)
    }
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.setTimeout(1000, () => finish(false))
  })
}
assert.equal(await listening(5434), false, '시험 전용 포트에 다른 DB가 있습니다.')
assert.equal(await listening(3200), false, '시험 전용 포트에 다른 앱이 있습니다.')
const databaseLog = await open(resolve(output, 'database.log'), 'wx'),
  database = spawn(
    process.execPath,
    [
      '--conditions=react-server',
      '--import',
      'tsx',
      'scripts/db-local.ts',
      '--memory',
      '--port',
      '5434',
      '--max-connections',
      '3',
    ],
    {
      cwd: owner.workspace,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
let databaseExit
let databaseWrites = Promise.resolve()
database.once('exit', (code) => {
  databaseExit = code ?? 1
})
for (const stream of [database.stdout, database.stderr])
  createInterface({ input: stream }).on('line', (line) => {
    databaseWrites = databaseWrites.then(() =>
      databaseLog.write(line.replace(/postgresql:\/\/\S+/g, '[local test connection]') + '\n'),
    )
  })
const finished = {
  executionId,
  ordinaryBuild,
  environment: '실제 Clerk 개발 로그인 + 격리 memory PGlite PostgreSQL 소켓 + 생산 Next 빌드',
  changedRemoteVercelConfiguration: false,
}
try {
  const deadline = Date.now() + 120000
  while (!(await listening(5434))) {
    if (databaseExit !== undefined || Date.now() >= deadline) throw new Error('시험 DB 준비 실패')
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  console.log('PLATFORM_DATABASE_READY', executionId)
  const buildLog = resolve(output, 'build.log'),
    buildFd = await open(buildLog, 'wx')
  const build = spawn(
    process.execPath,
    ['test/support/presentation-quality.mjs', '--source-build', ordinaryBuild, '--platform'],
    {
      cwd: root,
      env,
      windowsHide: true,
      stdio: ['ignore', buildFd.fd, buildFd.fd],
    },
  )
  const buildCode = await new Promise((ok, no) => {
    build.once('error', no)
    build.once('exit', (code) => ok(code ?? 1))
  })
  await buildFd.close()
  assert.equal(buildCode, 0, '플랫폼 생산 빌드 실패')
  const line = (await readFile(buildLog, 'utf8'))
    .split(/\r?\n/)
    .find((line) => line.startsWith('PRESENTATION_BUILD_RESULT '))
  assert.ok(line)
  const compiled = JSON.parse(line.slice('PRESENTATION_BUILD_RESULT '.length))
  const platformOwner = JSON.parse(
    await readFile(
      resolve('.data/enterprise-test-runs', compiled.runId, 'build-owner.json'),
      'utf8',
    ),
  )
  assert.equal(platformOwner.platform, true)
  finished.platformBuild = compiled.runId
  finished.sourceTreeHash = platformOwner.sourceTreeHash
  console.log('PLATFORM_BUILD_READY', compiled.runId)
  const slash = (value) => value.replaceAll('\\', '/')
  const quote = (value) => {
    assert.ok(!/["%!^&|<>]/.test(value))
    return '"' + slash(value) + '"'
  }
  const command =
    quote(process.execPath) +
    ' ' +
    quote(require.resolve('next/dist/bin/next')) +
    ' start --port 3200'
  const config = resolve(output, 'playwright.config.ts')
  await writeFile(
    config,
    `import original from ${JSON.stringify(slash(resolve(root, 'playwright.platform.config.ts')))}
const servers = original.webServer as {env?: Record<string,string>}[]
export default {...original, testDir:${JSON.stringify(slash(resolve(root, 'test/e2e/platform')))}, outputDir:${JSON.stringify(slash(resolve(output, 'results')))}, reporter:[['list'],['json',{outputFile:${JSON.stringify(slash(resolve(output, 'results.json')))}}]], webServer:{...servers[1],command:${JSON.stringify(command)},cwd:${JSON.stringify(slash(platformOwner.workspace))},env:{...servers[1].env,NEXT_DIST_DIR:'.next'},reuseExistingServer:false}}
`,
    { flag: 'wx' },
  )
  const testFd = await open(resolve(output, 'tests.log'), 'wx')
  const tests = spawn(
    process.execPath,
    [require.resolve('@playwright/test/cli'), 'test', '--config', config],
    {
      cwd: root,
      env,
      windowsHide: true,
      stdio: ['ignore', testFd.fd, testFd.fd],
    },
  )
  finished.code = await new Promise((ok, no) => {
    tests.once('error', no)
    tests.once('exit', (code) => ok(code ?? 1))
  })
  await testFd.close()
  process.exitCode = finished.code
} catch (error) {
  finished.code = 1
  finished.error = error instanceof Error ? error.message : '플랫폼 검증 실패'
  process.exitCode = 1
} finally {
  database.kill('SIGTERM')
  const deadline = Date.now() + 10000
  while (await listening(5434)) {
    if (Date.now() >= deadline) throw new Error('소유한 시험 DB의 종료를 확인하지 못했습니다.')
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  while (databaseExit === undefined) {
    if (Date.now() >= deadline) throw new Error('시험 DB 프로세스 종료를 확인하지 못했습니다.')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await databaseWrites
  await databaseLog.close()
  finished.databaseClosed = true
  finished.finishedAt = new Date().toISOString()
  await writeFile(resolve(output, 'result.json'), JSON.stringify(finished, null, 2) + '\n', {
    flag: 'wx',
  })
  console.log(
    'PLATFORM_QA_RESULT',
    JSON.stringify({ output, code: finished.code, databaseClosed: true }),
  )
}
