# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\customer-materials.spec.ts >> J08 품질 일부 제출과 명시 제거는 미입수·합성 의존·과거 평가를 보존한다
- Location: test\e2e\enterprise-ui-v6v7\customer-materials.spec.ts:441:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator:  getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true }).getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true })
Expected: enabled
Received: disabled
Timeout:  5000ms

Call log:
  - Expect "toBeEnabled" getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true }).getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }) with timeout 5000ms
  - waiting for getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true }).getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true })
    14 × locator resolved to <button disabled type="button" title="서버 기능이 연결되지 않았습니다." class="screens_button__HViWj">새 서버 초기 입력서 저장 확인</button>
       - unexpected value "disabled"

```

```yaml
- button "새 서버 초기 입력서 저장 확인" [disabled]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type {
  5   |   CustomerReviewMaterialRevision,
  6   |   CustomerReviewEvaluationLink,
  7   | } from '@/domain/enterprise/customer-review-materials'
  8   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  9   | import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
  10  | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  11  |   org = '00000000-0000-4000-8000-000000000201',
  12  |   base = `/api/organizations/${org}/enterprise/customer-reviews`,
  13  |   disabled = process.env.ENTERPRISE_UI_CUSTOMER_MATERIAL_TEST === 'disabled',
  14  |   output = resolve(
  15  |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j08-materials/browser',
  16  |     'customer-materials',
  17  |   )
  18  | const stats = async (request: APIRequestContext) =>
  19  |   (await request.get('/__ui-fixture/stats', { headers })).json()
  20  | async function create(page: Page, fixture: 'PF-Q4' | 'OPS-MONTH') {
  21  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  22  |   await page.getByLabel('합성 구조 선택', { exact: true }).selectOption(fixture)
  23  |   const initial = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  24  |   await expect(
  25  |     initial.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
> 26  |   ).toBeEnabled()
      |     ^ Error: expect(locator).toBeEnabled() failed
  27  |   await initial.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  28  |   await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  29  |   await expect(initial.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  30  |   const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  31  |   await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  32  |   await expect(p.getByLabel('자료 업무 ID', { exact: true })).not.toHaveValue('')
  33  |   return p
  34  | }
  35  | async function confirm(page: Page, kind: 'material' | 'evaluation', repeat = false) {
  36  |   const open = kind === 'material' ? '자료 개정 저장 확인' : '현재 자료로 새 평가 확인',
  37  |     save = kind === 'material' ? '고정 자료 개정 저장' : '새 평가 서버 고정'
  38  |   const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  39  |   await p.getByRole('button', { name: open, exact: true }).click()
  40  |   if (repeat)
  41  |     await page.getByRole('button', { name: save, exact: true }).evaluate((e: HTMLButtonElement) => {
  42  |       e.click()
  43  |       e.click()
  44  |       e.click()
  45  |     })
  46  |   else await page.getByRole('button', { name: save, exact: true }).click()
  47  | }
  48  | async function readMaterial(page: Page, request: APIRequestContext) {
  49  |   const ids = await page.evaluate(() => ({
  50  |     review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
  51  |     material: sessionStorage.getItem('enterprise-server-ref:customerMaterial'),
  52  |   }))
  53  |   const response = await request.get(
  54  |     `${base}/${ids.review}/material-revisions/${ids.material}?dataMode=customer`,
  55  |     { headers },
  56  |   )
  57  |   expect(response.status()).toBe(200)
  58  |   expect(response.headers()['cache-control']).toContain('no-store')
  59  |   return { review: ids.review!, value: (await response.json()) as CustomerReviewMaterialRevision }
  60  | }
  61  | async function readEvaluation(page: Page, request: APIRequestContext) {
  62  |   const ids = await page.evaluate(() => ({
  63  |     review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
  64  |     evaluation: sessionStorage.getItem('enterprise-server-ref:customerEvaluation'),
  65  |   }))
  66  |   const response = await request.get(
  67  |     `${base}/${ids.review}/evaluations/${ids.evaluation}?dataMode=customer`,
  68  |     { headers },
  69  |   )
  70  |   expect(response.status()).toBe(200)
  71  |   return (await response.json()) as CustomerReviewEvaluationLink
  72  | }
  73  | async function native(request: APIRequestContext, link: CustomerReviewEvaluationLink) {
  74  |   const response = await request.get(
  75  |     `/api/organizations/${org}/enterprise/tca-evaluations/${link.run.runId}?dataMode=customer`,
  76  |     { headers },
  77  |   )
  78  |   expect(response.status()).toBe(200)
  79  |   return (await response.json()) as TcaEvaluationView
  80  | }
  81  | 
  82  | test('J08 자료 writer 비활성 actual Next 422는 native 자료·평가를 만들지 않는다', async ({
  83  |   page,
  84  |   request,
  85  | }) => {
  86  |   test.skip(!disabled, '비활성 writer 격리 프로세스 전용')
  87  |   await mkdir(output, { recursive: true })
  88  |   const before = await stats(request),
  89  |     b = before.bootstrap as ServerWorkspaceBootstrap,
  90  |     c = b.customerMaterials!,
  91  |     id = crypto.randomUUID()
  92  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  93  |   await expect(
  94  |     page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true }),
  95  |   ).toContainText('초기 원본은 audit_only')
  96  |   const responses = []
  97  |   for (const [path, body] of [
  98  |     [
  99  |       'material-revisions',
  100 |       {
  101 |         serviceId: c.serviceId,
  102 |         period: c.period,
  103 |         expectedRevisionId: null,
  104 |         expectedGeneration: 0,
  105 |         changes: [{ requirementKey: 'investment', references: [c.candidates[0]!.reference] }],
  106 |       },
  107 |     ],
  108 |     ['evaluations', { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'tca' }],
  109 |   ] as const) {
  110 |     const response = await request.post(`${base}/${id}/${path}`, {
  111 |       headers: {
  112 |         ...headers,
  113 |         Origin: 'http://localhost:3192',
  114 |         'Idempotency-Key': crypto.randomUUID(),
  115 |       },
  116 |       data: body,
  117 |     })
  118 |     expect(response.status()).toBe(422)
  119 |     expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  120 |     responses.push({ path, status: response.status(), body: await response.json() })
  121 |   }
  122 |   expect((await stats(request)).counts).toEqual(before.counts)
  123 |   await writeFile(
  124 |     resolve(output, 'disabled-proof.json'),
  125 |     JSON.stringify(
  126 |       {
```