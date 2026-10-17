import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const [runId, compiledBuild] = process.argv.slice(2)
for (const value of [runId, compiledBuild])
  assert.match(value ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'missing-cost-ui-' + randomUUID() + '.json',
)
const b = await chromium.launch(),
  ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }),
  p = await ctx.newPage()
p.setDefaultTimeout(120000)
p.on('dialog', async (x) => x.accept())
const proof = { runId, compiledBuild, output, requested: '550000', posts: [] }
p.on('request', (r) => {
  if (r.method() === 'POST' && r.url().startsWith(d.origin + '/api/'))
    proof.posts.push({ url: r.url(), body: r.postDataJSON(), key: r.headers()['idempotency-key'] })
})
const home =
  d.origin +
  '/enterprise/presentation?' +
  new URLSearchParams({
    organizationId: d.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: d.sessionId,
    dataset: d.datasetVersion,
    presentationCase: 'CS-G04',
  })
const native = '/api/organizations/' + d.bootstrap.organizationId + '/enterprise'
const get = async (path) => {
  const r = await ctx.request.get(d.origin + path)
  assert.equal(r.status(), 200)
  return r.json()
}
try {
  const detailQuery = new URLSearchParams(new URL(home).search)
  detailQuery.delete('presentationCase')
  detailQuery.set('case', 'CS-G04')
  const detail = await get('/api/enterprise/presentation?' + detailQuery)
  const originalId = detail.sections[0].value.document.id
  const fixedPath =
    native +
    '/decision-cases/' +
    detail.editing.target.entityId +
    '/followup-comparisons/' +
    originalId +
    '?dataMode=demo'
  proof.original = await get(fixedPath)
  const originalDocument = proof.original.data?.document ?? proof.original.document
  assert.equal(originalDocument.selection.actualCostLedgerRevisionId, null)
  await p.goto(home + '&edit=1', { waitUntil: 'domcontentloaded' })
  const amount = p.getByLabel('월간 API 비용 가정', { exact: true })
  await amount.waitFor()
  await p.waitForLoadState('networkidle')
  proof.initialValue = await amount.inputValue()
  assert.equal(proof.initialValue, '')
  await amount.fill(proof.requested)
  const savedPromise = p.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/tca-ledgers'),
  )
  await p.getByRole('button', { name: '비용 가정 원장 개정 저장', exact: true }).click()
  const saved = await savedPromise
  proof.saved = { status: saved.status(), body: await saved.json() }
  assert.equal(saved.status(), 201)
  const ledger = proof.saved.body.data ?? proof.saved.body
  assert.equal(ledger.revision.lines[0].originalAmount.value.amount, proof.requested)
  assert.equal(ledger.revision.lines[0].cashDate, null)
  proof.afterSaveUrl = p.url()
  const button = p.getByRole('button', { name: '현재 원가·실적으로 새 비교 고정', exact: true })
  await p.waitForLoadState('networkidle')
  const comparedPromise = p.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      new URL(r.url()).pathname.endsWith('/followup-comparisons'),
  )
  await button.click()
  const compared = await comparedPromise
  proof.compared = { status: compared.status(), body: await compared.json() }
  assert.equal(compared.status(), 201)
  const comparison = proof.compared.body.data ?? proof.compared.body
  assert.equal(comparison.selection.actualCostLedgerRevisionId, ledger.revision.id)
  assert.equal(comparison.selection.actualOutcomeDatasetRevisionId, null)
  assert.equal(comparison.selection.parentComparisonId, originalDocument.id)
  assert.equal(comparison.result.cost.status, 'calculated')
  assert.equal(comparison.result.cost.planned, '600000')
  assert.equal(comparison.result.cost.actual, proof.requested)
  assert.equal(comparison.result.cost.delta, (BigInt(proof.requested) - 600000n).toString())
  assert.equal(comparison.result.outcome.status, 'unknown')
  await p.waitForURL((url) => url.searchParams.get('followupComparison') === comparison.id)
  await p.waitForFunction(() =>
    document.querySelector('main')?.innerText.replace(/[\s,]/g, '').includes('550000'),
  )
  proof.directUrl = p.url()
  proof.screenText = await p.locator('main').innerText()
  assert.ok(proof.screenText.replace(/[\s,]/g, '').includes('550000'))
  const clean = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    next = await clean.newPage()
  next.setDefaultTimeout(120000)
  await next.goto(proof.directUrl, { waitUntil: 'domcontentloaded' })
  const restored = next.getByLabel('월간 API 비용 가정', { exact: true })
  await restored.waitFor()
  await next.waitForLoadState('networkidle')
  proof.newContextAmount = await restored.inputValue()
  assert.equal(proof.newContextAmount, proof.requested)
  proof.newContextText = await next.locator('main').innerText()
  await clean.close()
  proof.originalAfter = await get(fixedPath)
  assert.deepEqual(
    proof.originalAfter.data?.document ?? proof.originalAfter.document,
    originalDocument,
  )
  proof.oldComparisonUnchanged = true
  proof.success = true
} catch (error) {
  proof.success = false
  proof.error = String(error)
  proof.visibleText = await p
    .locator('body')
    .innerText()
    .catch(() => '')
  throw error
} finally {
  await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
  console.log(
    'MISSING_COST_RESULT',
    JSON.stringify({ output, success: proof.success, error: proof.error }),
  )
  await ctx.close()
  await b.close()
}
