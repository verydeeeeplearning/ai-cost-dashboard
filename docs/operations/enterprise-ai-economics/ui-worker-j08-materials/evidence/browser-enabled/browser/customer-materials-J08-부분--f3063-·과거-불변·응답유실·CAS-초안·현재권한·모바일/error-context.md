# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-materials.spec.ts >> J08 부분 원장 교체·새 TC·과거 불변·응답유실·CAS 초안·현재권한·모바일
- Location: test\e2e\enterprise-ui-v6v7\customer-materials.spec.ts:137:5

# Error details

```
TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
Call log:
  - waiting for getByLabel('합성 구조 선택', { exact: true })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - main [ref=e2]:
    - heading "합성 사례에서 빈 검토 입력서 준비" [level=1] [ref=e3]
    - generic [ref=e7]:
      - strong [ref=e8]: 입력서 준비 · 고객 연결 보류
      - paragraph [ref=e9]: 기존 application prepare 계약으로 새 식별자와 미입수 목록을 준비합니다. 아래 기록은 이 브라우저의 합성 준비서이며 서버 고객 공간·실적·승인·지급이 아닙니다. 서버 초기 입력서는 별도 확인 버튼으로 저장합니다. 고정 typed 합성 자료의 교체·평가는 아래에서 확인하며 실제 고객 연결은 보류합니다.
    - link "서버 업무 요약으로 돌아가기" [ref=e10] [cursor=pointer]:
      - /url: /enterprise/synthetic-server/screens/overview
    - region "복제할 구조의 입력서" [ref=e11]:
      - heading "복제할 구조의 입력서" [level=2] [ref=e12]
      - generic [ref=e13]:
        - text: 합성 구조 선택
        - combobox "합성 구조 선택" [ref=e14]:
          - option "PF-Q4"
          - option "B-CASH"
          - option "OPS-MONTH" [selected]
          - option "P-PRODUCT"
      - button "새 빈 검토 입력서 준비 확인" [ref=e15] [cursor=pointer]
      - button "브라우저 준비서 다시 조회" [ref=e16] [cursor=pointer]
      - paragraph [ref=e17]: 브라우저 초안은 서버 초기 입력서와 별도 기록 · CUSTOMER-01~05 보류
    - region "서버 초기 고객 입력서 저장" [ref=e18]:
      - heading "서버 초기 고객 입력서 저장" [level=2] [ref=e19]
      - generic [ref=e23]:
        - strong [ref=e24]: 초기 입력서 · 고객 연결 보류
        - paragraph [ref=e25]: 합성 구조의 필요한 자료와 역할만 새 서버 공간에 저장합니다. 내부 금액·관측·승인·mock 초안을 복사하지 않습니다. 실제 고객 연결은 보류하며, 고정 typed 자료 교체·새 평가는 아래에서 별도로 확인합니다. 서버 writer가 비활성이면 저장을 거부합니다.
      - paragraph [ref=e26]: 선택 구조 OPS-MONTH · customer
      - button "새 서버 초기 입력서 저장 확인" [ref=e27] [cursor=pointer]
      - button "현재 권한으로 서버 입력서 다시 조회" [ref=e28] [cursor=pointer]
    - region "고정 자료 부분 교체·새 평가" [ref=e29]:
      - heading "고정 자료 부분 교체·새 평가" [level=2] [ref=e30]
      - generic [ref=e34]:
        - strong [ref=e35]: 합성 typed 자료 · 고객 연결 보류
        - paragraph [ref=e36]: 초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을 복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다. 미입수·합성 의존·not_approved를 보존합니다.
      - button "초기 입력서·고정 자료 다시 조회" [ref=e37] [cursor=pointer]
      - paragraph [ref=e38]: 서버 초기 입력서 저장 후 다시 조회하면 자료를 연결할 수 있습니다.
  - button "Open Next.js Dev Tools" [ref=e44] [cursor=pointer]
  - alert [ref=e48]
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
> 22  |   await page.getByLabel('합성 구조 선택', { exact: true }).selectOption(fixture)
      |                                                      ^ TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
  23  |   const initial = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  24  |   await expect(
  25  |     initial.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  26  |   ).toBeEnabled()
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
```