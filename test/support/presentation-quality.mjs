import { cp, mkdir, writeFile, readFile, lstat } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import { createRequire } from 'node:module'
import { randomUUID, createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { statfs } from 'node:fs/promises'
import {
  assertEnterpriseTestStorageBudget,
  enterpriseTestStorageBytes,
} from './enterprise-test-storage-budget.mjs'

const root = resolve('.'),
  require = createRequire(import.meta.url),
  runId = randomUUID(),
  run = resolve('.data/enterprise-test-runs', runId),
  workspace = resolve(run, 'build-workspace')
const runtime = process.argv[2] === '--runtime' ? process.argv[3] : undefined
if (
  process.argv.length > 2 &&
  (!runtime || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runtime))
)
  throw new Error('생산 시연 빌드의 실행 ID가 다릅니다.')
const descriptor = runtime
  ? JSON.parse(
      await readFile(
        resolve(root, '.data/enterprise-test-runs', runtime, 'presentation-runtime.json'),
        'utf8',
      ),
    )
  : null
const port = descriptor ? new URL(descriptor.origin).port : undefined
const fiveSessions = process.argv[4] === '--five-sessions'
if (process.argv[4] !== undefined && !fiveSessions) throw new Error('추가 빌드 옵션이 다릅니다.')
if (
  descriptor &&
  (descriptor.runId !== runtime || new URL(descriptor.origin).hostname !== 'localhost' || !port)
)
  throw new Error('시연 빌드의 소유 주소가 다릅니다.')
const sessions = runtime
  ? [{ runId: runtime, port, organizationId: descriptor.bootstrap.organizationId }]
  : []
const reuseBuild = process.argv[5]
if (
  reuseBuild &&
  (!fiveSessions || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reuseBuild))
)
  throw new Error('재사용할 세션 빌드 ID가 다릅니다.')
if (process.argv[6] !== undefined) throw new Error('추가 빌드 옵션이 다릅니다.')
if (reuseBuild) {
  const previous = JSON.parse(
    await readFile(
      resolve(root, '.data/enterprise-test-runs', reuseBuild, 'build-owner.json'),
      'utf8',
    ),
  )
  if (
    previous.root !== root ||
    previous.runtime?.runId !== runtime ||
    previous.runtime.sessions.length !== 5
  )
    throw new Error('재사용할 다섯 세션 소유가 다릅니다.')
  for (const planned of previous.runtime.sessions.slice(1)) {
    const saved = JSON.parse(
      await readFile(
        resolve(root, '.data/enterprise-test-runs', planned.runId, 'presentation-runtime.json'),
        'utf8',
      ),
    )
    if (
      saved.runId !== planned.runId ||
      new URL(saved.origin).hostname !== 'localhost' ||
      new URL(saved.origin).port !== planned.port ||
      saved.bootstrap.organizationId !== planned.organizationId
    )
      throw new Error('저장된 세션 참조가 다릅니다.')
    sessions.push(planned)
  }
  if (
    new Set(sessions.map((s) => s.organizationId)).size !== 5 ||
    new Set(sessions.map((s) => s.port)).size !== 5
  )
    throw new Error('재사용 세션이 겹칩니다.')
} else if (fiveSessions) {
  if (!runtime) throw new Error('동시 세션은 저장한 기본 실행이 필요합니다.')
  for (let i = 1; i < 5; i++) {
    let selected
    do {
      selected = await new Promise((ready, reject) => {
        const probe = createServer()
        probe.once('error', reject)
        probe.listen(0, 'localhost', () => {
          const address = probe.address()
          probe.close((error) => (error ? reject(error) : ready(String(address.port))))
        })
      })
    } while (sessions.some((s) => s.port === selected))
    sessions.push({ runId: randomUUID(), port: selected, organizationId: randomUUID() })
  }
}
const copied = []
const maximumBuildBytes = 512 * 1024 ** 2
await assertEnterpriseTestStorageBudget(undefined, maximumBuildBytes)
const disk = await statfs(root)
if (disk.bavail * disk.bsize < 18 * 1024 ** 3)
  throw new Error('빌드에 필요한 저장 여유가 없습니다.')
