import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const id = process.argv[2]
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const compiledBuild = process.argv[3] ?? '2de93eb8-b9f2-40bc-8bcf-6a83978facf3'
assert.match(compiledBuild, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const q = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const home = d.origin + '/enterprise/presentation?' + q,
  b = await chromium.launch(),
  ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }),
  p = await ctx.newPage()
p.setDefaultTimeout(120000)
const stats = async () => {
  const r = await p.request.get(d.origin + '/__presentation/status?deep=1')
  assert.equal(r.status(), 200)
  return r.json()
}
const result = {
  runtime: id,
  compiledBuild,
  lateCase: null,
  lostAck: null,
}
try {
  let deliver, oldResponse, oldStatus, delivery
  const gate = new Promise((r) => (deliver = r)),
    before = await stats()
  let ready
  const nativeReady = new Promise((r) => (ready = r))
  await p.route('**/api/enterprise/presentation?**', async (route) => {
    const url = new URL(route.request().url())
    if (
      route.request().method() === 'GET' &&
      url.searchParams.get('case') === 'CS-A01' &&
      !url.searchParams.has('format')
    ) {
      oldResponse = await route.fetch()
      oldStatus = oldResponse.status()
      assert.equal(oldStatus, 200)
      ready()
      await gate
      try {
        await route.fulfill({ response: oldResponse })
        delivery = '이전 페이지의 실제 응답 전달'
      } catch (error) {
        delivery = '탐색으로 취소된 이전 요청: ' + String(error)
      }
    } else await route.continue()
  })
  await p.goto(home + '&presentationCase=CS-A01', { waitUntil: 'domcontentloaded' })
  await nativeReady
  await p.goto(home + '&presentationCase=CS-B01', { waitUntil: 'domcontentloaded' })
  await p.getByRole('heading', { level: 1, name: /^CS-B01 ·/ }).waitFor()
  const selected = await p.locator('main').innerText()
  deliver()
  await p.waitForLoadState('networkidle')
  const afterText = await p.locator('main').innerText()
  assert.equal(afterText, selected)
  assert.ok(p.url().includes('presentationCase=CS-B01'))
  const after = await stats()
  assert.deepEqual(before.deepCounts, after.deepCounts)
  await p.unrouteAll({ behavior: 'wait' })
  result.lateCase = { oldStatus, delivery, url: p.url(), selected, afterText, noWrites: true }
  let committed = null,
    commitCounts = null
  const requests = []
  await p.route('**/api/enterprise/presentation?**', async (route) => {
    const request = route.request(),
      url = new URL(request.url())
    if (
      request.method() === 'POST' &&
      url.searchParams.get('action') === 'api-edit' &&
      url.searchParams.get('case') === 'CS-A03'
    ) {
      requests.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
      if (requests.length === 1) {
        const response = await route.fetch()
        assert.equal(response.status(), 201)
        committed = await response.json()
        commitCounts = (await stats()).deepCounts
        await route.abort('failed')
        return
      }
    }
    await route.continue()
  })
  await p.goto(home + '&presentationCase=CS-A03&edit=1', { waitUntil: 'domcontentloaded' })
  const input = p.getByLabel('변경 요청당 입력 토큰', { exact: true }),
    save = p.getByRole('button', { name: '변경 조건을 새 비교로 저장', exact: true })
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find(
      (e) => e.textContent === '변경 조건을 새 비교로 저장',
    )
    return b && !b.disabled
  })
  await input.fill('42000')
  await save.click()
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find(
      (e) => e.textContent === '변경 조건을 새 비교로 저장',
    )
    return b && !b.disabled
  })
  assert.ok(committed)
  assert.equal(await input.inputValue(), '42000')
  const failureText = await p.locator('body').innerText()
  const recovery =
    requests.length === 1 ? '명시적 같은 입력 재시도' : '기존 클라이언트의 자동 재시도'
  if (requests.length === 1) await save.click()
  await p.getByText('705 USD', { exact: false }).first().waitFor()
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find(
      (e) => e.textContent === '변경 조건을 새 비교로 저장',
    )
    return b && !b.disabled
  })
  assert.equal(requests.length, 2)
  assert.equal(requests[0].key, requests[1].key)
  assert.deepEqual(requests[0].body, requests[1].body)
  const replayCounts = (await stats()).deepCounts
  assert.deepEqual(replayCounts, commitCounts)
  await p.reload({ waitUntil: 'domcontentloaded' })
  await p.getByText('705 USD', { exact: false }).first().waitFor()
  assert.equal(await input.inputValue(), '42000')
  result.lostAck = {
    requests,
    committed,
    failureText,
    recovery,
    commitCounts,
    replayCounts,
    oneIntentOneWrite: true,
    url: p.url(),
    restoredText: await p.locator('body').innerText(),
    expected: {
      baseline: '120 USD',
      comparison: '705 USD',
      formula: '5000×(42000×3+1000×15)/1000000',
    },
    note: '실제 서버201을 받은 뒤 클라이언트 응답만 끊었습니다. 결과 캐시를 UI 응답으로 주입하지 않았습니다.',
  }
  const output = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'edge-journeys-' + randomUUID() + '.json',
  )
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(
    'EDGE_JOURNEYS',
    JSON.stringify({
      output,
      lateCase: true,
      lostAck: true,
      key: requests[0].key,
      caseId: committed.caseId,
      evaluationRunId: committed.evaluationRunId,
    }),
  )
} finally {
  await ctx.close()
  await b.close()
}
