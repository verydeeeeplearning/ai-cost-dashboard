import { cp, mkdir, writeFile, readFile, lstat, link } from 'node:fs/promises'
import { resolve, relative, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { randomUUID, createHash } from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:net'
import { statfs } from 'node:fs/promises'
import {
  assertEnterpriseTestStorageBudget,
  enterpriseTestStorageBytes,
} from './enterprise-test-storage-budget.mjs'

const argv = [...process.argv]
const platformOption = argv.indexOf('--platform')
const platform = platformOption >= 0
if (platform) argv.splice(platformOption, 1)
if (argv.includes('--platform')) throw new Error('플랫폼 빌드 옵션은 한 번만 사용합니다.')
const sourceOption = argv.indexOf('--source-build')
const sourceBuild = sourceOption < 0 ? undefined : argv[sourceOption + 1]
if (sourceOption >= 0) argv.splice(sourceOption, 2)
if (
  argv.includes('--source-build') ||
  (sourceOption >= 0 && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(sourceBuild ?? ''))
)
  throw new Error('고정 입력을 공유할 완료 빌드 ID가 다릅니다.')
const root = resolve('.'),
  require = createRequire(import.meta.url),
  runId = randomUUID(),
  run = resolve('.data/enterprise-test-runs', runId),
  workspace = resolve(run, 'build-workspace')
const runtime = argv[2] === '--runtime' ? argv[3] : undefined
if (platform && (runtime || !sourceBuild))
  throw new Error('플랫폼 빌드는 완료 입력을 공유하며 시연 runtime을 주입하지 않습니다.')
if (argv.length > 2 && (!runtime || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runtime)))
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
const fiveSessions = argv[4] === '--five-sessions'
if (argv[4] !== undefined && !fiveSessions) throw new Error('추가 빌드 옵션이 다릅니다.')
if (
  descriptor &&
  (descriptor.runId !== runtime || new URL(descriptor.origin).hostname !== 'localhost' || !port)
)
  throw new Error('시연 빌드의 소유 주소가 다릅니다.')
const sessions = runtime
  ? [{ runId: runtime, port, organizationId: descriptor.bootstrap.organizationId }]
  : []
const reuseBuild = argv[5]
if (
  reuseBuild &&
  (!fiveSessions || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reuseBuild))
)
  throw new Error('재사용할 세션 빌드 ID가 다릅니다.')
if (argv[6] !== undefined) throw new Error('추가 빌드 옵션이 다릅니다.')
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
const maximumNewBuildBytes = sourceBuild ? 256 * 1024 ** 2 : maximumBuildBytes
const sharedInputs = []
let previousSource
if (sourceBuild) {
  const sourceRun = resolve(root, '.data/enterprise-test-runs', sourceBuild)
  const owner = JSON.parse(await readFile(resolve(sourceRun, 'build-owner.json'), 'utf8'))
  const result = JSON.parse(await readFile(resolve(sourceRun, 'build-result.json'), 'utf8'))
  if (
    owner.root !== root ||
    owner.workspace !== resolve(sourceRun, 'build-workspace') ||
    result.code !== 0
  )
    throw new Error('공유할 고정 입력의 완료·소유 경로가 다릅니다.')
  previousSource = {
    workspace: owner.workspace,
    hashes: new Map(owner.copied.map((x) => [x.path, x.sha256])),
  }
}
await assertEnterpriseTestStorageBudget(undefined, maximumBuildBytes)
// 공유 입력 hardlink도 경로별 논리 크기에 포함해 전체 빌드 예약을 확인합니다.
const globalStorage = await promisify(execFile)(
  'python',
  [
    '-X',
    'utf8',
    resolve(root, 'test/support/presentation-storage-survey.py'),
    String(maximumBuildBytes),
  ],
  { cwd: root, windowsHide: true, maxBuffer: 256 * 1024, encoding: 'utf8' },
)
const globalStorageReceipt = JSON.parse(globalStorage.stdout)
if (globalStorageReceipt.canStart !== true)
  throw new Error('공통 전역 저장 검사를 통과하지 못했습니다.')