await mkdir(workspace, { recursive: true })
for (const name of [
  'src',
  'public',
  'test',
  'scripts',
  'drizzle',
  'package.json',
  'pnpm-lock.yaml',
  'next.config.ts',
  'tsconfig.json',
  'next-env.d.ts',
  'docs/design/tca-clustermax/evidence/benchmark-sample-observed.json',
  'docs/design/tca-clustermax/evidence/public-probes.json',
]) {
  const from = resolve(root, name)
  if (name === 'public') {
    try {
      await lstat(from)
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
  }
  await cp(from, resolve(workspace, name), {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: async (path) => {
      const stat = await lstat(path)
      if (stat.isSymbolicLink() || /(?:^|[/\\])\.env(?:[./\\]|$)/i.test(path)) return false
      if (stat.isFile())
        copied.push({
          path: relative(root, path).replaceAll('\\', '/'),
          sha256: createHash('sha256')
            .update(await readFile(path))
            .digest('hex'),
        })
      return true
    },
  })
}
copied.sort((a, b) => a.path.localeCompare(b.path))
{
  await writeFile(
    resolve(workspace, 'presentation-original-next.config.ts'),
    await readFile(resolve(root, 'next.config.ts')),
    { flag: 'wx' },
  )
  await writeFile(
    resolve(workspace, 'next.config.ts'),
    `import original from './presentation-original-next.config'
import { resolve } from 'node:path'
import type { NextConfig } from 'next'
const root=process.cwd()
const config:NextConfig={...original,experimental:{...original.experimental,cpus:2},webpack:(input,options)=>{
  const config=original.webpack?original.webpack(input,options):input
  config.cache=false
  if(${!!runtime}&&options.isServer&&options.nextRuntime!=='edge'){
    for(const [stem,source,target] of [['server-container','src/infrastructure/config/server-container','test/support/enterprise-ui-next-http-container.ts'],['client','src/infrastructure/db/client','test/support/enterprise-ui-next-http-database.ts']] as const){
      const owning=resolve(root,source),replacement=resolve(root,target)
      config.plugins.push(new options.webpack.NormalModuleReplacementPlugin(new RegExp(stem+'(?:[.]ts)?$'),(resource:{context:string;request:string})=>{
        const actual=resolve(resource.context,resource.request)
        if(resource.request==='@/'+source.slice(4)||actual===owning||actual===owning+'.ts')resource.request=replacement
      }))
    }
    config.resolve.alias={...config.resolve.alias,'@/infrastructure/config/server-container$':resolve(root,'test/support/enterprise-ui-next-http-container.ts'),'@/infrastructure/db/client$':resolve(root,'test/support/enterprise-ui-next-http-database.ts'),[resolve(root,'src/infrastructure/config/server-container.ts')+'$']:resolve(root,'test/support/enterprise-ui-next-http-container.ts'),[resolve(root,'src/infrastructure/db/client.ts')+'$']:resolve(root,'test/support/enterprise-ui-next-http-database.ts')}
  }
  return config
}}
export default config
`,
  )
}
const hashes = []
for (const name of ['package.json', 'pnpm-lock.yaml', 'next.config.ts', 'tsconfig.json'])
  hashes.push({
    path: name,
    sha256: createHash('sha256')
      .update(await readFile(resolve(workspace, name)))
      .digest('hex'),
  })
await writeFile(
  resolve(run, 'build-owner.json'),
  JSON.stringify(
    {
      runId,
      root,
      workspace,
      hashes,
      createdAt: new Date().toISOString(),
      environment: 'isolated-no-env-files',
      copied,
      sourceTreeHash: createHash('sha256').update(JSON.stringify(copied)).digest('hex'),
      runtime: runtime ? { runId: runtime, port, sessions } : null,
      bundler: 'webpack',
      filesystemBuildCache: false,
      maximumBuildBytes,
      reusedSessionBuild: reuseBuild ?? null,
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
const env = {}
for (const [key, value] of Object.entries(process.env))
  if (
    value !== undefined &&
    /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|NUMBER_OF_PROCESSORS)$/i.test(
      key,
    )
  )
    env[key] = value
Object.assign(env, { NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' })
if (runtime)
  Object.assign(env, {
    NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT: sessions.map((s) => s.port).join(','),
    ENTERPRISE_UI_NEXT_HTTP: 'true',
  })
console.log('PRESENTATION_BUILD', JSON.stringify({ runId, workspace }))
const child = spawn(
  process.execPath,
  ['--max-old-space-size=8192', require.resolve('next/dist/bin/next'), 'build', '--webpack'],
  { cwd: workspace, env, windowsHide: true, stdio: 'inherit' },
)
const code = await new Promise((ready, reject) => {
  child.once('error', reject)
  child.once('exit', (code) => ready(code ?? 1))
})
const bytes = await enterpriseTestStorageBytes(run)
if (bytes > maximumBuildBytes)
  throw new Error(
    '새 빌드의 512MiB 저장 예약을 초과했습니다. 결과를 공개하지 않고 자료를 보존합니다.',
  )
await assertEnterpriseTestStorageBudget()
await writeFile(
  resolve(run, 'build-result.json'),
  JSON.stringify({ runId, workspace, code, bytes, finishedAt: new Date().toISOString() }, null, 2) +
    '\n',
  { flag: 'wx' },
)
console.log('PRESENTATION_BUILD_RESULT', JSON.stringify({ runId, workspace, code, bytes }))
process.exitCode = code
