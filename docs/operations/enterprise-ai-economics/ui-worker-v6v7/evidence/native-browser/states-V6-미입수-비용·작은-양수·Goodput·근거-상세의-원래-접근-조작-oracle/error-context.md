# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: states.spec.ts >> V6 미입수 비용·작은 양수·Goodput·근거 상세의 원래 접근 조작 oracle
- Location: test\e2e\enterprise-ui-v6v7\states.spec.ts:54:5

# Error details

```
Error: UX01: labor-only-training-unknown

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX03: small-positive-outcome-controls

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX07: evidence-focus-drawer

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX08: monthly-goodput-numerator

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - link "본문으로 이동" [ref=e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e4]:
      - generic [ref=e5]: AI 비용 의사결정 대시보드
      - generic [ref=e6]:
        - link "전사 현황" [ref=e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=e39] [cursor=pointer]
    - generic [ref=e43]:
      - banner [ref=e44]:
        - generic [ref=e45]:
          - generic [ref=e46]:
            - heading "비용·경제성" [level=1] [ref=e47]
            - generic [ref=e48]: 합성 시연 데이터
          - paragraph [ref=e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=e50]:
          - generic [ref=e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=e52]:
              - option "현금 기준" [selected]
          - generic [ref=e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=e54]:
              - option "KRW" [selected]
        - generic [ref=e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=e58]
        - generic [ref=e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e60]:
        - generic [ref=e61]:
          - generic [ref=e65]:
            - strong [ref=e66]: 전용 로컬 서버 저장
            - paragraph [ref=e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e68]:
            - link "업무·검토 요약" [ref=e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 비용 가정 원장 편집" [ref=e80]:
            - heading "서버 비용 가정 원장 편집" [level=2] [ref=e81]
            - generic [ref=e85]:
              - strong [ref=e86]: 수동 가정 · 합성 원장
              - paragraph [ref=e87]: 입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지 않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
            - generic [ref=e88]:
              - text: 월간 API 비용 가정
              - textbox "월간 API 비용 가정" [ref=e89]: "5000000"
            - generic [ref=e90]:
              - text: 비용 가정 설명
              - textbox "비용 가정 설명" [ref=e91]: 합성 문의 API 월간 비용 가정
            - paragraph [ref=e92]: 분류 model_api · 담당 finance · period_cost · KRW · 세금 exclude
            - button "비용 가정 원장 개정 저장" [ref=e93] [cursor=pointer]
            - button "현재 권한으로 비용 원장 다시 조회" [ref=e94] [cursor=pointer]
          - region "서버 고정 TC 검토" [ref=e95]:
            - heading "서버 고정 TC 검토" [level=2] [ref=e96]
            - generic [ref=e100]:
              - strong [ref=e101]: 합성 입력 · 실제 로컬 HTTP·DB 저장
              - paragraph [ref=e102]: 고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
            - generic [ref=e103]:
              - text: TC 검토 이름
              - textbox "TC 검토 이름" [ref=e104]: synthetic-set
            - generic [ref=e105]:
              - button "서버 TC 미리보기" [ref=e106] [cursor=pointer]
              - button "서버 TC 고정 저장" [disabled] [ref=e107]
            - generic [ref=e108]:
              - text: 저장 TC 실행 ID
              - textbox "저장 TC 실행 ID" [ref=e109]
            - button "서버 TC 실행 조회" [disabled] [ref=e110]
  - button "Open Next.js Dev Tools" [ref=e116] [cursor=pointer]
  - alert [ref=e120]
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const output = 'output/enterprise-ui-v6v7/final/evidence',
  4   |   root = '/enterprise/synthetic-server/screens',
  5   |   headers = { Authorization: 'Bearer synthetic-session' },
  6   |   org = '00000000-0000-4000-8000-000000000201'
  7   | async function evidence(page: Page, name: string, details: unknown = null) {
  8   |   await mkdir(output, { recursive: true })
  9   |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  10  |   await writeFile(
  11  |     `${output}/${name}.json`,
  12  |     JSON.stringify(
  13  |       {
  14  |         url: page.url(),
  15  |         mode: 'synthetic browser / customer connection on hold',
  16  |         body: await page.locator('body').innerText(),
  17  |         buttons: await page.getByRole('button').allTextContents(),
  18  |         labels: await page.locator('label').allTextContents(),
  19  |         details,
  20  |       },
  21  |       null,
  22  |       2,
  23  |     ),
  24  |   )
  25  | }
  26  | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  27  |   await mkdir(output, { recursive: true })
  28  |   await writeFile(
  29  |     `${output}/${name}-assertion.json`,
  30  |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  31  |   )
> 32  |   expect.soft(pass, `${id}: ${name}`).toBe(true)
      |                                       ^ Error: UX08: monthly-goodput-numerator
  33  | }
  34  | async function ready(page: Page, screen: string) {
  35  |   await page.goto(`${root}/${screen}`)
  36  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  37  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  38  |     0,
  39  |   )
  40  | }
  41  | async function control(request: APIRequestContext, data: unknown) {
  42  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  43  |   expect(r.status()).toBe(200)
  44  | }
  45  | test.afterEach(async ({ request }) => {
  46  |   await control(request, {
  47  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  48  |     role: 'admin',
  49  |     memberStatus: 'active',
  50  |     failure: false,
  51  |   })
  52  | })
  53  | 
  54  | test('V6 미입수 비용·작은 양수·Goodput·근거 상세의 원래 접근 조작 oracle', async ({ page }) => {
  55  |   await ready(page, 'economics')
  56  |   await evidence(page, 'V6-cost-input-controls')
  57  |   await fact(
  58  |     page,
  59  |     'UX01',
  60  |     'labor-only-training-unknown',
  61  |     (await page.getByLabel('인력 비용 가정', { exact: true }).count()) > 0 &&
  62  |       (await page.getByLabel('교육비 가정', { exact: true }).count()) > 0,
  63  |     {
  64  |       oracle: { labor: 9000000, training: 'unknown', partial: 54000000, unknownCount: 1 },
  65  |       actualLabels: await page.locator('label').allTextContents(),
  66  |     },
  67  |   )
  68  |   await fact(
  69  |     page,
  70  |     'UX03',
  71  |     'small-positive-outcome-controls',
  72  |     (await page.getByLabel('예상 유효 결과').count()) > 0,
  73  |     {
  74  |       expectedUnits: '0.001',
  75  |       positiveUnitCost: '0 < KRW < 1',
  76  |       largeAmount: '999999999999999',
  77  |       actualLabels: await page.locator('label').allTextContents(),
  78  |     },
  79  |   )
  80  |   await fact(
  81  |     page,
  82  |     'UX07',
  83  |     'evidence-focus-drawer',
  84  |     (await page.getByRole('button', { name: /근거 상세|근거 확인/ }).count()) > 0,
  85  |     { actualButtons: await page.getByRole('button').allTextContents() },
  86  |   )
  87  |   for (const width of [390, 1440]) {
  88  |     await page.setViewportSize({ width, height: 900 })
  89  |     await evidence(page, `V6-context-${width}`)
  90  |   }
  91  |   await fact(
  92  |     page,
  93  |     'UX08',
  94  |     'monthly-goodput-numerator',
  95  |     (await page.getByText(/Goodput.*월.*TCA|월.*TCA.*Goodput/).count()) > 0,
  96  |     { actualBody: await page.locator('main').innerText() },
  97  |   )
  98  | })
  99  | 
  100 | test('EE-UX02 기존 일곱 URL과 UX11 고객 보류 화면은 demo 금액을 자동 주입하지 않는다', async ({
  101 |   page,
  102 | }) => {
  103 |   for (const route of [
  104 |     '/workloads',
  105 |     '/models',
  106 |     '/hardware',
  107 |     '/mix',
  108 |     '/experiments',
  109 |     '/crossover',
  110 |     '/report',
  111 |   ]) {
  112 |     const response = await page.goto(route)
  113 |     expect(response?.status()).toBe(200)
  114 |     await expect(page.locator('main')).toBeVisible()
  115 |     expect(await page.locator('body').innerText()).toContain('AI 비용 의사결정 대시보드')
  116 |     expect(await page.getByRole('dialog').filter({ hasText: '업무 연결 필수' }).count()).toBe(0)
  117 |     await evidence(page, `legacy-${route.slice(1)}`, { status: response?.status() })
  118 |   }
  119 |   for (const route of [
  120 |     `/enterprise/${org}`,
  121 |     `/enterprise/${org}/services/00000000-0000-4000-8000-000000000501/commercial`,
  122 |   ]) {
  123 |     const response = await page.goto(route)
  124 |     expect(response?.status()).toBe(200)
  125 |     await expect(
  126 |       page.getByRole('heading', { name: '고객 자료 연결 보류', level: 1, exact: true }),
  127 |     ).toBeVisible()
  128 |     const body = await page.locator('body').innerText()
  129 |     expect(body).not.toContain('10000000')
  130 |     expect(body).not.toContain('54500000')
  131 |     expect(body).not.toContain('18700000')
  132 |     expect(body).toContain('고객 값을 합성 값으로 대신 채우지 않습니다')
```