# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: states.spec.ts >> V6 UX12 새 탭 재방문 복원·C10 내부 자료 없는 측정 계획·UX14 충돌 복구 원래 oracle
- Location: test\e2e\enterprise-ui-v6v7\states.spec.ts:140:5

# Error details

```
Error: UX12: view-tab-reload-restoration

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: C10: missing-input-measurement-plan

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX14: conflict-specific-recovery

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - generic [ref=f2e2]:
    - link "본문으로 이동" [ref=f2e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f2e4]:
      - generic [ref=f2e5]: AI 비용 의사결정 대시보드
      - generic [ref=f2e6]:
        - link "전사 현황" [ref=f2e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=f2e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=f2e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=f2e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=f2e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=f2e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=f2e39] [cursor=pointer]
    - generic [ref=f2e43]:
      - banner [ref=f2e44]:
        - generic [ref=f2e45]:
          - generic [ref=f2e46]:
            - heading "운영 공수·수요·재투입" [level=1] [ref=f2e47]
            - generic [ref=f2e48]: 합성 시연 데이터
          - paragraph [ref=f2e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=f2e50]:
          - generic [ref=f2e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=f2e52]:
              - option "현금 기준" [selected]
          - generic [ref=f2e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=f2e54]:
              - option "KRW" [selected]
        - generic [ref=f2e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=f2e58]
        - generic [ref=f2e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f2e60]:
        - generic [ref=f2e61]:
          - generic [ref=f2e65]:
            - strong [ref=f2e66]: 전용 로컬 서버 저장
            - paragraph [ref=f2e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f2e68]:
            - link "업무·검토 요약" [ref=f2e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f2e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f2e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f2e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f2e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f2e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f2e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f2e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f2e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f2e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f2e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 운영 공수·수요·재투입" [ref=f2e80]:
            - heading "서버 운영 공수·수요·재투입" [level=2] [ref=f2e81]
            - generic [ref=f2e85]:
              - strong [ref=f2e86]: 합성 공수 가정 · 실제 서버 개정
              - paragraph [ref=f2e87]: 절약 가능 공수, 수요 정책, 계획 사건을 각각 저장합니다. 실제 실행 근거가 없는 단계는 실적으로 승격하지 않습니다.
            - generic [ref=f2e88]:
              - text: 수용 비율
              - textbox "수용 비율" [ref=f2e89]: "0.62"
            - button "운영 공수 개정 저장" [ref=f2e90] [cursor=pointer]
            - paragraph [ref=f2e91]: 운영 개정 7a306350-7edc-46ec-9f79-46c6bc47afda · 세대 2 · 순공수 200분 · 재투입 가능 200분 · 금전 손익분기 미산정
            - paragraph [ref=f2e92]: API 단가 고정 자료 2026-06-workbook · 2026-06 · Infra TCO!D37:E37 · unverified. 인건비·추가 비용은 합성 가정 USD 기준입니다.
            - button "고정 운영 개정 민감도 미리보기" [ref=f2e93] [cursor=pointer]
            - generic [ref=f2e94]:
              - text: 수요 한도
              - textbox "수요 한도" [ref=f2e95]: "18000"
            - button "수요 정책 개정 저장" [ref=f2e96] [cursor=pointer]
            - generic [ref=f2e97]:
              - text: 재투입 계획 분
              - textbox "재투입 계획 분" [ref=f2e98]: "1000"
            - button "재투입 계획 저장" [ref=f2e99] [cursor=pointer]
            - button "재투입 계획 사건 저장" [disabled] [ref=f2e100]
            - button "현재 권한으로 운영 다시 조회" [ref=f2e101] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f2e107] [cursor=pointer]
  - alert [ref=f2e111]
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
      |                                       ^ Error: UX14: conflict-specific-recovery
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