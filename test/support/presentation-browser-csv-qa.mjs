import { chromium } from 'playwright'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [runId, buildId] = process.argv.slice(2)
for (const id of [runId, buildId])
  assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const descriptor = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
const owner = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', buildId, 'build-owner.json'), 'utf8'),
)
const result = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', buildId, 'build-result.json'), 'utf8'),
)
assert.equal(owner.root, resolve('.'))
assert.equal(result.code, 0)
assert.ok(owner.runtime.sessions.some((session) => session.runId === runId))
assert.equal(new URL(descriptor.origin).hostname, 'localhost')
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'browser-remediation-' + randomUUID(),
)
await mkdir(output, { recursive: false })
const query = new URLSearchParams({
  organizationId: descriptor.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: descriptor.sessionId,
  dataset: descriptor.datasetVersion,
})
const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
})
page.setDefaultTimeout(120000)
const rows = [],
  errors = []
page.on('pageerror', (error) => errors.push(error.message))
try {
  const before = await (
    await page.request.get(descriptor.origin + '/__presentation/status?deep=1')
  ).json()
  for (const family of 'ABCDEFGHIJ') {
    for (let number = 1; number <= 6; number++) {
      const key = `CS-${family}${String(number).padStart(2, '0')}`
      await page.goto(
        descriptor.origin + '/enterprise/presentation?' + query + '&presentationCase=' + key,
        { waitUntil: 'domcontentloaded' },
      )
      await page.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
      const button = page.getByRole('button', { name: 'CSV 다운로드', exact: true })
      await button.waitFor()
      const exported = page.waitForResponse((response) => {
        const url = new URL(response.url())
        return (
          url.pathname === '/api/enterprise/presentation' &&
          url.searchParams.get('case') === key &&
          url.searchParams.get('format') === 'csv'
        )
      })
      const downloaded = page.waitForEvent('download')
      await button.click()
      const [response, download] = await Promise.all([exported, downloaded])
      assert.equal(response.request().method(), 'POST')
      assert.equal(response.status(), 200)
      assert.equal(new URL(response.url()).searchParams.get('action'), 'export-csv')
      assert.equal(await download.failure(), null)
      const path = resolve(output, key + '.csv')
      await download.saveAs(path)
      const bytes = await readFile(path)
      assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf')
      assert.ok(bytes.toString('utf8').includes(key))
      const text = await page.locator('main').innerText()
      assert.ok(text.includes(key))
      if (number === 1)
        await page.screenshot({ path: resolve(output, key + '.png'), fullPage: true })
      rows.push({
        key,
        url: page.url(),
        download: path,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        method: response.request().method(),
        status: response.status(),
        screenText: text,
      })
      await writeFile(
        resolve(output, 'progress.json'),
        JSON.stringify({ runId, buildId, rows, errors, complete: false }, null, 2) + '\n',
      )
      console.log('BROWSER_CSV_POST', key, bytes.length)
    }
  }
  const after = await (
    await page.request.get(descriptor.origin + '/__presentation/status?deep=1')
  ).json()
  const changedTables = Object.keys(before.deepCounts).filter(
    (name) => before.deepCounts[name] !== after.deepCounts[name],
  )
  assert.ok(changedTables.every((name) => name === 'audit_events'))
  assert.ok(Number(after.deepCounts.audit_events) > Number(before.deepCounts.audit_events))
  assert.deepEqual(errors, [])
  const manifest = resolve(output, 'manifest.json')
  await writeFile(
    manifest,
    JSON.stringify(
      {
        runId,
        buildId,
        sourceTreeHash: owner.sourceTreeHash,
        environment:
          'local production build; real Chromium clicks and downloads; synthetic identity and owned DB',
        rows,
        errors,
        before,
        after,
        changedTables,
        businessRowsUnchanged: true,
        complete: true,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log('BROWSER_CSV_RESULT', JSON.stringify({ output, manifest, cases: rows.length }))
} finally {
  await page.close()
  await browser.close()
}
