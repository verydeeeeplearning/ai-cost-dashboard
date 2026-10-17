import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const runId = process.argv[2],
  compiledBuild = process.argv[3]
for (const value of [runId, compiledBuild])
  assert.match(value ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'print-edit-link-' + randomUUID() + '.json',
)
const b = await chromium.launch({ executablePath: chromium.executablePath() }),
  ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
  p = await ctx.newPage(),
  posts = [],
  proof = { runId, compiledBuild, output, posts }
p.setDefaultTimeout(120000)
p.on('dialog', async (dialog) => dialog.accept())
p.on('request', (r) => {
  if (r.method() === 'POST' && r.url().includes('/api/enterprise/presentation?'))
    posts.push({ url: r.url(), body: r.postDataJSON() })
})
const status = async () => {
  const r = await p.request.get(d.origin + '/__presentation/status?deep=1')
  assert.equal(r.status(), 200)
  return r.json()
}
try {
  proof.before = await status()
  const query = new URLSearchParams({
    organizationId: d.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: d.sessionId,
    dataset: d.datasetVersion,
    presentationCase: 'CS-A03',
    edit: '1',
  })
  await p.goto(d.origin + '/enterprise/presentation?' + query, { waitUntil: 'domcontentloaded' })
  const input = p.getByLabel('변경 요청당 입력 토큰', { exact: true })
  await input.waitFor()
  await p.waitForLoadState('networkidle')
  proof.originalValue = await input.inputValue()
  await input.fill('43000')
  const link = p.getByRole('link', { name: '기준 사례 인쇄 화면', exact: true })
  proof.editUrl = p.url()
  proof.fixedPrintLinkCount = await link.count()
  assert.equal(proof.fixedPrintLinkCount, 1)
  const popupPromise = ctx.waitForEvent('page')
  await link.click()
  const popup = await popupPromise
  popup.setDefaultTimeout(120000)
  await popup.getByRole('heading', { level: 1, name: /^CS-A03 ·/ }).waitFor()
  await popup.waitForLoadState('networkidle')
  const target = new URL(popup.url())
  assert.equal(target.origin, d.origin)
  assert.equal(target.searchParams.get('presentationCase'), 'CS-A03')
  assert.notEqual(target.searchParams.get('edit'), '1')
  assert.equal(await input.inputValue(), '43000')
  assert.equal(await popup.getByLabel('변경 요청당 입력 토큰', { exact: true }).count(), 0)
  proof.fixedUrl = popup.url()
  proof.fixedText = await popup.locator('main').innerText()
  const text = proof.fixedText.replace(/[\s,]/g, '')
  assert.ok(text.includes('120USD') && text.includes('525USD'))
  await popup.evaluate(() => {
    window.__qaPrintEvents = 0
    window.addEventListener('beforeprint', () => window.__qaPrintEvents++)
  })
  await popup.getByRole('button', { name: '인쇄', exact: true }).click()
  await popup.waitForFunction(() => window.__qaPrintEvents > 0)
  proof.printEvents = await popup.evaluate(() => window.__qaPrintEvents)
  proof.unsavedValueAfterPrint = await input.inputValue()
  assert.equal(proof.unsavedValueAfterPrint, '43000')
  await popup.close()
  await p.reload({ waitUntil: 'domcontentloaded' })
  await input.waitFor()
  await p.waitForLoadState('networkidle')
  proof.reloadedValue = await input.inputValue()
  assert.equal(proof.reloadedValue, proof.originalValue)
  proof.after = await status()
  proof.changedTables = Object.keys(proof.before.deepCounts)
    .filter((name) => proof.before.deepCounts[name] !== proof.after.deepCounts[name])
    .map((name) => ({
      name,
      before: proof.before.deepCounts[name],
      after: proof.after.deepCounts[name],
    }))
  assert.ok(proof.changedTables.every((r) => r.name === 'audit_events'))
  assert.equal(posts.length, 0)
  proof.success = true
  proof.businessRowsUnchanged = true
  await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
  console.log(
    'PRINT_EDIT_LINK',
    JSON.stringify({ output, success: true, changedTables: proof.changedTables }),
  )
} catch (error) {
  proof.success = false
  proof.error = String(error)
  proof.visibleText = await p
    .locator('body')
    .innerText()
    .catch(() => '')
  proof.after = await status().catch(() => null)
  await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
  console.log('PRINT_EDIT_LINK', JSON.stringify({ output, success: false, error: String(error) }))
  throw error
} finally {
  await ctx.close()
  await b.close()
}
