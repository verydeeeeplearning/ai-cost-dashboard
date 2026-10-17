# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\counter-shared-native.spec.ts >> actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:31:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile, readFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import { createHash } from 'node:crypto'
  5   | import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
  6   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  7   | import type { SharedResourceNativeView } from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
  8   | const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  9   |   headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  10  |   output = resolve(
  11  |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ??
  12  |       'output/enterprise-ui-v6v7/counterfactual-shared-resource/browser-connection/browser-r1',
  13  |   )
  14  | const factors = ['범위', '수요', '모델 구성', '가격', '운영', '환율', '세금·크레딧']
  15  | async function stats(request: APIRequestContext) {
  16  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  17  | }
  18  | async function get<T>(request: APIRequestContext, path: string): Promise<T> {
  19  |   const r = await request.get(base + '/' + path, { headers })
  20  |   expect(r.status(), await r.text()).toBe(200)
  21  |   expect(r.headers()['cache-control']).toContain('no-store')
  22  |   return r.json()
  23  | }
  24  | async function ref(page: Page, name: string) {
  25  |   return page.evaluate((n) => sessionStorage.getItem('enterprise-server-ref:' + n)!, name)
  26  | }
  27  | async function save(page: Page, name: string, confirm: string) {
  28  |   await page.getByRole('button', { name, exact: true }).click()
  29  |   await page.getByRole('button', { name: confirm, exact: true }).click()
  30  | }
  31  | test('actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단', async ({
  32  |   page,
  33  |   request,
  34  | }) => {
  35  |   test.setTimeout(600000)
  36  |   await mkdir(output, { recursive: true })
> 37  |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
      |                ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  38  |   const writes: { path: string; key: string | null; body: unknown }[] = []
  39  |   page.on('request', (r) => {
  40  |     if (r.method() === 'POST' && r.url().includes('/billing-scope-mappings'))
  41  |       writes.push({
  42  |         path: new URL(r.url()).pathname,
  43  |         key: r.headers()['idempotency-key'] ?? null,
  44  |         body: r.postDataJSON(),
  45  |       })
  46  |   })
  47  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  48  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  49  |   await expect(
  50  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  51  |   ).toBeEnabled()
  52  |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  53  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  54  |   await save(page, '청구 확정·정정 확인', '청구 단계 저장')
  55  |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  56  |   await panel.getByLabel('고정 TC 반사실 연결', { exact: true }).check()
  57  |   await panel.getByLabel('재현 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  58  |   for (const factor of factors)
  59  |     await panel
  60  |       .getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true })
  61  |       .fill(seed.counterRunId)
  62  |   await panel
  63  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  64  |     .fill('counter-shared-event')
  65  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  66  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  67  |   expect(writes).toHaveLength(0)
  68  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  69  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click({ clickCount: 3 })
  70  |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  71  |   expect(writes).toHaveLength(1)
  72  |   const mappingId = await ref(page, 'billingMapping'),
  73  |     revisionId = await ref(page, 'billingMappingRevision')
  74  |   const original = await get<BillingMappingView>(
  75  |     request,
  76  |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  77  |   )
  78  |   expect(original.revision.schemaVersion).toBe(2)
  79  |   expect(original.revision.counterfactual?.steps.map((s) => s.factor)).toEqual([
  80  |     'scope',
  81  |     'demand',
  82  |     'model_mix',
  83  |     'price',
  84  |     'operations',
  85  |     'fx',
  86  |     'tax_credits',
  87  |   ])
  88  |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  89  |   await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 0 USD')
  90  |   await expect(panel.getByTestId('billing-variance-known')).toBeVisible()
  91  |   const counts = (await stats(request)).counts
  92  |   await page.reload()
  93  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  94  |     seed.counterRunId,
  95  |   )
  96  |   expect((await stats(request)).counts).toEqual(counts)
  97  |   await page.goto('/enterprise/synthetic-server/screens/resources')
  98  |   await page.goBack()
  99  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  100 |     seed.counterRunId,
  101 |   )
  102 |   // 정정 초안은 미선택 suffix를 명시하고 새 개정만 만든다.
  103 |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  104 |   await panel
  105 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  106 |     .fill('counter-shared-event')
  107 |   for (const factor of factors.slice(1)) {
  108 |     await panel.getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true }).fill('')
  109 |     await panel
  110 |       .getByLabel(factor + ' 단계 선택 비용행 개정 ID · 선택 입력', { exact: true })
  111 |       .fill('')
  112 |   }
  113 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  114 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  115 |   const historicalMapping = await get<BillingMappingView>(
  116 |     request,
  117 |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  118 |   )
  119 |   expect(historicalMapping.revision).toEqual(original.revision)
  120 |   expect(historicalMapping.generation).toBe(2)
  121 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  122 |   await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  123 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  124 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  125 |   await expect(panel.getByRole('alert')).toContainText('COMPARISON_SCOPE_MISMATCH · HTTP 422')
  126 |   await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  127 |   await expect(panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true })).toHaveValue(
  128 |     seed.wrongRunId,
  129 |   )
  130 |   const afterRejectedMapping = await get<BillingMappingView>(
  131 |     request,
  132 |     `billing-scope-mappings/${mappingId}?dataMode=demo`,
  133 |   )
  134 |   expect(afterRejectedMapping.generation).toBe(2)
  135 |   expect(afterRejectedMapping.revision.id).toBe(await ref(page, 'billingMappingRevision'))
  136 |   expect(
  137 |     (
```