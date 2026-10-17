# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\fixed-tca-lineage.spec.ts >> UX07 실제 Next: 임의 TC 고정 행·E02·초점·재방문·철회·read 마스킹
- Location: test\e2e\enterprise-ui-v6v7\fixed-tca-lineage.spec.ts:25:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  5   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  6   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  7   |   out = resolve(
  8   |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/tca-lineage/browser-r1',
  9   |   )
  10  | async function control(request: APIRequestContext, body: unknown) {
  11  |   const r = await request.post('/__ui-fixture/control', { headers, data: body })
  12  |   expect(r.status(), await r.text()).toBe(200)
  13  | }
  14  | async function get(request: APIRequestContext, id: string) {
  15  |   const r = await request.get(`${base}/tca-evaluations/${id}?dataMode=demo`, { headers })
  16  |   expect(r.status(), await r.text()).toBe(200)
  17  |   expect(r.headers()['cache-control']).toContain('no-store')
  18  |   return r.json() as Promise<TcaEvaluationView>
  19  | }
  20  | async function read(page: Page, id: string) {
  21  |   await page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' }).fill(id)
  22  |   await page.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }).click()
  23  |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  24  | }
  25  | test('UX07 실제 Next: 임의 TC 고정 행·E02·초점·재방문·철회·read 마스킹', async ({
  26  |   page,
  27  |   request,
  28  | }) => {
  29  |   await mkdir(out, { recursive: true })
> 30  |   const initial = await (await request.get('/__ui-fixture/stats', { headers })).json()
      |                   ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  31  |   const run = initial.initialRunId,
  32  |     original = await get(request, run)
  33  |   expect(original.document).not.toBeNull()
  34  |   const binding = original.document!.inputManifest.evidenceBindings[0]!
  35  |   expect(binding).toBeTruthy()
  36  |   const events: { method: string; path: string }[] = []
  37  |   page.on('request', (r) => {
  38  |     if (r.url().includes('/api/organizations/'))
  39  |       events.push({ method: r.method(), path: new URL(r.url()).pathname + new URL(r.url()).search })
  40  |   })
  41  |   await page.goto('/enterprise/synthetic-server/screens/economics')
  42  |   await read(page, run)
  43  |   const line = original.document!.result.rows.find(
  44  |     (x) => x.lineRevisionId === binding.lineRevisionId,
  45  |   )!
  46  |   const button = page.getByRole('button', { name: new RegExp(`금액 근거 · ${line.sourceLineKey}`) })
  47  |   await button.focus()
  48  |   await page.keyboard.press('Enter')
  49  |   let dialog = page.getByRole('dialog', { name: '비용 행 고정 근거' })
  50  |   await expect(dialog.getByRole('heading', { name: '비용 행 고정 근거', level: 3 })).toBeFocused()
  51  |   await expect(dialog).toContainText(line.lineRevisionId)
  52  |   await expect(dialog).toContainText(
  53  |     original.document!.inputManifest.costLineRevisions.find((p) => p.id === line.lineRevisionId)!
  54  |       .hash,
  55  |   )
  56  |   await expect(dialog).toContainText('포함 관계')
  57  |   await expect(dialog).toContainText('책임 역할')
  58  |   const sourceButton = dialog.getByRole('button', {
  59  |     name: `고정 원천 조회 · ${binding.evidence.id}`,
  60  |   })
  61  |   await sourceButton.click()
  62  |   await expect(dialog.getByRole('heading', { name: '선택한 고정 원천 상세' })).toBeFocused()
  63  |   await expect(dialog).toContainText('현재 read 확인')
  64  |   await page.screenshot({ path: resolve(out, 'fixed-source.png'), fullPage: true })
  65  |   await dialog.getByRole('button', { name: '비용 근거로 돌아가기' }).click()
  66  |   await expect(sourceButton).toBeFocused()
  67  |   await page.keyboard.press('Escape')
  68  |   await expect(dialog).not.toBeVisible()
  69  |   await expect(button).toBeFocused()
  70  |   await page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ }).click()
  71  |   await expect(page.getByRole('dialog', { name: '유효 결과당 비용 고정 근거' })).toContainText(
  72  |     'Goodput',
  73  |   )
  74  |   await page.keyboard.press('Escape')
  75  |   await expect(page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ })).toBeFocused()
  76  |   await page.getByRole('button', { name: /미배분 근거 ·/ }).click()
  77  |   await expect(page.getByRole('dialog', { name: '미배분 고정 근거' })).toContainText('배부 정책')
  78  |   await page.keyboard.press('Escape')
  79  |   await page.reload()
  80  |   await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toHaveValue(run)
  81  |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  82  |   expect((await get(request, run)).document).toEqual(original.document)
  83  |   await page.goto('/enterprise/synthetic-server/screens/resources')
  84  |   await page.goBack()
  85  |   await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toHaveValue(run)
  86  |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  87  |   await control(request, { state: 'withdrawn' })
  88  |   const withdrawn = await get(request, run)
  89  |   expect(withdrawn.document).toEqual(original.document)
  90  |   expect(withdrawn.sourceWarnings.some((w) => w.state === 'withdrawn')).toBe(true)
  91  |   await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  92  |   dialog = page.getByRole('dialog', { name: '총비용 고정 근거' })
  93  |   await expect(dialog).toContainText('원천 상태 withdrawn')
  94  |   await dialog.getByRole('button', { name: `고정 원천 조회 · ${binding.evidence.id}` }).click()
  95  |   await expect(dialog).toContainText('새 채택 차단')
  96  |   await page.setViewportSize({ width: 390, height: 844 })
  97  |   await page.screenshot({ path: resolve(out, 'withdrawn-mobile.png'), fullPage: true })
  98  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
  99  |     true,
  100 |   )
  101 |   await page.keyboard.press('Escape')
  102 |   await control(request, { permissions: { read: 'denied' } })
  103 |   const restricted = await get(request, run)
  104 |   expect(restricted.access).toBe('restricted')
  105 |   expect(restricted.document).toBeNull()
  106 |   expect(restricted.sourceWarnings).toEqual([])
  107 |   await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  108 |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).not.toBeVisible()
  109 |   await expect(page.getByRole('dialog')).toContainText('EVIDENCE_ACCESS_REVOKED')
  110 |   await expect(page.getByRole('dialog')).not.toContainText(line.sourceLineKey)
  111 |   await page.screenshot({ path: resolve(out, 'restricted-mobile.png'), fullPage: true })
  112 |   await page.keyboard.press('Escape')
  113 |   await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toBeFocused()
  114 |   await control(request, { permissions: { read: 'allowed' } })
  115 |   const final = await (await request.get('/__ui-fixture/stats', { headers })).json()
  116 |   expect(final.counts.tca).toBe(initial.counts.tca)
  117 |   expect(events.filter((e) => e.method !== 'GET')).toEqual([])
  118 |   expect(
  119 |     events.some(
  120 |       (e) => e.path.includes('/tca-ledger-revisions/') && e.path.includes('expectedLedgerHash='),
  121 |     ),
  122 |   ).toBe(true)
  123 |   expect(
  124 |     events.some((e) => e.path.includes('/evidence/') && e.path.includes('targetRevisionId=')),
  125 |   ).toBe(true)
  126 |   await writeFile(
  127 |     resolve(out, 'lineage-evidence.json'),
  128 |     JSON.stringify(
  129 |       {
  130 |         scope: 'actual Next API / test-only leaf assembly / synthetic memory DB',
```