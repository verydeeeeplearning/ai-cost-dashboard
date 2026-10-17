# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\repair.spec.ts >> 수리 P01: A+C+S 1000만·130시간 → B+C+S 1100만·150시간과 선행 명시 포함
- Location: test\e2e\enterprise-ui-v6v7\repair.spec.ts:386:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Test source

```ts
  1   | import { test, expect, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { randomUUID } from 'node:crypto'
  4   | import { click, laborUnknown, decimalGoodput } from './repair-flows'
  5   | import {
  6   |   investmentServerDraft,
  7   |   type InvestmentServerView,
  8   | } from '@/infrastructure/api-client/enterprise-investment-api-client'
  9   | const root = '/enterprise/synthetic-server/screens',
  10  |   output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/repair'}/evidence`
  11  | const headers = { Authorization: 'Bearer synthetic-session' },
  12  |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  13  | async function ready(page: Page, screen: string) {
  14  |   await page.goto(`${root}/${screen}`)
  15  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  16  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  17  |     0,
  18  |   )
  19  | }
  20  | async function evidence(page: Page, name: string, detail: unknown = null) {
  21  |   await mkdir(output, { recursive: true })
  22  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  23  |   await writeFile(
  24  |     `${output}/${name}.json`,
  25  |     JSON.stringify(
  26  |       {
  27  |         mode: 'synthetic / actual local HTTP+PGlite',
  28  |         url: page.url(),
  29  |         body: await page.locator('main').innerText(),
  30  |         detail,
  31  |       },
  32  |       null,
  33  |       2,
  34  |     ),
  35  |   )
  36  | }
  37  | test.beforeEach(async ({ request }) => {
  38  |   const response = await request.post('/__ui-fixture/control', {
  39  |     headers,
  40  |     data: {
  41  |       permissions: { read: 'allowed', process: 'allowed' },
  42  |       failure: false,
  43  |       role: 'admin',
  44  |       memberStatus: 'active',
  45  |     },
  46  |   })
> 47  |   expect(response.status()).toBe(200)
      |                             ^ Error: expect(received).toBe(expected) // Object.is equality
  48  | })
  49  | test('수리 TC: 900만×6개월·미확인1·0.001·작은 양수·큰 금액·drawer·과거 고정 보존', async ({
  50  |   page,
  51  |   request,
  52  | }) => {
  53  |   await ready(page, 'economics')
  54  |   await laborUnknown(page)
  55  |   await evidence(page, 'repair-tc-labor-training', {
  56  |     rate: '9000000',
  57  |     quantity: '6',
  58  |     months: 6,
  59  |     partial: '54000000',
  60  |     unknown: 1,
  61  |   })
  62  |   await expect(page.getByRole('button', { name: '남은 비용 가정 입력', exact: true })).toBeEnabled()
  63  |   await decimalGoodput(page)
  64  |   await evidence(page, 'repair-tc-small-positive', {
  65  |     total: '1',
  66  |     goodput: '1000',
  67  |     unitCost: '0.001',
  68  |   })
  69  |   await page.getByLabel('예상 유효 결과').fill('0')
  70  |   await click(page, '서버 TC 미리보기')
  71  |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText(
  72  |     '해당 없음 · ZERO_VALID_OUTCOMES',
  73  |   )
  74  |   await expect(page.getByTestId('tc-preview-unit-cost')).not.toContainText('0 KRW')
  75  |   await evidence(page, 'repair-tc-zero-denominator', {
  76  |     goodput: '0',
  77  |     unitCost: 'not_applicable / ZERO_VALID_OUTCOMES',
  78  |   })
  79  |   await page.getByLabel('예상 유효 결과').fill('1000')
  80  |   await click(page, '서버 TC 미리보기')
  81  |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
  82  |   await page.getByLabel('월간 API 비용 가정').fill('0')
  83  |   await click(page, '비용 가정 원장 개정 저장')
  84  |   await click(page, '서버 TC 미리보기')
  85  |   await expect(page.getByTestId('tc-preview-total')).toContainText('0 KRW')
  86  |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0 KRW')
  87  |   await evidence(page, 'repair-tc-real-zero', {
  88  |     total: '0',
  89  |     goodput: '1000',
  90  |     unitCost: '0 / calculated',
  91  |   })
  92  |   await page.getByLabel('월간 API 비용 가정').fill('1')
  93  |   await click(page, '비용 가정 원장 개정 저장')
  94  |   await click(page, '서버 TC 미리보기')
  95  |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
  96  |   await click(page, '서버 TC 고정 저장')
  97  |   await click(page, '고정 저장 확인')
  98  |   await expect(page.getByTestId('tc-fixed-unit-cost')).toContainText('0.001 KRW')
  99  |   const fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
  100 |     run = new URL(page.url()).searchParams.get('tcaRun')!
  101 |   const drawer = page
  102 |     .getByRole('region', { name: '서버 고정 TC 결과' })
  103 |     .getByRole('button', { name: '총비용 근거 상세', exact: true })
  104 |   await drawer.click()
  105 |   await expect(page.getByRole('dialog')).toContainText('고정 비용 근거 상세')
  106 |   await page.keyboard.press('Escape')
  107 |   await expect(drawer).toBeFocused()
  108 |   await page.getByLabel('월간 API 비용 가정').fill('999999999999999')
  109 |   await click(page, '비용 가정 원장 개정 저장')
  110 |   await click(page, '서버 TC 미리보기')
  111 |   await expect(page.getByTestId('tc-preview-total')).toContainText('999,999,999,999,999 KRW')
  112 |   await page.setViewportSize({ width: 390, height: 844 })
  113 |   const width = await page.evaluate(() => ({
  114 |     viewport: innerWidth,
  115 |     body: document.documentElement.scrollWidth,
  116 |   }))
  117 |   expect(width.body).toBeLessThanOrEqual(width.viewport)
  118 |   const beforeReset = await (await request.get('/__ui-fixture/stats', { headers })).json()
  119 |   await click(page, '비용 초안 초기화')
  120 |   await click(page, '초기화 취소')
  121 |   await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  122 |   await click(page, '비용 초안 초기화')
  123 |   await click(page, '초안 초기화 확인')
  124 |   await click(page, '초안 되돌리기')
  125 |   await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  126 |   const afterReset = await (await request.get('/__ui-fixture/stats', { headers })).json()
  127 |   expect(afterReset.counts).toEqual(beforeReset.counts)
  128 |   await evidence(page, 'repair-tc-reset-cancel-undo', {
  129 |     before: beforeReset.counts,
  130 |     after: afterReset.counts,
  131 |   })
  132 |   await expect(page.getByRole('button', { name: '비용 가정 수정', exact: true })).toBeEnabled()
  133 |   await page.getByLabel('월간 API 비용 가정').fill('')
  134 |   await click(page, '비용 가정 입력')
  135 |   await expect(page.getByLabel('월간 API 비용 가정')).toBeFocused()
  136 |   await click(page, '초안 되돌리기')
  137 |   await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  138 |   await expect(page.getByRole('button', { name: '비용 가정 수정', exact: true })).toBeEnabled()
  139 |   await evidence(page, 'repair-tc-state-actions', {
  140 |     empty: '비용 가정 입력',
  141 |     partial: '남은 비용 가정 입력',
  142 |     complete: '비용 가정 수정',
  143 |   })
  144 |   const old = await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })
  145 |   expect(old.status()).toBe(200)
  146 |   const oldView = await old.json()
  147 |   expect(oldView.fingerprint).toBe(fingerprint)
```