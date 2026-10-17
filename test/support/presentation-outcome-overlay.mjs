import { chromium } from 'playwright'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const runtime = process.argv[2],
  base = resolve('docs/operations/customer-presentation-scenarios/verification-20261016'),
  qaId = randomUUID()
assert.match(runtime ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(
    resolve('.data/enterprise-test-runs', runtime, 'presentation-runtime.json'),
    'utf8',
  ),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const previous = resolve(base, 'csv-readbacks-6b2bcfb0-353d-4fa1-a068-b437a1b76970'),
  output = resolve(base, 'csv-final-' + qaId)
await mkdir(output, { recursive: false })
const affected = []
for (const f of 'ABCDEFGHIJ')
  for (let n = 1; n <= 6; n++) {
    const key = 'CS-' + f + String(n).padStart(2, '0'),
      doc = JSON.parse(await readFile(resolve(previous, key + '.json'), 'utf8'))
    if (doc.sections.some((s) => s.value?.revision && s.value?.outcome)) affected.push(key)
  }
assert.deepEqual(
  affected,
  [1, 2, 3, 4, 5, 6].map((n) => 'CS-H0' + n),
)
for (const f of 'ABCDEFGHIJ')
  for (let n = 1; n <= 6; n++) {
    const key = 'CS-' + f + String(n).padStart(2, '0')
    if (affected.includes(key)) continue
    for (const ext of ['json', 'csv'])
      await copyFile(resolve(previous, key + '.' + ext), resolve(output, key + '.' + ext), 1)
  }
const query = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const headers = { Origin: d.origin, Authorization: 'Bearer synthetic-session' },
  b = await chromium.launch(),
  p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.setDefaultTimeout(120000)
const rows = [],
  hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
try {
  const before = await (await p.request.get(d.origin + '/__presentation/status?deep=1')).json()
  for (const key of affected) {
    const url = d.origin + '/api/enterprise/presentation?' + query + '&case=' + key
    const json = await p.request.get(url, { headers }),
      csv = await p.request.get(url + '&format=csv', { headers })
    assert.equal(json.status(), 200)
    assert.equal(csv.status(), 200)
    for (const [ext, r] of [
      ['json', json],
      ['csv', csv],
    ])
      await writeFile(resolve(output, key + '.' + ext), await r.body(), { flag: 'wx' })
    await p.goto(d.origin + '/enterprise/presentation?' + query + '&presentationCase=' + key, {
      waitUntil: 'domcontentloaded',
    })
    await p.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
    const wait = p.waitForEvent('download')
    await p.getByRole('button', { name: 'CSV 다운로드', exact: true }).click()
    const file = await wait
    const target = resolve(
      'C:/Users/aquap/Desktop/AI Cost Dashboard/output/playwright/presentation-verification-20261016',
      'final10-' + qaId + '-' + key + '.csv',
    )
    await file.saveAs(target)
    assert.equal(hash(await readFile(target)), hash(await csv.body()))
    const text = await p.locator('main').innerText(),
      document = await json.json(),
      values = document.sections.filter((s) => s.value?.outcome).map((s) => s.value.outcome)
    for (const v of values)
      assert.ok(text.includes(v.status === 'calculated' ? v.value : v.reasonCode))
    await p.setViewportSize({ width: 390, height: 844 })
    const layout = await p.evaluate(() => ({
      width: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
    }))
    assert.ok(layout.documentWidth <= layout.width + 1)
    if (key === 'CS-H03')
      await p.screenshot({ path: resolve(output, 'H03-mobile.png'), fullPage: true })
    rows.push({
      key,
      url: p.url(),
      text,
      download: target,
      downloadError: await file.failure(),
      originMarkers: /시연|합성|mock|demo/i.test(text),
      outcomes: values,
      layout,
      sectionTitles: await p.getByRole('heading', { level: 2 }).allTextContents(),
    })
    await p.setViewportSize({ width: 1920, height: 1080 })
    console.log('OUTCOME', key)
  }
  const after = await (await p.request.get(d.origin + '/__presentation/status?deep=1')).json()
  assert.deepEqual(before.deepCounts, after.deepCounts)
  const files = []
  for (const f of 'ABCDEFGHIJ')
    for (let n = 1; n <= 6; n++)
      for (const ext of ['json', 'csv']) {
        const key = 'CS-' + f + String(n).padStart(2, '0'),
          path = resolve(output, key + '.' + ext),
          bytes = await readFile(path)
        files.push({
          key,
          ext,
          path,
          sha256: hash(bytes),
          copiedUnchanged: !affected.includes(key),
        })
      }
  await writeFile(
    resolve(output, 'manifest.json'),
    JSON.stringify(
      {
        qaId,
        runtime,
        compiledBuild: '2de93eb8-b9f2-40bc-8bcf-6a83978facf3',
        previous,
        affected,
        files,
        before,
        after,
        noWrites: true,
        note: '결과 판정 projection 영향은 원시 API로 식별한 H6개입니다. 나머지54개는 최종기본CSV의 원문 바이트를 그대로 보존합니다.',
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  const proof = resolve(base, 'browser-final10-H-' + qaId + '.json')
  await writeFile(
    proof,
    JSON.stringify(
      {
        buildId: '2de93eb8-b9f2-40bc-8bcf-6a83978facf3',
        createdAt: new Date().toISOString(),
        rows,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log(
    'OUTCOME_RESULT',
    JSON.stringify({ output, proof, cases: 60, affected: rows.length, noWrites: true }),
  )
} finally {
  await b.close()
}
