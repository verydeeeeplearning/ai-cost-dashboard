import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const runId = process.argv[2],
  compiledBuild = process.argv[3]
for (const value of [runId, compiledBuild])
  assert.match(value ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
assert.notEqual(runId, '2a37989d-1d87-47c4-bfc6-e010a7e48832')
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
const owner = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', compiledBuild, 'build-owner.json'), 'utf8'),
)
assert.equal(d.runId, runId)
assert.equal(new URL(d.origin).hostname, 'localhost')
assert.notEqual(d.bootstrap.organizationId, '00000000-0000-4000-8000-000000000201')
assert.ok(
  owner.runtime.sessions.some((s) => s.runId === runId && s.port === new URL(d.origin).port),
)
const b = await chromium.launch(),
  ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }),
  p = await ctx.newPage(),
  output = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'role-ui-' + randomUUID() + '.json',
  ),
  proof = { runId, compiledBuild, environment: '대역 신원·실제 Next/API·독립 QA 디스크DB', output }
p.setDefaultTimeout(120000)
p.on('dialog', async (dialog) => dialog.accept())
const control = async (role) => {
  const r = await ctx.request.post(d.origin + '/__presentation/role', {
    headers: { Origin: d.origin, 'x-presentation-run': runId, 'x-presentation-role': role },
  })
  assert.equal(r.status(), 200, '소유 QA 역할 제어 경로가 준비돼 있어야 합니다.')
  return r.json()
}
const status = async () => {
  const r = await ctx.request.get(d.origin + '/__presentation/status?deep=1')
  assert.equal(r.status(), 200)
  return r.json()
}
const home =
  d.origin +
  '/enterprise/presentation?' +
  new URLSearchParams({
    organizationId: d.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: d.sessionId,
    dataset: d.datasetVersion,
    presentationCase: 'CS-H02',
  })
const measurementPost =
  (suffix = '') =>
  (r) =>
    r.request().method() === 'POST' &&
    new URL(r.url()).pathname.endsWith(
      suffix ? '/measurement-imports/' + suffix : '/measurement-imports',
    )
let changedRole = false,
  failure = null