console.log('PRESENTATION_GLOBAL_STORAGE', globalStorage.stdout.trim())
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
      if (stat.isFile()) {
        const inputPath = relative(root, path).replaceAll('\\', '/')
        const sha256 = createHash('sha256')
          .update(await readFile(path))
          .digest('hex')
        copied.push({ path: inputPath, sha256 })
        // 활동 중인 root 파일과 Next가 고칠 설정은 연결하지 않습니다.
        if (
          previousSource &&
          inputPath.includes('/') &&
          previousSource.hashes.get(inputPath) === sha256
        ) {
          const fixed = resolve(previousSource.workspace, inputPath)
          const fixedInfo = await lstat(fixed)
          if (
            !fixedInfo.isFile() ||
            fixedInfo.isSymbolicLink() ||
            createHash('sha256')
              .update(await readFile(fixed))
              .digest('hex') !== sha256
          )
            throw new Error('공유할 고정 입력의 원문 지문이 다릅니다.')
          const destination = resolve(workspace, inputPath)
          await mkdir(dirname(destination), { recursive: true })
          await link(fixed, destination)
          sharedInputs.push({ path: inputPath, source: fixed, sha256, bytes: stat.size })
          return false
        }
      }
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
      environment: platform ? 'isolated-platform-development-clerk' : 'isolated-no-env-files',
      platform,
      copied,
      sourceTreeHash: createHash('sha256').update(JSON.stringify(copied)).digest('hex'),
      runtime: runtime ? { runId: runtime, port, sessions } : null,
      bundler: 'webpack',
      filesystemBuildCache: false,
      maximumBuildBytes,
      maximumNewBuildBytes,
      sourceBuild: sourceBuild ?? null,
      sharedInputs,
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
if (platform) {
  process.loadEnvFile(resolve(root, '.env.platform.local'))
  const secret = process.env.CLERK_SECRET_KEY,
    publishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    admin = process.env.PLATFORM_TEST_ADMIN_EMAIL
  if (
    !secret?.startsWith('sk_test_') ||
    !publishable?.startsWith('pk_test_') ||
    !admin?.endsWith('+clerk_test@example.com')
  )
    throw new Error('개발 Clerk 키와 합성 시험 관리자만 사용할 수 있습니다.')
  const localDatabaseUrl = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
  Object.assign(env, {
    CLERK_SECRET_KEY: secret,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishable,
    CLERK_PUBLISHABLE_KEY: publishable,
    PLATFORM_ADMIN_EMAILS: admin,
    PLATFORM_REQUIRED: 'database,auth',
    DATABASE_URL: localDatabaseUrl,
    DATABASE_URL_UNPOOLED: localDatabaseUrl,
    DATABASE_POOL_MAX: '1',
    NEXT_PUBLIC_CATALOG_MODE: 'http',
  })
}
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
const sharedInputBytes = sharedInputs.reduce((total, input) => total + input.bytes, 0)
const newBuildBytes = bytes - sharedInputBytes
if (bytes > maximumBuildBytes)
  throw new Error(
    '새 빌드의 512MiB 저장 예약을 초과했습니다. 결과를 공개하지 않고 자료를 보존합니다.',
  )
if (newBuildBytes > maximumNewBuildBytes)
  throw new Error('새로 차지한 빌드 크기가 공유 입력을 제외한 예약을 넘습니다. 자료는 보존합니다.')
for (const input of sharedInputs)
  if (
    createHash('sha256')
      .update(await readFile(input.source))
      .digest('hex') !== input.sha256
  )
    throw new Error('빌드 중 공유한 이전 원문이 변경되었습니다. 자료를 보존합니다.')
await assertEnterpriseTestStorageBudget()
await writeFile(
  resolve(run, 'build-result.json'),
  JSON.stringify(
    {
      runId,
      workspace,
      code,
      bytes,
      sharedInputBytes,
      newBuildBytes,
      finishedAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log('PRESENTATION_BUILD_RESULT', JSON.stringify({ runId, workspace, code, bytes }))
process.exitCode = code
