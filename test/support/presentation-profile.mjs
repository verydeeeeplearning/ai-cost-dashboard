import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const [runId, buildId, mode] = process.argv.slice(2)
assert.ok(mode === undefined || mode === '--queries-only')
for (const id of [runId, buildId])
  assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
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
  NODE_ENV: 'production',
  NODE_OPTIONS: '--max-old-space-size=8192',
  NEXT_TELEMETRY_DISABLED: '1',
  ENTERPRISE_TEST_STORAGE_RUN_ID: runId,
  ENTERPRISE_PRESENTATION_ACTION: '--resume',
  ENTERPRISE_PRESENTATION_BUILD_ID: buildId,
  ENTERPRISE_PRESENTATION_PROFILE_CPU: mode === '--queries-only' ? '0' : '1',
})
const require = createRequire(import.meta.url)
const child = spawn(
  process.execPath,
  [
    '--max-old-space-size=8192',
    require.resolve('tsx/cli'),
    '--tsconfig',
    'tsconfig.json',
    'test/support/presentation-profile-entry.ts',
  ],
  { env, windowsHide: true, stdio: 'inherit' },
)
child.on('error', () => {
  process.exitCode = 1
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
