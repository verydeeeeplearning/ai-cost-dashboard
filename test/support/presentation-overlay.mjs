import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const id = process.argv[2]
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
)
const q = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const home = d.origin + '/enterprise/presentation?' + q
const b = await chromium.launch(),
  ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }),
  p = await ctx.newPage()
p.setDefaultTimeout(120000)
const rows = []
try {
  for (const key of ['CS-D05', 'CS-G01', 'CS-G03']) {
    await p.goto(home + '&presentationCase=' + key, { waitUntil: 'domcontentloaded' })
    await p.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
    const pending = p.waitForEvent('download')
    await p.getByRole('button', { name: 'CSV 다운로드', exact: true }).click()
    const download = await pending
    const path = resolve(
      'C:/Users/aquap/Desktop/AI Cost Dashboard/output/playwright/presentation-verification-20261016',
      'final09-' + key + '.csv',
    )
    await download.saveAs(path)
    const text = await p.locator('main').innerText()
    rows.push({
      key,
      url: p.url(),
      text,
      download: path,
      downloadError: await download.failure(),
      originMarkers: /시연|합성|mock|demo/i.test(text),
      sectionTitles: await p.getByRole('heading', { level: 2 }).allTextContents(),
    })
  }
  await p.goto(home + '&presentationCase=CS-G03&edit=1', { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() =>
    [...document.querySelectorAll('input')].some((e) => e.value === '1050000'),
  )
  await p.waitForLoadState('networkidle')
  const G03 = {
    url: p.url(),
    text: await p.locator('body').innerText(),
    values: await p.locator('input').evaluateAll((es) => es.map((e) => e.value)),
  }
  assert.ok(G03.text.includes('실적 원장의 새 개정'))
  await p.goto(home + '&presentationCase=CS-J01&workspace=1', { waitUntil: 'domcontentloaded' })
  await p.getByTestId('presentation-review-fingerprint').waitFor()
  await p.waitForLoadState('networkidle')
  const J01 = {
    url: p.url(),
    text: await p.locator('body').innerText(),
    fingerprint: await p.getByTestId('presentation-review-fingerprint').innerText(),
  }
  assert.ok(J01.text.includes('검토 결과: 선택'))
  assert.ok(!J01.text.includes('초안 입력'))
  const output = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'browser-final09-overlay.json',
  )
  await writeFile(
    output,
    JSON.stringify(
      { buildId: '8bbdff46-36c6-410b-a6c2-a92397643943', rows, reentry: { G03, J01 } },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log(
    'OVERLAY',
    JSON.stringify({
      output,
      cases: rows.map((r) => r.key),
      G03Restored: G03.values.includes('1050000'),
      J01Fingerprint: J01.fingerprint,
    }),
  )
} finally {
  await b.close()
}
