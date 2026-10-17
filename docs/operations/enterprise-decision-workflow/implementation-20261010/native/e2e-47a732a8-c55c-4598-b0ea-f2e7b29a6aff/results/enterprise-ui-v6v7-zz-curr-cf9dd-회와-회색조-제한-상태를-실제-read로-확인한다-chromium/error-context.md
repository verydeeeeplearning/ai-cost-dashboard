# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\zz-current-rights.spec.ts >> J10 현재 권리·타 조직·실패·철회와 회색조 제한 상태를 실제 read로 확인한다
- Location: test\e2e\enterprise-ui-v6v7\zz-current-rights.spec.ts:62:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const headers = { Authorization: 'Bearer synthetic-session' }
  4   | const org = '00000000-0000-4000-8000-000000000201'
  5   | const base = `/api/organizations/${org}/enterprise`
  6   | const root = '/enterprise/synthetic-server/screens'
  7   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`
  8   | async function control(request: APIRequestContext, data: unknown) {
  9   |   const r = await request.post('/__ui-fixture/control', { headers, data })
  10  |   expect(r.status()).toBe(200)
  11  | }
  12  | async function stats(request: APIRequestContext) {
  13  |   const r = await request.get('/__ui-fixture/stats', { headers })
> 14  |   expect(r.status()).toBe(200)
      |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  15  |   return r.json()
  16  | }
  17  | async function click(page: Page, name: string) {
  18  |   const b = page.getByRole('button', { name, exact: true })
  19  |   await expect(b).toBeEnabled()
  20  |   await b.click()
  21  | }
  22  | async function ready(page: Page, screen: string, query = '') {
  23  |   await page.goto(`${root}/${screen}${query}`)
  24  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  25  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  26  |     0,
  27  |   )
  28  | }
  29  | async function evidence(
  30  |   page: Page,
  31  |   request: APIRequestContext,
  32  |   name: string,
  33  |   details: unknown = null,
  34  | ) {
  35  |   await mkdir(output, { recursive: true })
  36  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  37  |   await writeFile(
  38  |     `${output}/${name}.json`,
  39  |     JSON.stringify(
  40  |       {
  41  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  42  |         mode: 'synthetic',
  43  |         url: page.url(),
  44  |         body: await page.locator('body').innerText(),
  45  |         controls: await page.locator('input,select,button').evaluateAll((els) =>
  46  |           els.map((el) => ({
  47  |             tag: el.tagName,
  48  |             label: el.getAttribute('aria-label'),
  49  |             text: el.textContent,
  50  |             value:
  51  |               el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
  52  |           })),
  53  |         ),
  54  |         stats: await stats(request),
  55  |         details,
  56  |       },
  57  |       null,
  58  |       2,
  59  |     ),
  60  |   )
  61  | }
  62  | test('J10 현재 권리·타 조직·실패·철회와 회색조 제한 상태를 실제 read로 확인한다', async ({
  63  |   page,
  64  |   request,
  65  | }) => {
  66  |   const initial = await stats(request)
  67  |   await ready(page, 'economics', `?tcaRun=${initial.initialRunId}`)
  68  |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  69  |   const fp = await page.getByTestId('tca-fingerprint').innerText()
  70  |   await control(request, { state: 'withdrawn' })
  71  |   await click(page, '현재 권한으로 TC 다시 조회')
  72  |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText('withdrawn')
  73  |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  74  |   await evidence(page, request, 'J10-withdrawn')
  75  |   await control(request, { permissions: { read: 'denied', process: 'denied' } })
  76  |   await click(page, '현재 권한으로 TC 다시 조회')
  77  |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
  78  |     '현재 접근 제한',
  79  |   )
  80  |   await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).toHaveCount(0)
  81  |   await page.evaluate(() => {
  82  |     document.documentElement.style.filter = 'grayscale(1)'
  83  |   })
  84  |   await evidence(page, request, 'J10-restricted')
  85  |   const other = await request.get(
  86  |     `${base.replace(org, '00000000-0000-4000-8000-000000000999')}/tca-evaluations/${initial.initialRunId}?dataMode=demo`,
  87  |     { headers },
  88  |   )
  89  |   expect(other.status()).toBe(404)
  90  |   await control(request, {
  91  |     permissions: { read: 'allowed', process: 'allowed' },
  92  |     failure: true,
  93  |   })
  94  |   await page.getByLabel('TC 검토 이름').fill('v7-valid-draft')
  95  |   await click(page, '서버 TC 미리보기')
  96  |   await expect(page.locator('p[role=alert]')).toContainText('503')
  97  |   await expect(page.getByLabel('TC 검토 이름')).toHaveValue('v7-valid-draft')
  98  |   await evidence(page, request, 'J10-failure', { otherOrgStatus: other.status() })
  99  |   await control(request, { failure: false })
  100 |   await page.getByLabel('저장 TC 실행 ID').fill(initial.initialRunId)
  101 |   await click(page, '서버 TC 실행 조회')
  102 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  103 |   await evidence(page, request, 'J10-restored')
  104 | })
  105 | 
```