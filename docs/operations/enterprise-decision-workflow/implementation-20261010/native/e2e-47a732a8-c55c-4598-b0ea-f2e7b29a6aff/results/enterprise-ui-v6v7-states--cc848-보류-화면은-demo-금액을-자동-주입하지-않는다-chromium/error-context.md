# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\states.spec.ts >> EE-UX02 기존 일곱 URL과 UX11 고객 보류 화면은 demo 금액을 자동 주입하지 않는다
- Location: test\e2e\enterprise-ui-v6v7\states.spec.ts:103:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Page snapshot

```yaml
- generic [active] [ref=f8e1]:
  - generic [ref=f8e3]:
    - link "본문으로 이동" [ref=f8e4] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f8e7]:
      - generic [ref=f8e8]: AI 비용 의사결정 대시보드
      - generic [ref=f8e9]:
        - button "전사 현황" [disabled] [ref=f8e10]
        - button "업무·안건" [disabled] [ref=f8e15]
        - button "대안·비용" [disabled] [ref=f8e20]
        - button "자원·계약" [disabled] [ref=f8e26]
        - button "투자·승인" [disabled] [ref=f8e32]
        - button "실적·근거" [disabled] [ref=f8e37]
      - button "메뉴 접기" [expanded] [ref=f8e42] [cursor=pointer]
    - generic [ref=f8e46]:
      - banner [ref=f8e47]:
        - generic [ref=f8e48]:
          - generic [ref=f8e49]:
            - heading "고객 자료 연결 보류" [level=1] [ref=f8e50]
            - generic [ref=f8e51]: 고객 검토 자료
          - paragraph [ref=f8e52]: 공개 참고·합성 시연 검증 범위
        - generic [ref=f8e53]:
          - generic [ref=f8e54]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f8e55]:
              - option "기준 미확인" [selected]
              - option "현금 기준"
              - option "기간 비용 기준"
            - generic [ref=f8e56]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f8e57]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f8e58]:
              - option "통화 미확인" [selected]
        - generic [ref=f8e59]: 연결 보류
        - button "검토안 고정" [disabled] [ref=f8e62]
        - generic [ref=f8e63]: 실제 고객 자료의 조회·수집·쓰기는 연결하지 않습니다.
      - main [ref=f8e64]:
        - region "고객 자료 연결 보류" [ref=f8e65]:
          - heading "고객 자료 연결 보류" [level=2] [ref=f8e66]
          - paragraph [ref=f8e67]: 실제 고객 데이터·계정·시스템 연결은 구현 계획상 보류했습니다. 기존 인터페이스를 보존하며 고객 값을 합성 값으로 대신 채우지 않습니다.
          - link "합성 시연 계속 보기" [ref=f8e68] [cursor=pointer]:
            - /url: /enterprise/demo
  - alert [ref=f8e69]
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { laborUnknown, decimalGoodput } from './repair-flows'
  3   | import { mkdir, writeFile } from 'node:fs/promises'
  4   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`,
  5   |   root = '/enterprise/synthetic-server/screens',
  6   |   headers = { Authorization: 'Bearer synthetic-session' },
  7   |   org = '00000000-0000-4000-8000-000000000201'
  8   | async function evidence(page: Page, name: string, details: unknown = null) {
  9   |   await mkdir(output, { recursive: true })
  10  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  11  |   await writeFile(
  12  |     `${output}/${name}.json`,
  13  |     JSON.stringify(
  14  |       {
  15  |         url: page.url(),
  16  |         mode: 'synthetic browser / customer connection on hold',
  17  |         body: await page.locator('body').innerText(),
  18  |         buttons: await page.getByRole('button').allTextContents(),
  19  |         labels: await page.locator('label').allTextContents(),
  20  |         details,
  21  |       },
  22  |       null,
  23  |       2,
  24  |     ),
  25  |   )
  26  | }
  27  | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  28  |   await mkdir(output, { recursive: true })
  29  |   await writeFile(
  30  |     `${output}/${name}-assertion.json`,
  31  |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  32  |   )
  33  |   expect.soft(pass, `${id}: ${name}`).toBe(true)
  34  | }
  35  | async function ready(page: Page, screen: string) {
  36  |   await page.goto(`${root}/${screen}`)
  37  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  38  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  39  |     0,
  40  |   )
  41  | }
  42  | async function control(request: APIRequestContext, data: unknown) {
  43  |   const r = await request.post('/__ui-fixture/control', { headers, data })
> 44  |   expect(r.status()).toBe(200)
      |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  45  | }
  46  | test.afterEach(async ({ request }) => {
  47  |   await control(request, {
  48  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  49  |     role: 'admin',
  50  |     memberStatus: 'active',
  51  |     failure: false,
  52  |   })
  53  | })
  54  | 
  55  | test('V6 미입수 비용·작은 양수·Goodput·근거 상세의 원래 접근 조작 oracle', async ({ page }) => {
  56  |   await ready(page, 'economics')
  57  |   await laborUnknown(page)
  58  |   await evidence(page, 'V6-cost-input-controls')
  59  |   await fact(
  60  |     page,
  61  |     'UX01',
  62  |     'labor-only-training-unknown',
  63  |     (await page.getByLabel('인력 비용 가정', { exact: true }).count()) > 0 &&
  64  |       (await page.getByLabel('교육비 가정', { exact: true }).count()) > 0,
  65  |     {
  66  |       oracle: { labor: 9000000, training: 'unknown', partial: 54000000, unknownCount: 1 },
  67  |       actualLabels: await page.locator('label').allTextContents(),
  68  |     },
  69  |   )
  70  |   await decimalGoodput(page)
  71  |   await fact(
  72  |     page,
  73  |     'UX03',
  74  |     'small-positive-outcome-controls',
  75  |     (await page.getByLabel('예상 유효 결과').count()) > 0,
  76  |     {
  77  |       expectedUnits: '0.001',
  78  |       positiveUnitCost: '0 < KRW < 1',
  79  |       largeAmount: '999999999999999',
  80  |       actualLabels: await page.locator('label').allTextContents(),
  81  |     },
  82  |   )
  83  |   await fact(
  84  |     page,
  85  |     'UX07',
  86  |     'evidence-focus-drawer',
  87  |     (await page.getByRole('button', { name: /근거 상세|근거 확인/ }).count()) > 0,
  88  |     { actualButtons: await page.getByRole('button').allTextContents() },
  89  |   )
  90  |   for (const width of [390, 1440]) {
  91  |     await page.setViewportSize({ width, height: 900 })
  92  |     await evidence(page, `V6-context-${width}`)
  93  |   }
  94  |   await fact(
  95  |     page,
  96  |     'UX08',
  97  |     'monthly-goodput-numerator',
  98  |     (await page.getByText(/Goodput.*월.*TCA|월.*TCA.*Goodput/).count()) > 0,
  99  |     { actualBody: await page.locator('main').innerText() },
  100 |   )
  101 | })
  102 | 
  103 | test('EE-UX02 기존 일곱 URL과 UX11 고객 보류 화면은 demo 금액을 자동 주입하지 않는다', async ({
  104 |   page,
  105 | }) => {
  106 |   for (const route of [
  107 |     '/workloads',
  108 |     '/models',
  109 |     '/hardware',
  110 |     '/mix',
  111 |     '/experiments',
  112 |     '/crossover',
  113 |     '/report',
  114 |   ]) {
  115 |     const response = await page.goto(route)
  116 |     expect(response?.status()).toBe(200)
  117 |     await expect(page.locator('main')).toBeVisible()
  118 |     expect(await page.locator('body').innerText()).toContain('AI 비용 의사결정 대시보드')
  119 |     expect(await page.getByRole('dialog').filter({ hasText: '업무 연결 필수' }).count()).toBe(0)
  120 |     await evidence(page, `legacy-${route.slice(1)}`, { status: response?.status() })
  121 |   }
  122 |   for (const route of [
  123 |     `/enterprise/${org}`,
  124 |     `/enterprise/${org}/services/00000000-0000-4000-8000-000000000501/commercial`,
  125 |   ]) {
  126 |     const response = await page.goto(route)
  127 |     expect(response?.status()).toBe(200)
  128 |     await expect(
  129 |       page.getByRole('heading', { name: '고객 자료 연결 보류', level: 1, exact: true }),
  130 |     ).toBeVisible()
  131 |     const body = await page.locator('body').innerText()
  132 |     expect(body).not.toContain('10000000')
  133 |     expect(body).not.toContain('54500000')
  134 |     expect(body).not.toContain('18700000')
  135 |     expect(body).toContain('고객 값을 합성 값으로 대신 채우지 않습니다')
  136 |     await evidence(page, route.endsWith('commercial') ? 'normal-commercial' : 'normal-customer', {
  137 |       syntheticAmountInjected: false,
  138 |       customerConnectionOnHold: true,
  139 |     })
  140 |   }
  141 | })
  142 | 
  143 | test('V6 UX12 새 탭 재방문 복원·C10 내부 자료 없는 측정 계획·UX14 충돌 복구 원래 oracle', async ({
  144 |   page,
```