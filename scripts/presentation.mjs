import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { readFile, lstat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url)),
  require = createRequire(import.meta.url)
const [action = '--new', argument, mode, buildId] = process.argv.slice(2)
const production = mode === '--production'
if (
  mode !== undefined &&
  (!production ||
    !['--new', '--resume', '--recover'].includes(action) ||
    !buildId ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(buildId))
)
  throw new Error('생산 모드는 --resume 또는 --recover <runId> --production <buildId>입니다.')
if (!['--new', '--resume', '--recover', '--stop'].includes(action))
  throw new Error('실행 옵션은 --new, --resume <runId>, --recover <runId>, --stop <runId>입니다.')
const runId = action === '--new' ? (argument ?? randomUUID()) : argument
if (!runId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runId))
  throw new Error('실행 ID는 UUID여야 합니다.')
if (action === '--new') {
  let exists = false
  try {
    await lstat(resolve(root, '.data/enterprise-test-runs', runId))
    exists = true
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (exists)
    throw new Error(
      '이미 있는 실행은 --resume 또는 --recover로 이어갑니다. 새 자료를 덮어쓰지 않습니다.',
    )
}
if (action === '--stop') {
  const state = JSON.parse(
    await readFile(
      resolve(root, '.data/enterprise-test-runs', runId, 'presentation-runtime.json'),
      'utf8',
    ),
  )
  const origin = new URL(state.origin)
  if (
    state.runId !== runId ||
    origin.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(origin.hostname) ||
    !origin.port ||
    Number(origin.port) < 1024 ||
    origin.pathname !== '/' ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash
  )
    throw new Error('로컬 실행 주소가 다릅니다.')
  const response = await fetch(new URL('/__presentation/shutdown', origin), {
    method: 'POST',
    headers: { Origin: origin.origin, 'X-Presentation-Run': runId },
    redirect: 'error',
  })
  if (!response.ok) throw new Error(`종료 요청을 확인하지 못했습니다: ${response.status}`)
  console.log(`로컬 실행 종료 요청: ${runId}`)
} else {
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
    NODE_ENV: production ? 'production' : 'development',
    NODE_OPTIONS: '--max-old-space-size=8192',
    NEXT_TELEMETRY_DISABLED: '1',
    ENTERPRISE_TEST_STORAGE_RUN_ID: runId,
    ENTERPRISE_PRESENTATION_ACTION: action,
    ...(production ? { ENTERPRISE_PRESENTATION_BUILD_ID: buildId } : {}),
  })
  console.log(`PRESENTATION_START ${JSON.stringify({ runId, action })}`)
  const child = spawn(
    process.execPath,
    [
      '--max-old-space-size=8192',
      require.resolve('tsx/cli'),
      '--tsconfig',
      resolve(root, 'tsconfig.json'),
      resolve(
        root,
        production
          ? 'test/support/presentation-production-entry.ts'
          : 'test/support/presentation-runtime-entry.ts',
      ),
    ],
    { cwd: root, env, stdio: 'inherit', windowsHide: true },
  )
  child.on('error', (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  child.on('exit', (code) => {
    process.exitCode = code ?? 1
  })
}
