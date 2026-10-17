import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { once } from 'node:events'

const root = process.cwd(), here = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)
const plan = JSON.parse(readFileSync(process.env.TSC_FIXTURE_PLAN, 'utf8'))
const stage = plan.stages.find((row) => row.name === process.env.TSC_FIXTURE_STAGE)
assert.ok(stage)
const selectedFile = process.env.TSC_FIXTURE_FILE || null
const selectedRows = plan.rows.filter((row) => row.stage === stage.name && (!selectedFile || row.file === selectedFile))
assert.ok(selectedRows.length, '배정한 원 파일의 ID가 있어야 합니다.')
const expectedIds = selectedRows.map((row) => row.id)
assert.equal(stage.root, process.env.TSC_FIXTURE_STAGE_ROOT)
assert.equal(plan.runId, process.env.ENTERPRISE_TEST_STORAGE_RUN_ID)
assert.equal(String(stage.port), process.env.ENTERPRISE_UI_SERVER_PORT)
assert.ok(stage.port >= 3300 && stage.port <= 3309)
const hostname = stage.env.ENTERPRISE_UI_SERVER_HOSTNAME
const actualNext = ['enterprise-ui-next-http-entry.ts', 'enterprise-ui-canonical-next-entry.ts', 'enterprise-ui-lineage-next-entry.ts'].includes(stage.entry)
assert.equal(stage.env.ENTERPRISE_UI_NEXT_HTTP, actualNext ? 'true' : 'false')
const expectedHostname = actualNext ? 'localhost' : '127.0.0.1'
assert.equal(hostname, expectedHostname)
assert.equal(process.env.ENTERPRISE_UI_SERVER_HOSTNAME, hostname)
assert.equal(process.env.ENTERPRISE_UI_NEXT_HTTP, stage.env.ENTERPRISE_UI_NEXT_HTTP)
const ordinaryWorkspace = plan.build.format === 'ordinary-workspace-e2e-build/1'
if (ordinaryWorkspace) assert.equal(resolve(plan.build.workspace), root)
const artifactBase = ordinaryWorkspace ? resolve(root, 'q') : resolve(here, 'native')
const expectedArtifactRoot = resolve(artifactBase, ordinaryWorkspace ? plan.runId : `fixture-suites-${plan.runId}`)
assert.equal(resolve(plan.artifactRoot ?? expectedArtifactRoot), expectedArtifactRoot)
assert.equal(resolve(stage.root), resolve(expectedArtifactRoot, stage.name))
const inside = relative(artifactBase, resolve(stage.root))
assert.ok(inside && !inside.startsWith('..') && !isAbsolute(inside))
const output = stage.root, origin = `http://${hostname}:${stage.port}`
const wx = (file, value) => writeFileSync(resolve(output, file), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
const delay = (ms) => new Promise((done) => setTimeout(done, ms))
for (const binding of new Set(['127.0.0.1', hostname])) {
  const probe = createServer()
  await new Promise((done, reject) => { probe.once('error', reject); probe.listen(stage.port, binding, done) })
  await new Promise((done) => probe.close(done))
}
const fixture = stage.entry && stage.entry !== 'next-http-catalog'
assert.ok(!process.env.TURBOPACK && !process.env.IS_TURBOPACK_TEST && !process.env.NEXT_RSPACK,
  '상속한 다른 bundler 설정은 stage 전에 거부합니다.')
if (fixture) assert.equal(stage.env.IS_WEBPACK_TEST, '1')
const bundler = { requested: fixture || stage.entry === 'next-http-catalog' ? 'webpack' : 'frozen-production-build',
  owningWebpackFlag: fixture ? stage.env.IS_WEBPACK_TEST : null, inheritedOtherBundler: false }
if (stage.entry) assert.ok(!existsSync(resolve(process.env.NEXT_DIST_DIR)), '새 stage 빌드 경로만 허용합니다.')
// 개발 컴파일과 누적 자료의 lstat가 기본 libuv pool을 공유합니다. 시험 프로세스에만 고정합니다.
const env = { ...process.env, ...stage.env, UV_THREADPOOL_SIZE: '32', TSC_FIXTURE_ENTRY: stage.entry ?? '' }
const browserRoot = ordinaryWorkspace ? resolve(plan.build.browserSourceRoot) : root
if (ordinaryWorkspace) assert.equal(browserRoot, resolve(here, '../..'))
const browserArtifactRoot = ordinaryWorkspace
  ? resolve(browserRoot, 'output/playwright', plan.runId, stage.name)
  : env.ENTERPRISE_UI_RUN_ROOT
const browserEnv = { ...env, ENTERPRISE_UI_RUN_ROOT: browserArtifactRoot,
  NEXT_DIST_DIR: resolve(root, env.NEXT_DIST_DIR) }
if (fixture) env.TSX_TSCONFIG_PATH = resolve(root, 'test/support/enterprise-ui-server-tsconfig.json')
const cli = stage.entry === null
  ? [require.resolve('next/dist/bin/next'), 'start', '--hostname', hostname, '--port', String(stage.port)]
  : stage.entry === 'next-http-catalog'
    ? [require.resolve('next/dist/bin/next'), 'dev', '--webpack', '--hostname', hostname, '--port', String(stage.port)]
    : ['--max-old-space-size=6144', '--require', require.resolve('tsx/preflight'), '--import', pathToFileURL(require.resolve('tsx')).href, resolve(here, 'fixture-server-entry.ts')]
const log = createWriteStream(resolve(output, 'server.log'), { flags: 'wx' })
const server = spawn(process.execPath, cli, { cwd: root, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
server.stdout.pipe(log, { end: false }); server.stderr.pipe(log, { end: false })
const closed = once(server, 'exit')
let serverExited = false
closed.then(() => { serverExited = true }, () => { serverExited = true })
const get = async (path) => {
  const response = await fetch(origin + path, { headers: fixture ? { Authorization: 'Bearer synthetic-session' } : {}, signal: AbortSignal.timeout(30000) })
  assert.equal(response.status, 200, `격리 서버 preflight: ${path}`)
  return response
}
let code = 1, ready = false, transportVerified = false, failure = null, preflight = null, nativeProof = null, owner = null
let filesystemWebpackCacheBytes = null
try {
  const until = Date.now() + 600000
  while (Date.now() < until) {
    if (serverExited || server.exitCode !== null || server.signalCode !== null) throw new Error('기존 전용 서버가 준비 전에 종료됐습니다. server.log를 확인합니다.')
    try {
      await Promise.race([get(fixture ? '/__ui-fixture/bootstrap' : '/mix'), closed.then(() => { throw new Error('전용 서버가 준비 중 종료됐습니다.') })])
      ready = true; break
    } catch {
      if (serverExited || server.signalCode !== null) throw new Error('전용 서버가 준비 중 종료됐습니다. server.log를 확인합니다.')
      await delay(500)
    }
  }
  assert.ok(ready, '전용 서버 준비 제한 시간을 넘겼습니다.')
  if (stage.name === 'api') {
    const warmups = []
    for (const path of ['/catalog', '/models', '/workloads', '/report', '/api/reference-data/current']) {
      const start = Date.now()
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(120000) })
      assert.ok((path === '/api/reference-data/current' ? [200, 404, 503] : [200]).includes(response.status), `API fixture 준비: ${path}`)
      await response.text()
      warmups.push({ path, status: response.status, ms: Date.now() - start })
    }
    wx('api-catalog-warmup.json', { warmups, phase: 'development-compile-before-browser-tests', testAssertionsChanged: false })
  }
  if (fixture) {
    const paths = ['/api/reference-data/current', ...(stage.name === 'server-demo'
      ? ['/enterprise/demo/decision-cases/assist/economics', '/enterprise/demo/services/support/operations']
      : stage.name === 'native' ? ['/enterprise/synthetic-server/screens/service']
      : stage.name === 'billing' ? ['/enterprise/synthetic-server/screens/billing'] : [])]
    const warmups = []
    for (const path of paths) {
      const start = Date.now()
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(120000) })
      assert.ok((path === '/api/reference-data/current' ? [200, 404, 503] : [200]).includes(response.status), `개발 fixture 준비: ${path}`)
      await response.text()
      warmups.push({ path, status: response.status, ms: Date.now() - start })
    }
    wx('development-warmup.json', { warmups, phase: 'development-compile-before-browser-tests', testAssertionsChanged: false })
  }
  if (['native', 'billing'].includes(stage.name)) {
    assert.ok(actualNext)
    const before = await (await get('/__ui-fixture/stats')).json()
    const scope = before.bootstrap.scenario.tca
    assert.equal(scope.dataMode, 'demo')
    assert.match(scope.organizationId, /^[a-f0-9-]{36}$/)
    assert.match(before.initialRunId, /^[a-f0-9-]{36}$/)
    const base = `/api/organizations/${scope.organizationId}/enterprise`
    const reads = []
    const prepareRead = async (path) => {
      const start = Date.now()
      const response = await fetch(origin + path, {
        headers: { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
        signal: AbortSignal.timeout(120000),
      })
      assert.equal(response.status, 200, `기존 고정 자료의 개발 컴파일 준비: ${path}`)
      assert.equal(response.headers.get('x-ui-test-transport'), 'actual-next-http-webpack')
      const value = await response.json()
      reads.push({ path, status: response.status, transport: response.headers.get('x-ui-test-transport'), ms: Date.now() - start })
      return value
    }
    const view = await prepareRead(`${base}/tca-evaluations/${before.initialRunId}?dataMode=demo`)
    assert.equal(view.runId, before.initialRunId)
    assert.equal(view.organizationId, scope.organizationId)
    assert.equal(view.access, 'available')
    const pin = view.document.inputManifest
    const fixed = await prepareRead(`${base}/tca-ledger-revisions/${pin.ledgerRevisionId}?${new URLSearchParams({ dataMode: 'demo', expectedLedgerHash: pin.ledgerHash })}`)
    assert.equal(fixed.revision.id, pin.ledgerRevisionId)
    assert.equal(fixed.revision.payloadHash, pin.ledgerHash)
    assert.equal(fixed.boundary.payloadHash, pin.boundaryHash)
    const current = await prepareRead(`${base}/tca-ledgers/${fixed.ledgerId}?dataMode=demo`)
    assert.equal(current.ledgerId, fixed.ledgerId)
    const after = await (await get('/__ui-fixture/stats')).json()
    assert.deepEqual(after.counts, before.counts, '준비 GET은 저장된 자료를 변경하지 않습니다.')
    wx('initial-ledger-read-warmup.json', {
      reads, initialRunId: view.runId, ledgerId: fixed.ledgerId,
      countsUnchanged: true, phase: 'development-compile-before-browser-tests',
      testAssertionsChanged: false, testTimeoutsChanged: false,
    })
  }
  if (fixture) {
    owner = JSON.parse(readFileSync(resolve(output, 'server-owner.json'), 'utf8'))
    assert.equal(owner.pid, server.pid, 'fixture 소유 PID는 직접 실행한 Node여야 합니다.')
    assert.equal(owner.ppid, process.pid, 'fixture는 현재 stage runner의 직접 자식이어야 합니다.')
    assert.equal(owner.tsconfigPath, env.TSX_TSCONFIG_PATH)
    assert.equal(owner.hostname, hostname)
    assert.equal(owner.origin, origin)
    assert.equal(owner.port, stage.port)
    const stats = await (await get('/__ui-fixture/stats')).json()
    assert.ok(stats.counts && stats.bootstrap, '실제 등록 DB의 stats/bootstrap 계약이 필요합니다.')
    if (['evidence', 'shares', 'exports'].includes(stage.name)) {
      assert.ok(stats.reviewTarget?.runId && stats.reviewTarget?.expectedFingerprint, '실제 고정 reviewTarget이 필요합니다.')
      assert.ok(typeof stats.dataDirectory === 'string', '파생 출력·공유의 실제 새 디스크 fixture가 필요합니다.')
    }
    preflight = { registeredDatabase: true, counts: stats.counts, durable: typeof stats.dataDirectory === 'string', dataDirectory: stats.dataDirectory ?? null }
    if (env.ENTERPRISE_UI_NEXT_HTTP === 'true') {
      const next = await (await get('/__ui-fixture/next-http-status')).json()
      assert.equal(next.enabled, true, 'actual Next 주입이 없으면 실행하지 않습니다.')
      assert.equal(next.hostname, hostname)
      assert.equal(next.origin, origin)
    }
  }
  wx('stage-start.json', { stage: stage.name, baselineSha256: plan.baselineSha256, port: stage.port, hostname, origin,
    serverPid: server.pid, serverParentPid: process.pid, owner, serverArgv: cli, expectedIds, selectedFile,
    stageExpectedIds: stage.expectedIds, requiredCount: 380, preflight, bundler, browserRoot, browserArtifactRoot,
    customerIntegration: 'held' })
  const browser = spawn(process.execPath, [require.resolve('@playwright/test/cli'), 'test',
    ...(selectedFile ? [`test/e2e/${selectedFile}`] : []), '--config', resolve(here, 'fixture-stage.config.ts')],
    { cwd: browserRoot, env: browserEnv, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] })
  code = (await once(browser, 'exit'))[0] ?? 1
  if (fixture && env.ENTERPRISE_UI_NEXT_HTTP === 'true') {
    nativeProof = await (await get('/__ui-fixture/next-http-status')).json()
    assert.ok(nativeProof.enabled && nativeProof.containerReads > 0 && nativeProof.databaseReads > 0 && nativeProof.actualNextRequests > 0,
      '실제 Next handler·동일 SQL·container 전송 증거가 부족합니다.')
    assert.equal(nativeProof.hostname, hostname)
    assert.equal(nativeProof.origin, origin)
  }
  transportVerified = true
} catch (error) {
  failure = error instanceof Error ? error.message : String(error)
  console.error(failure)
  code = code || 1
} finally {
  if (!serverExited && server.exitCode === null && server.signalCode === null) {
    if (fixture) server.stdin.end('shutdown\n')
    else server.kill('SIGTERM')
    const exited = await Promise.race([closed.then(() => true), delay(30000).then(() => false)])
    if (!exited) { server.kill('SIGKILL'); await closed; failure ??= '기존 서버의 정상 종료 증거가 부족합니다.'; code = code || 1 }
  }
  if (fixture && (server.exitCode !== 0 || server.signalCode !== null)) {
    failure ??= '전용 DB·journal을 보존하는 정상 종료가 확인되지 않았습니다.'
    code = code || 1
  }
  log.end()
  const shutdownPhases = fixture && stage.entry === 'enterprise-ui-export-server.ts'
    ? ['journal_written', 'next_closed', 'fixture_budget_closed', 'normal_exit'].map((phase) => {
      const path = resolve(env.ENTERPRISE_UI_OUTPUT_DIRECTORY, `server-shutdown-${phase}.json`)
      return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { phase, missing: true }
    }) : null
  if (shutdownPhases && shutdownPhases.some((row) => row.missing || row.pid !== server.pid || row.dataDirectory !== preflight?.dataDirectory)) {
    failure ??= '같은 DB의 종료 단계 증거가 부족합니다.'
    code = code || 1
  }
  if (stage.entry && plan.build.filesystemBuildCache === false) {
    const { enterpriseTestStorageBytes } = await import(pathToFileURL(resolve(root, 'test/support/enterprise-test-storage-budget.mjs')).href)
    filesystemWebpackCacheBytes = await enterpriseTestStorageBytes(resolve(root, env.NEXT_DIST_DIR, 'cache/webpack'))
    if (filesystemWebpackCacheBytes !== 0) {
      failure ??= '고정 workspace의 webpack 파일 캐시 비활성화가 유지되지 않았습니다.'
      code = code || 1
    }
  }
  wx('stage-proof.json', { stage: stage.name, hostname, origin, exitCode: code, ready, transportVerified,
    expectedIds, selectedFile, stageExpectedIds: stage.expectedIds, requiredCount: 380,
    preflight, nativeProof, bundler, browserRoot, browserArtifactRoot, filesystemWebpackCacheBytes, failure, serverExitCode: server.exitCode,
    serverSignalCode: server.signalCode, serverPid: server.pid, serverParentPid: process.pid, owner, shutdownPhases,
    existingPorts3192And3193: 'untouched', customerIntegration: 'held' })
}
process.exitCode = code
