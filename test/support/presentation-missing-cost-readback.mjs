import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const base = resolve('docs/operations/customer-presentation-scenarios/verification-20261016')
const source = resolve(base, process.argv[2] ?? '')
assert.ok(source.startsWith(base + '\\') || source.startsWith(base + '/'))
const previous = JSON.parse(await readFile(source, 'utf8'))
assert.equal(previous.saved.status, 201)
assert.equal(previous.compared.status, 201)
const value = previous.compared.body
const url = new URL(previous.directUrl)
assert.equal(url.hostname, 'localhost')
url.searchParams.set('followupComparison', value.id)
const browser = await chromium.launch(),
  page = await browser.newPage()
page.setDefaultTimeout(120000)
const proof = {
  source,
  runtime: previous.runId,
  compiledBuild: previous.compiledBuild,
  url: url.href,
  posts: [],
}
page.on('request', (r) => {
  if (r.method() === 'POST') proof.posts.push(r.url())
})
try {
  proof.before = await (await page.request.get(url.origin + '/__presentation/status?deep=1')).json()
  await page.goto(url.href, { waitUntil: 'domcontentloaded' })
  const field = page.getByLabel('월간 API 비용 가정', { exact: true })
  await field.waitFor()
  await page.waitForFunction(() =>
    document.querySelector('main')?.innerText.replace(/[\s,]/g, '').includes('550000'),
  )
  proof.amount = await field.inputValue()
  assert.equal(proof.amount, '550000')
  proof.text = await page.locator('main').innerText()
  proof.after = await (await page.request.get(url.origin + '/__presentation/status?deep=1')).json()
  assert.deepEqual(proof.before.deepCounts, proof.after.deepCounts)
  assert.equal(proof.posts.length, 0)
  proof.noWrites = true
  proof.success = true
} catch (error) {
  proof.success = false
  proof.error = String(error)
  throw error
} finally {
  const output = resolve(base, 'missing-cost-readback-' + randomUUID() + '.json')
  await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
  console.log('MISSING_COST_READBACK', JSON.stringify({ output, success: proof.success }))
  await browser.close()
}