try {
  proof.original = await control('restore')
  assert.ok(Array.isArray(proof.original.secondaryRoles))
  await p.goto(home + '&edit=1', { waitUntil: 'domcontentloaded' })
  const quality = p.getByLabel('품질 통과 건수', { exact: true }).first(),
    eligible = p.getByLabel('평가 대상 건수', { exact: true }).first(),
    preview = p.getByRole('button', { name: '서버 실적 미리보기 저장', exact: true })
  await quality.waitFor()
  await p.waitForLoadState('networkidle')
  const initial = Number(await quality.inputValue()),
    population = Number(await eligible.inputValue())
  assert.ok(Number.isInteger(initial) && initial + 1 <= population)
  proof.input = { initial, requested: initial + 1, eligible: population }
  await quality.fill(String(initial + 1))
  changedRole = true
  proof.viewer = await control('viewer')
  assert.ok(proof.viewer.actor.memberships.some((m) => m.roles.includes('viewer')))
  assert.deepEqual(proof.viewer.secondaryRoles, ['viewer'])
  assert.notEqual(proof.original.actor.userId, proof.viewer.actor.userId)
  proof.beforeDenied = await status()
  const reader = await ctx.newPage()
  reader.setDefaultTimeout(120000)
  await reader.goto(home, { waitUntil: 'domcontentloaded' })
  await reader.getByText('조회하지 못했습니다 (403).', { exact: false }).waitFor()
  proof.viewerReadText = await reader.locator('main').innerText()
  console.log('ROLE_STEP', 'viewer-detail-forbidden-visible')
  proof.viewerReadScope =
    'viewer에는 measurement.read가 없어 H02 원문 조회는 기존 정책대로 403입니다.'
  const basicPath =
    '/api/organizations/' +
    d.bootstrap.organizationId +
    '/enterprise/services/' +
    d.bootstrap.serviceId +
    '?dataMode=demo'
  const basic = await ctx.request.get(d.origin + basicPath)
  proof.allowedServiceRead = { status: basic.status(), body: await basic.json() }
  assert.equal(basic.status(), 200)
  console.log('ROLE_STEP', 'viewer-service-read-200')
  proof.viewerFormScope =
    '이전에 허용된 작성 화면이 남아 있어도 현재 viewer 신원으로 저장을 거부해야 합니다.'
  await reader.close()
  console.log('ROLE_STEP', 'stale-form-submit-start')
  const deniedPromise = p.waitForResponse(measurementPost())
  await preview.click()
  const denied = await deniedPromise
  proof.denied = { status: denied.status(), url: denied.url(), body: await denied.json() }
  assert.equal(denied.status(), 403)
  console.log('ROLE_STEP', 'stale-form-submit-403')
  proof.afterMeasurementDenied = await status()
  const apiInputSource =
    'docs/operations/customer-presentation-scenarios/verification-20261016/edge-journeys-e275a8d2-adf0-4cbc-b524-48687486c410.json'
  const inputProof = JSON.parse(await readFile(apiInputSource, 'utf8'))
  const editQuery = new URLSearchParams({
    organizationId: d.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: d.sessionId,
    dataset: d.datasetVersion,
    case: 'CS-A03',
    action: 'api-edit',
  })
  const apiDenied = await ctx.request.post(d.origin + '/api/enterprise/presentation?' + editQuery, {
    headers: {
      Origin: d.origin,
      Authorization: 'Bearer synthetic-session',
      'Idempotency-Key': randomUUID(),
    },
    data: inputProof.lostAck.requests[0].body,
  })
  proof.apiDenied = {
    status: apiDenied.status(),
    body: await apiDenied.json(),
    inputSource: apiInputSource,
  }
  assert.equal(apiDenied.status(), 403)
  console.log('ROLE_STEP', 'api-submit-403')
  proof.viewerErrorText = await p.locator('main').innerText()
  proof.afterDenied = await status()
  assert.deepEqual(proof.afterMeasurementDenied.deepCounts, proof.afterDenied.deepCounts)
  proof.apiDeniedNoWrites = true
  proof.deniedChangedTables = Object.keys(proof.beforeDenied.deepCounts)
    .filter((name) => proof.beforeDenied.deepCounts[name] !== proof.afterDenied.deepCounts[name])
    .map((name) => ({
      name,
      before: proof.beforeDenied.deepCounts[name],
      after: proof.afterDenied.deepCounts[name],
    }))
  assert.deepEqual(proof.deniedChangedTables, [
    {
      name: 'idempotency_keys',
      before: proof.beforeDenied.deepCounts.idempotency_keys,
      after: String(Number(proof.beforeDenied.deepCounts.idempotency_keys) + 1),
    },
  ])
  proof.deniedNoWrites = false
  proof.deniedBusinessRowsUnchanged = true
  proof.deniedAuditUnchanged = true
  proof.deniedInfrastructureNote =
    '정상 measurement POST의 거부 응답도 기존 멱등 처리에 1개 저장됩니다. BFF의 사전 거부는 전체 행수가 불변입니다. 업무·감사 행수 불변과 전체 무쓰기를 구분합니다.'
  proof.restored = await control('restore')
  changedRole = false
  assert.deepEqual(proof.restored.actor, proof.original.actor)
  assert.deepEqual(proof.restored.secondaryRoles, proof.original.secondaryRoles)
  console.log('ROLE_STEP', 'original-identity-and-roles-restored')
  await p.goto(home + '&edit=1', { waitUntil: 'domcontentloaded' })
  await quality.waitFor()
  await p.waitForLoadState('networkidle')
  assert.equal(Number(await quality.inputValue()), initial)
  await quality.fill(String(initial + 1))
  const createdPromise = p.waitForResponse(measurementPost())
  await preview.click()
  const created = await createdPromise
  proof.created = { status: created.status(), body: await created.json() }
  assert.equal(created.status(), 201)
  console.log('ROLE_STEP', 'writer-preview-201')
  const validationPromise = p.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/validate'),
  )
  await p.getByRole('button', { name: '서버 실적 검증', exact: true }).click()
  const validation = await validationPromise
  proof.validation = { status: validation.status(), body: await validation.json() }
  assert.equal(validation.status(), 200)
  console.log('ROLE_STEP', 'writer-validation-200')
  await p.getByRole('button', { name: '서버 실적 정정 확인', exact: true }).click()
  const confirmationPromise = p.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/confirm'),
  )
  await p.getByRole('button', { name: '실적 확정 저장', exact: true }).click()
  const confirmation = await confirmationPromise
  proof.confirmation = { status: confirmation.status(), body: await confirmation.json() }
  assert.equal(confirmation.status(), 201)
  console.log('ROLE_STEP', 'writer-confirmation-201')
  await p.waitForLoadState('networkidle')
  await p.reload({ waitUntil: 'domcontentloaded' })
  await quality.waitFor()
  await p.waitForLoadState('networkidle')
  proof.restoredQuality = Number(await quality.inputValue())
  assert.equal(proof.restoredQuality, initial + 1)
  proof.writerText = await p.locator('main').innerText()
  proof.success = true
} catch (error) {
  failure = error
  proof.success = false
  proof.error = String(error)
  proof.errorText = await p
    .locator('body')
    .innerText()
    .catch(() => '')
} finally {
  if (changedRole) {
    try {
      proof.finalRestore = await control('restore')
    } catch (error) {
      proof.restoreError = String(error)
      failure ??= error
      proof.success = false
    }
  }
  proof.final = await status().catch(() => null)
  await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
  await ctx.close()
  await b.close()
}
console.log('ROLE_UI', JSON.stringify({ output, success: proof.success }))
if (failure) throw failure
