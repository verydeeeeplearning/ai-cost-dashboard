import { chromium } from 'playwright'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const id = process.argv[2]
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const compiledBuild = process.argv[3] ?? '2de93eb8-b9f2-40bc-8bcf-6a83978facf3'
assert.match(compiledBuild, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const output = resolve('output/pdf', 'presentation-' + randomUUID())
await mkdir(resolve('output/pdf'), { recursive: true })
await mkdir(output, { recursive: false })
const query = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const b = await chromium.launch({ executablePath: chromium.executablePath() }),
  p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.setDefaultTimeout(120000)
const rows = [],
  cases = [
    ['CS-A03', ['120USD', '525USD']],
    ['CS-H03', ['유효결과', '950']],
    ['CS-H05', ['SAMPLE_SCOPE_INCOMPLETE']],
    ['CS-I01', ['280000', '130000', '미확인']],
  ]
try {
  const before = await (await p.request.get(d.origin + '/__presentation/status?deep=1')).json()
  for (const [key, expected] of cases) {
    await p.emulateMedia({ media: 'screen' })
    await p.goto(d.origin + '/enterprise/presentation?' + query + '&presentationCase=' + key, {
      waitUntil: 'domcontentloaded',
    })
    await p.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
    await p.waitForLoadState('networkidle')
    await p.evaluate(() => document.fonts.ready)
    await p.evaluate(() => {
      window.__qaPrintEvents = 0
      window.addEventListener('beforeprint', () => window.__qaPrintEvents++)
    })
    await p.getByRole('button', { name: '인쇄', exact: true }).click()
    await p.waitForFunction(() => window.__qaPrintEvents > 0)
    const eventsAfterButton = await p.evaluate(() => window.__qaPrintEvents),
      screenText = await p.locator('main').innerText()
    await p.emulateMedia({ media: 'print' })
    const printText = await p.locator('main').innerText(),
      path = resolve(output, key + '.pdf')
    await p.pdf({ path, format: 'A4', printBackground: true, preferCSSPageSize: true })
    const bytes = await readFile(path)
    rows.push({
      key,
      path,
      expected,
      url: p.url(),
      eventsAfterButton,
      screenText,
      printText,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    })
    console.log('PRINT', key, bytes.length)
  }
  const after = await (await p.request.get(d.origin + '/__presentation/status?deep=1')).json()
  const changedTables = Object.keys(before.deepCounts)
    .filter((name) => before.deepCounts[name] !== after.deepCounts[name])
    .map((name) => ({ name, before: before.deepCounts[name], after: after.deepCounts[name] }))
  assert.ok(changedTables.every((r) => r.name === 'audit_events'))
  const proof = resolve(output, 'manifest.json')
  await writeFile(
    proof,
    JSON.stringify(
      {
        runtime: id,
        compiledBuild,
        rows,
        before,
        after,
        noWrites: changedTables.length === 0,
        changedTables,
        businessRowsUnchanged: true,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log(
    'PRINT_RESULT',
    JSON.stringify({
      output,
      proof,
      cases: rows.length,
      changedTables,
      businessRowsUnchanged: true,
    }),
  )
} finally {
  await p.close()
  await b.close()
}
