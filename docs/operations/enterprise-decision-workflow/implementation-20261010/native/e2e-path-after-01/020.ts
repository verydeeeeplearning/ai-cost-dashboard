import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  out = resolve(enterpriseUiOutputRoot('output/enterprise-ui-v6v7/tca-lineage/browser-r1'))
async function control(request: APIRequestContext, body: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data: body })
  expect(r.status(), await r.text()).toBe(200)
}
async function get(request: APIRequestContext, id: string) {
  const r = await request.get(`${base}/tca-evaluations/${id}?dataMode=demo`, { headers })
  expect(r.status(), await r.text()).toBe(200)
  expect(r.headers()['cache-control']).toContain('no-store')
  return r.json() as Promise<TcaEvaluationView>
}
async function read(page: Page, id: string) {
  await page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' }).fill(id)
  await page.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }).click()
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
}
test('UX07 실제 Next: 임의 TC 고정 행·E02·초점·재방문·철회·read 마스킹', async ({
  page,
  request,
}) => {
  await mkdir(out, { recursive: true })
  const initial = await (await request.get('/__ui-fixture/stats', { headers })).json()
  const run = initial.initialRunId,
    original = await get(request, run)
  expect(original.document).not.toBeNull()
  const binding = original.document!.inputManifest.evidenceBindings[0]!
  expect(binding).toBeTruthy()
  const events: { method: string; path: string }[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/organizations/'))
      events.push({ method: r.method(), path: new URL(r.url()).pathname + new URL(r.url()).search })
  })
  await page.goto('/enterprise/synthetic-server/screens/economics')
  await read(page, run)
  const line = original.document!.result.rows.find(
    (x) => x.lineRevisionId === binding.lineRevisionId,
  )!
  const button = page.getByRole('button', { name: new RegExp(`금액 근거 · ${line.sourceLineKey}`) })
  await button.focus()
  await page.keyboard.press('Enter')
  let dialog = page.getByRole('dialog', { name: '비용 행 고정 근거' })
  await expect(dialog.getByRole('heading', { name: '비용 행 고정 근거', level: 3 })).toBeFocused()
  await expect(dialog).toContainText(line.lineRevisionId)
  await expect(dialog).toContainText(
    original.document!.inputManifest.costLineRevisions.find((p) => p.id === line.lineRevisionId)!
      .hash,
  )
  await expect(dialog).toContainText('포함 관계')
  await expect(dialog).toContainText('책임 역할')
  const sourceButton = dialog.getByRole('button', {
    name: `고정 원천 조회 · ${binding.evidence.id}`,
  })
  await sourceButton.click()
  await expect(dialog.getByRole('heading', { name: '선택한 고정 원천 상세' })).toBeFocused()
  await expect(dialog).toContainText('현재 read 확인')
  await page.screenshot({ path: resolve(out, 'fixed-source.png'), fullPage: true })
  await dialog.getByRole('button', { name: '비용 근거로 돌아가기' }).click()
  await expect(sourceButton).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(button).toBeFocused()
  await page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ }).click()
  await expect(page.getByRole('dialog', { name: '유효 결과당 비용 고정 근거' })).toContainText(
    'Goodput',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ })).toBeFocused()
  await page.getByRole('button', { name: /미배분 근거 ·/ }).click()
  await expect(page.getByRole('dialog', { name: '미배분 고정 근거' })).toContainText('배부 정책')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toHaveValue(run)
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  expect((await get(request, run)).document).toEqual(original.document)
  await page.goto('/enterprise/synthetic-server/screens/resources')
  await page.goBack()
  await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toHaveValue(run)
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  await control(request, { state: 'withdrawn' })
  const withdrawn = await get(request, run)
  expect(withdrawn.document).toEqual(original.document)
  expect(withdrawn.sourceWarnings.some((w) => w.state === 'withdrawn')).toBe(true)
  await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  dialog = page.getByRole('dialog', { name: '총비용 고정 근거' })
  await expect(dialog).toContainText('원천 상태 withdrawn')
  await dialog.getByRole('button', { name: `고정 원천 조회 · ${binding.evidence.id}` }).click()
  await expect(dialog).toContainText('새 채택 차단')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: resolve(out, 'withdrawn-mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.keyboard.press('Escape')
  await control(request, { permissions: { read: 'denied' } })
  const restricted = await get(request, run)
  expect(restricted.access).toBe('restricted')
  expect(restricted.document).toBeNull()
  expect(restricted.sourceWarnings).toEqual([])
  await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).not.toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('EVIDENCE_ACCESS_REVOKED')
  await expect(page.getByRole('dialog')).not.toContainText(line.sourceLineKey)
  await page.screenshot({ path: resolve(out, 'restricted-mobile.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toBeFocused()
  await control(request, { permissions: { read: 'allowed' } })
  const final = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(final.counts.tca).toBe(initial.counts.tca)
  expect(events.filter((e) => e.method !== 'GET')).toEqual([])
  expect(
    events.some(
      (e) => e.path.includes('/tca-ledger-revisions/') && e.path.includes('expectedLedgerHash='),
    ),
  ).toBe(true)
  expect(
    events.some((e) => e.path.includes('/evidence/') && e.path.includes('targetRevisionId=')),
  ).toBe(true)
  await writeFile(
    resolve(out, 'lineage-evidence.json'),
    JSON.stringify(
      {
        scope: 'actual Next API / test-only leaf assembly / synthetic memory DB',
        run,
        original,
        withdrawn,
        restricted,
        countsBefore: initial.counts,
        countsAfter: final.counts,
        events,
        dataDirectory: final.dataDirectory,
        canonicalMount: 'UNRUN',
        fullCsvParentMask: 'UNRUN',
      },
      null,
      2,
    ),
  )
})
