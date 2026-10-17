# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\billing-scope.spec.ts >> J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일
- Location: test\e2e\enterprise-ui-v6v7\billing-scope.spec.ts:49:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  5   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  6   |   disabled = process.env.ENTERPRISE_UI_BILLING_TEST === 'disabled',
  7   |   output = resolve(
  8   |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j07-followup/browser',
  9   |     'billing-scope',
  10  |   )
  11  | async function stats(request: APIRequestContext) {
  12  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  13  | }
  14  | test('J07 writer 비활성 actual Next422는 청구 저장을 만들지 않는다', async ({ page, request }) => {
  15  |   test.skip(!disabled, 'writer 비활성 격리 process')
  16  |   await mkdir(output, { recursive: true })
  17  |   const before = await stats(request)
  18  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  19  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  20  |   await expect(
  21  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  22  |   ).toBeEnabled()
  23  |   await panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }).click()
  24  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
  25  |   await expect(panel.getByRole('alert')).toContainText('HTTP 422')
  26  |   const after = (await stats(request)).counts
  27  |   // 거부 응답의 공통 멱등 기록은 남지만 업무 저장·head·감사는 증가하지 않습니다.
  28  |   const { completed_keys: beforeKeys, ...beforeBusiness } = before.counts
  29  |   const { completed_keys: afterKeys, ...afterBusiness } = after
  30  |   expect(afterBusiness).toEqual(beforeBusiness)
  31  |   expect(afterKeys).toBe(beforeKeys + 1)
  32  |   await writeFile(
  33  |     resolve(output, 'disabled-proof.json'),
  34  |     JSON.stringify(
  35  |       {
  36  |         before: before.counts,
  37  |         after: (await stats(request)).counts,
  38  |         status: 422,
  39  |         transport: (await stats(request)).journal.filter((x: { path: string }) =>
  40  |           x.path.includes('/billing-'),
  41  |         ),
  42  |         writer: 'defaultfalse; isolatedprocess only',
  43  |       },
  44  |       null,
  45  |       2,
  46  |     ) + '\n',
  47  |   )
  48  | })
  49  | test('J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일', async ({
  50  |   page,
  51  |   request,
  52  | }) => {
  53  |   test.skip(disabled, 'writer 활성 합성 process')
  54  |   test.setTimeout(300000)
  55  |   await mkdir(output, { recursive: true })
> 56  |   const before = await stats(request),
      |                  ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  57  |     oldRun = before.initialRunId,
  58  |     oldPath = `${base}/tca-evaluations/${oldRun}?dataMode=demo`,
  59  |     old = await (await request.get(oldPath, { headers })).json(),
  60  |     network: { path: string; key: string | null; body: unknown }[] = []
  61  |   page.on('request', (r) => {
  62  |     if (r.method() === 'POST' && r.url().includes('/billing'))
  63  |       network.push({
  64  |         path: new URL(r.url()).pathname,
  65  |         key: r.headers()['idempotency-key'] ?? null,
  66  |         body: r.postDataJSON(),
  67  |       })
  68  |   })
  69  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  70  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
  71  |     open = panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  72  |     save = page.getByRole('button', { name: '청구 단계 저장', exact: true })
  73  |   await expect(open).toBeEnabled()
  74  |   await open.click()
  75  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  76  |   expect((await stats(request)).counts).toEqual(before.counts)
  77  |   await open.click()
  78  |   await save.evaluate((el: HTMLButtonElement) => {
  79  |     el.click()
  80  |     el.click()
  81  |     el.click()
  82  |   })
  83  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  84  |   expect(network.filter((n) => n.path.endsWith('billing-demo-imports'))).toHaveLength(1)
  85  |   const initialImport = await page.evaluate(() =>
  86  |     sessionStorage.getItem('enterprise-server-ref:billingImport'),
  87  |   )
  88  |   const initialPreview = await (
  89  |     await request.get(`/api/billing/imports/${initialImport}`, { headers })
  90  |   ).json()
  91  |   expect(initialPreview.import.totals).toBeDefined()
  92  |   expect((await stats(request)).counts.billing_imports).toBe(before.counts.billing_imports + 1)
  93  |   expect((await stats(request)).counts.billing_admissions).toBe(
  94  |     before.counts.billing_admissions + 1,
  95  |   )
  96  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  97  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  98  |   expect((await stats(request)).counts.billing_heads).toBe(before.counts.billing_heads)
  99  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  100 |   await save.click()
  101 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  102 |   await panel
  103 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  104 |     .fill('j07-invoice-event-1')
  105 |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  106 |   await save.click()
  107 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  108 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  109 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  110 |   await expect(panel.getByTestId('billing-comparison')).toContainText('전체 TCA false')
  111 |   await expect(panel.getByTestId('billing-comparison')).toContainText('saving null')
  112 |   const mappingId = await page.evaluate(() =>
  113 |       sessionStorage.getItem('enterprise-server-ref:billingMapping'),
  114 |     ),
  115 |     originalRevision = await page.evaluate(() =>
  116 |       sessionStorage.getItem('enterprise-server-ref:billingOriginalRevision'),
  117 |     ),
  118 |     mappingPath = `${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${originalRevision}`,
  119 |     originalMapping = await (await request.get(mappingPath, { headers })).json(),
  120 |     firstResponse = await request.get(
  121 |       `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${originalRevision}&join=cost_only`,
  122 |       { headers },
  123 |     ),
  124 |     first = await firstResponse.json()
  125 |   expect(firstResponse.headers()['cache-control']).toBe('private, no-store')
  126 |   expect(first.costComparison).toMatchObject({
  127 |     planned: '25',
  128 |     actual: '25',
  129 |     delta: '0',
  130 |     wholeTca: false,
  131 |   })
  132 |   expect(first.saving).toBeNull()
  133 |   expect(first.lineage.sources[0].parser.artifactHash).toHaveLength(64)
  134 |   const countsAfterBase = (await stats(request)).counts
  135 |   await page.reload()
  136 |   await expect(panel.getByTestId('billing-comparison')).toContainText(first.dataFingerprint)
  137 |   expect((await stats(request)).counts).toEqual(countsAfterBase)
  138 |   await panel.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  139 |   await open.click()
  140 |   await save.click()
  141 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  142 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  143 |   await save.click()
  144 |   await expect(panel.getByRole('alert')).toContainText('HTTP 409')
  145 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals)
  146 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  147 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  148 |   await panel.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  149 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  150 |   await save.evaluate((el: HTMLButtonElement) => {
  151 |     el.click()
  152 |     el.click()
  153 |   })
  154 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  155 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals + 1)
  156 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
```