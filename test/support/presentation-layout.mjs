import { chromium } from 'playwright'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { assertEnterpriseTestStorageBudget } from './enterprise-test-storage-budget.mjs'
const id = process.argv[2]
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const qaId = randomUUID(),
  run = resolve('.data/enterprise-test-runs', qaId),
  out = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'layout-' + qaId,
  )
await assertEnterpriseTestStorageBudget(undefined, 256 * 1024 ** 2)
await mkdir(run, { recursive: false })
await mkdir(out, { recursive: false })
await writeFile(
  resolve(run, 'browser-owner.json'),
  JSON.stringify(
    { qaId, runtime: id, purpose: 'isolated browser profile; no real credentials' },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
const ctx = await chromium.launchPersistentContext(resolve(run, 'browser-profile'), {
  headless: true,
  executablePath: chromium.executablePath(),
  viewport: null,
  deviceScaleFactor: undefined,
  args: ['--window-size=1920,1080'],
})
const p = ctx.pages()[0] ?? (await ctx.newPage())
p.setDefaultTimeout(120000)
const query = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const home = d.origin + '/enterprise/presentation?' + query
const results = [],
  errors = []
const save = async (name) => {
  await writeFile(
    resolve(out, name + '.json'),
    JSON.stringify(
      {
        qaId,
        runtime: id,
        buildId: process.argv[3] ?? '87492310-2cca-4338-9bbe-3f008fae4c8f',
        browser: ctx.browser()?.version(),
        results,
        errors,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log('LAYOUT', name, results.length, errors.length)
}
const visit = async (key, suffix = '') => {
  await p.goto(home + '&presentationCase=' + key + suffix, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(
    ({ key, workspace }) => {
      const text = document.body.innerText
      if (text.includes('조회하지 못했습니다')) return true
      return workspace
        ? text.includes('고정 평가 검토') || text.includes('고정 평가 식별 근거')
        : document.querySelector('h1')?.textContent?.startsWith(key + ' · ')
    },
    { key, workspace: suffix.includes('workspace=1') },
  )
  await p.waitForLoadState('networkidle')
  const text = await p.locator('body').innerText()
  if (text.length < 300 || text.includes('조회하지 못했습니다'))
    errors.push({ key, kind: 'page_not_ready', url: p.url(), text })
}
const inspect = async (key, phase) => {
  const result = await p.evaluate(() => ({
    url: location.href,
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
    documentWidth: document.documentElement.scrollWidth,
    theme: document.documentElement.dataset.theme,
    background: getComputedStyle(document.body).backgroundColor,
    heading: document.querySelector('h1')?.textContent,
    overflowingControls: [...document.querySelectorAll('button,input,select,textarea')]
      .filter((e) => {
        const r = e.getBoundingClientRect()
        return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1)
      })
      .map((e) => e.textContent?.slice(0, 80) || e.closest('label')?.textContent?.slice(0, 80)),
    text: document.body.innerText,
  }))
  results.push({ key, phase, ...result })
  console.log(
    'LAYOUT_CASE',
    JSON.stringify({
      key,
      phase,
      width: result.width,
      dpr: result.dpr,
      documentWidth: result.documentWidth,
      overflowingControls: result.overflowingControls.length,
    }),
  )
  if (result.documentWidth > result.width + 1 || result.overflowingControls.length)
    errors.push({ key, phase, kind: 'horizontal_overflow', controls: result.overflowingControls })
}
const journeys = [
  ['CS-A01', '&edit=1'],
  ['CS-B01', '&edit=1'],
  ['CS-C06', '&edit=1'],
  ['CS-D03', '&edit=1'],
  ['CS-E04', '&edit=1'],
  ['CS-F04', '&edit=1'],
  ['CS-G03', '&edit=1'],
  ['CS-H02', '&edit=1'],
  ['CS-I06', '&edit=1'],
  ['CS-J01', '&workspace=1'],
  ['CS-J03', '&edit=1'],
  ['CS-J05', '&workspace=1'],
]
try {
  await p.goto('chrome://settings/appearance')
  await p.locator('select#zoomLevel').selectOption({ label: '200%' })
  for (const [key, suffix] of journeys) {
    await visit(key, suffix)
    await inspect(key, 'native-chrome-200')
    if ((await p.evaluate(() => devicePixelRatio)) !== 2)
      errors.push({ key, kind: 'actual_zoom_not_2' })
    if (key === 'CS-A01')
      await p.screenshot({ path: resolve(out, 'actual-200-A01.png'), fullPage: true })
  }
  await save('01-native-zoom')
  await p.goto('chrome://settings/appearance')
  await p.locator('select#zoomLevel').selectOption({ label: '100%' })
  for (const [width, height] of [
    [1920, 1080],
    [2560, 1440],
    [1440, 900],
    [1536, 864],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    for (const [key, suffix] of journeys) {
      await visit(key, suffix)
      await inspect(key, width + 'x' + height)
      if (width === 390 && key === 'CS-I06')
        await p.screenshot({ path: resolve(out, 'mobile-I06.png'), fullPage: true })
    }
    await save('size-' + width)
  }
  await p.setViewportSize({ width: 1440, height: 900 })
  await visit('CS-A01')
  const opener = p.getByRole('button', { name: /근거 상세 ·/ }).first()
  if (await opener.count()) {
    const label = await opener.innerText()
    await opener.click()
    await p.getByRole('dialog').waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('dialog').waitFor({ state: 'hidden' })
    results.push({
      phase: 'drawer-focus',
      label,
      restored: await opener.evaluate((e) => document.activeElement === e),
    })
    if (!(await opener.evaluate((e) => document.activeElement === e)))
      errors.push({ kind: 'drawer_focus_not_restored' })
  } else errors.push({ kind: 'drawer_opener_missing' })
  await save('final')
  console.log('LAYOUT_RESULT', JSON.stringify({ out, checks: results.length, errors }))
  process.exitCode = errors.length ? 1 : 0
} catch (error) {
  errors.push({ kind: 'execution_error', message: String(error) })
  await save('failed')
  throw error
} finally {
  await ctx.close()
}
