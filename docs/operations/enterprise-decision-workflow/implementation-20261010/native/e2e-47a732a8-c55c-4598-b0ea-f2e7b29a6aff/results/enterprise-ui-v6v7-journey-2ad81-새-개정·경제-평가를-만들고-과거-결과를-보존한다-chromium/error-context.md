# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\journeys.spec.ts >> J07 일부 결과 실적 정정은 새 개정·경제 평가를 만들고 과거 결과를 보존한다
- Location: test\e2e\enterprise-ui-v6v7\journeys.spec.ts:252:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]:
    - link "본문으로 이동" [ref=e4] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e7]:
      - generic [ref=e8]: AI 비용 의사결정 대시보드
      - generic [ref=e9]:
        - link "전사 현황" [ref=e10] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=e15] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=e20] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=e26] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=e32] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=e37] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=e42] [cursor=pointer]
    - generic [ref=e46]:
      - banner [ref=e47]:
        - generic [ref=e48]:
          - generic [ref=e49]:
            - heading "실적 정정" [level=1] [ref=e50]
            - generic [ref=e51]: 합성 시연 데이터
          - paragraph [ref=e52]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=e53]:
          - generic [ref=e54]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=e55]:
              - option "기준 미확인" [selected]
              - option "현금 기준"
              - option "기간 비용 기준"
            - generic [ref=e56]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=e57]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=e58]:
              - option "통화 미확인" [selected]
        - generic [ref=e59]: 편집 중
        - button "검토안 고정" [disabled] [ref=e62]
        - generic [ref=e63]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e64]:
        - generic [ref=e65]:
          - generic [ref=e69]:
            - strong [ref=e70]: 전용 로컬 서버 저장
            - generic [ref=e71]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e72]:
            - link "업무·검토 요약" [ref=e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e80] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e81] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e82] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - alert [ref=e84]: 지정한 전용 localhost 합성 서버가 필요합니다.
  - alert [ref=e85]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { randomUUID } from 'node:crypto'
  4   | import type { OperatingServerView } from '@/infrastructure/api-client/enterprise-operations-api-client'
  5   | const headers = { Authorization: 'Bearer synthetic-session' }
  6   | const org = '00000000-0000-4000-8000-000000000201'
  7   | const base = `/api/organizations/${org}/enterprise`
  8   | const root = '/enterprise/synthetic-server/screens'
  9   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`
  10  | async function control(request: APIRequestContext, data: unknown) {
  11  |   const r = await request.post('/__ui-fixture/control', { headers, data })
> 12  |   expect(r.status()).toBe(200)
      |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  13  | }
  14  | async function stats(request: APIRequestContext) {
  15  |   const r = await request.get('/__ui-fixture/stats', { headers })
  16  |   expect(r.status()).toBe(200)
  17  |   return r.json()
  18  | }
  19  | async function click(page: Page, name: string) {
  20  |   const b = page.getByRole('button', { name, exact: true })
  21  |   await expect(b).toBeEnabled()
  22  |   await b.click()
  23  | }
  24  | async function ready(page: Page, screen: string, query = '') {
  25  |   await page.goto(`${root}/${screen}${query}`)
  26  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  27  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  28  |     0,
  29  |   )
  30  | }
  31  | async function evidence(
  32  |   page: Page,
  33  |   request: APIRequestContext,
  34  |   name: string,
  35  |   details: unknown = null,
  36  | ) {
  37  |   await mkdir(output, { recursive: true })
  38  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  39  |   await writeFile(
  40  |     `${output}/${name}.json`,
  41  |     JSON.stringify(
  42  |       {
  43  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  44  |         mode: 'synthetic',
  45  |         url: page.url(),
  46  |         body: await page.locator('body').innerText(),
  47  |         controls: await page.locator('input,select,button').evaluateAll((els) =>
  48  |           els.map((el) => ({
  49  |             tag: el.tagName,
  50  |             label: el.getAttribute('aria-label'),
  51  |             text: el.textContent,
  52  |             value:
  53  |               el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
  54  |           })),
  55  |         ),
  56  |         stats: await stats(request),
  57  |         details,
  58  |       },
  59  |       null,
  60  |       2,
  61  |     ),
  62  |   )
  63  | }
  64  | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  65  |   await mkdir(output, { recursive: true })
  66  |   await writeFile(
  67  |     `${output}/${name}-assertion.json`,
  68  |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  69  |   )
  70  |   expect.soft(pass, `${id}: ${name}`).toBe(true)
  71  | }
  72  | test.afterEach(async ({ request }) => {
  73  |   await control(request, {
  74  |     role: 'admin',
  75  |     memberStatus: 'active',
  76  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  77  |     failure: false,
  78  |   })
  79  | })
  80  | 
  81  | test.afterEach(async ({ request }) => {
  82  |   await control(request, { permissions: { read: 'allowed', process: 'allowed' }, failure: false })
  83  | })
  84  | test('J02 정확 공수 260/3→−80시간과 J13 수요·J14 계획 저장의 actual HTTP 참조', async ({
  85  |   page,
  86  |   request,
  87  | }) => {
  88  |   await ready(page, 'operations')
  89  |   await click(page, '운영 공수 개정 저장')
  90  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  91  |   const recordId = new URL(page.url()).searchParams.get('model')!
  92  |   const read = async (revisionId?: string): Promise<OperatingServerView> => {
  93  |     const r = await request.get(
  94  |       `${base}/operating-models/${recordId}?dataMode=demo${revisionId ? `&revisionId=${revisionId}` : ''}`,
  95  |       { headers },
  96  |     )
  97  |     expect(r.status()).toBe(200)
  98  |     return r.json()
  99  |   }
  100 |   const q70 = await read()
  101 |   await evidence(page, request, 'J02-q70', { q70, oracleHours: '260/3' })
  102 |   await page.getByLabel('수용 비율').fill('0.6')
  103 |   await click(page, '운영 공수 개정 저장')
  104 |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  105 |   const q60 = await read()
  106 |   expect(q60.revision.parentRevisionId).toBe(q70.revision.id)
  107 |   expect((await read(q70.revision.id)).revision).toEqual(q70.revision)
  108 |   await evidence(page, request, 'J02-q60', {
  109 |     q60,
  110 |     oracleHours: '-80',
  111 |     oldRead: await read(q70.revision.id),
  112 |   })
```