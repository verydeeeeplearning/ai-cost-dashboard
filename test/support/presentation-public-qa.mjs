import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { assertEnterpriseTestStorageBudget } from './enterprise-test-storage-budget.mjs'
const root = resolve('.'),
  id = process.argv[2],
  require = createRequire(import.meta.url)
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const run = resolve('.data/enterprise-test-runs', id),
  workspace = resolve(run, 'build-workspace')
const owner = JSON.parse(await readFile(resolve(run, 'build-owner.json'), 'utf8')),
  result = JSON.parse(await readFile(resolve(run, 'build-result.json'), 'utf8'))
assert.equal(owner.root, root)
assert.equal(owner.workspace, workspace)
assert.equal(owner.runtime, null)
assert.equal(result.code, 0)
await assertEnterpriseTestStorageBudget(undefined, 4 * 1024 ** 3)
const slash = (s) => s.replaceAll('\\', '/'),
  quote = (s) => {
    assert.ok(!/["%!^&|<>]/.test(s))
    return '"' + slash(s) + '"'
  }
const command =
  quote(process.execPath) +
  ' ' +
  quote(require.resolve('next/dist/bin/next')) +
  ' start --port 3100'
const config = resolve(run, 'public-playwright.config.ts')
await writeFile(
  config,
  `import original from ${JSON.stringify(slash(resolve(root, 'playwright.config.ts')))}
export default {...original,testDir:${JSON.stringify(slash(resolve(root, 'test/e2e')))},workers:2,outputDir:${JSON.stringify(slash(resolve(run, 'public-results')))},reporter:[['list'],['json',{outputFile:${JSON.stringify(slash(resolve(run, 'public-results.json')))}}]],webServer:{...original.webServer,command:${JSON.stringify(command)},cwd:${JSON.stringify(slash(workspace))},reuseExistingServer:false}}
`,
  { flag: 'wx' },
)
const env = {}
for (const [k, v] of Object.entries(process.env))
  if (
    v !== undefined &&
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|NUMBER_OF_PROCESSORS)$/i.test(
      k,
    )
  )
    env[k] = v
Object.assign(env, { CI: '1', NEXT_TELEMETRY_DISABLED: '1', ENTERPRISE_TEST_STORAGE_RUN_ID: id })
const child = spawn(
  process.execPath,
  [require.resolve('@playwright/test/cli'), 'test', '--config', config],
  { cwd: root, env, windowsHide: true, stdio: 'inherit' },
)
const code = await new Promise((ok, no) => {
  child.once('error', no)
  child.once('exit', (c) => ok(c ?? 1))
})
await writeFile(
  resolve(run, 'public-qa-result.json'),
  JSON.stringify(
    {
      buildId: id,
      sourceTreeHash: owner.sourceTreeHash,
      environment:
        'original public Playwright suite and ordinary no-env production build; OS-only process environment; 2 workers',
      code,
      finishedAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
await assertEnterpriseTestStorageBudget()
console.log('PUBLIC_QA_RESULT', JSON.stringify({ id, code, run }))
process.exitCode = code
