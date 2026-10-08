# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: boundaries.spec.ts >> V6 TC: 키보드 취소·한 번 저장·재방문·비용 입력 오류·빈/부분/전체 행동 원래 oracle
- Location: test\e2e\enterprise-ui-v6v7\boundaries.spec.ts:220:5

# Error details

```
Error: UX04: invalid-last-valid

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX05: draft-reset-undo

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX06: empty-partial-full-actions

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - generic [ref=f3e5]: AI 비용 의사결정 대시보드
      - generic [ref=f3e6]:
        - link "전사 현황" [ref=f3e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=f3e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=f3e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=f3e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=f3e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=f3e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=f3e39] [cursor=pointer]
    - generic [ref=f3e43]:
      - banner [ref=f3e44]:
        - generic [ref=f3e45]:
          - generic [ref=f3e46]:
            - heading "비용·경제성" [level=1] [ref=f3e47]
            - generic [ref=f3e48]: 합성 시연 데이터
          - paragraph [ref=f3e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=f3e50]:
          - generic [ref=f3e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=f3e52]:
              - option "현금 기준" [selected]
          - generic [ref=f3e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=f3e54]:
              - option "KRW" [selected]
        - generic [ref=f3e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=f3e58]
        - generic [ref=f3e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f3e60]:
        - generic [ref=f3e61]:
          - generic [ref=f3e65]:
            - strong [ref=f3e66]: 전용 로컬 서버 저장
            - paragraph [ref=f3e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f3e68]:
            - link "업무·검토 요약" [ref=f3e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f3e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f3e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f3e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f3e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f3e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f3e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f3e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f3e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f3e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f3e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 비용 가정 원장 편집" [ref=f3e80]:
            - heading "서버 비용 가정 원장 편집" [level=2] [ref=f3e81]
            - generic [ref=f3e85]:
              - strong [ref=f3e86]: 수동 가정 · 합성 원장
              - paragraph [ref=f3e87]: 입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지 않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
            - alert [ref=f3e88]: VALIDATION_FAILED · HTTP 422 · 요청 2af8dd2e-8e20-4a5f-805e-13cea00c2aa9 · 입력 보존
            - generic [ref=f3e89]:
              - text: 월간 API 비용 가정
              - textbox "월간 API 비용 가정" [ref=f3e90]: "-1"
            - generic [ref=f3e91]:
              - text: 비용 가정 설명
              - textbox "비용 가정 설명" [ref=f3e92]: 합성 문의 API 월간 비용 가정
            - paragraph [ref=f3e93]: 분류 model_api · 담당 finance · period_cost · KRW · 세금 exclude
            - button "비용 가정 원장 개정 저장" [disabled] [ref=f3e94]
            - button "현재 권한으로 비용 원장 다시 조회" [ref=f3e95] [cursor=pointer]
          - region "서버 고정 TC 검토" [ref=f3e96]:
            - heading "서버 고정 TC 검토" [level=2] [ref=f3e97]
            - generic [ref=f3e101]:
              - strong [ref=f3e102]: 합성 입력 · 실제 로컬 HTTP·DB 저장
              - paragraph [ref=f3e103]: 고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
            - generic [ref=f3e104]:
              - text: TC 검토 이름
              - textbox "TC 검토 이름" [ref=f3e105]: synthetic-set
            - generic [ref=f3e106]:
              - button "서버 TC 미리보기" [ref=f3e107] [cursor=pointer]
              - button "서버 TC 고정 저장" [disabled] [ref=f3e108]
            - generic [ref=f3e109]:
              - text: 저장 TC 실행 ID
              - textbox "저장 TC 실행 ID" [ref=f3e110]
            - button "서버 TC 실행 조회" [disabled] [ref=f3e111]
  - button "Open Next.js Dev Tools" [ref=f3e117] [cursor=pointer]
  - alert [ref=f3e121]
```

# Test source

```ts
  6   | const base = `/api/organizations/${org}/enterprise`
  7   | const root = '/enterprise/synthetic-server/screens'
  8   | const output = 'output/enterprise-ui-v6v7/final/evidence'
  9   | const screens = [
  10  |   'overview',
  11  |   'comparison',
  12  |   'service',
  13  |   'economics',
  14  |   'operations',
  15  |   'resources',
  16  |   'contracts',
  17  |   'portfolio',
  18  |   'reviews',
  19  |   'actuals',
  20  |   'product',
  21  | ] as const
  22  | interface Journal {
  23  |   method: string
  24  |   path: string
  25  |   query: string
  26  |   status: number
  27  |   key: string | null
  28  |   bodyHash: string
  29  |   responseHash: string
  30  | }
  31  | interface Stats {
  32  |   counts: Record<string, number>
  33  |   journal: Journal[]
  34  |   bootstrap: ServerWorkspaceBootstrap
  35  |   initialRunId: string
  36  |   dataDirectory: string
  37  | }
  38  | async function stats(request: APIRequestContext): Promise<Stats> {
  39  |   const r = await request.get('/__ui-fixture/stats', { headers })
  40  |   expect(r.status()).toBe(200)
  41  |   return r.json()
  42  | }
  43  | async function control(request: APIRequestContext, data: unknown) {
  44  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  45  |   expect(r.status(), await r.text()).toBe(200)
  46  | }
  47  | async function ready(page: Page, screen: string, query = '') {
  48  |   await page.goto(`${root}/${screen}${query}`)
  49  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  50  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  51  |     0,
  52  |   )
  53  |   await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
  54  | }
  55  | async function evidence(
  56  |   page: Page,
  57  |   request: APIRequestContext,
  58  |   name: string,
  59  |   details: unknown = null,
  60  | ) {
  61  |   await mkdir(output, { recursive: true })
  62  |   const s = await stats(request)
  63  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  64  |   await writeFile(
  65  |     `${output}/${name}.json`,
  66  |     JSON.stringify(
  67  |       {
  68  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  69  |         mode: 'synthetic',
  70  |         url: page.url(),
  71  |         viewport: page.viewportSize(),
  72  |         body: await page.locator('body').innerText(),
  73  |         controls: await page
  74  |           .locator('button,input,select,textarea,a[aria-current]')
  75  |           .evaluateAll((elements) =>
  76  |             elements.map((el) => ({
  77  |               tag: el.tagName,
  78  |               text: el.textContent,
  79  |               label: el.getAttribute('aria-label'),
  80  |               expanded: el.getAttribute('aria-expanded'),
  81  |               disabled: el.hasAttribute('disabled'),
  82  |               value:
  83  |                 el instanceof HTMLInputElement ||
  84  |                 el instanceof HTMLSelectElement ||
  85  |                 el instanceof HTMLTextAreaElement
  86  |                   ? el.value
  87  |                   : null,
  88  |             })),
  89  |           ),
  90  |         counts: s.counts,
  91  |         journal: s.journal,
  92  |         dataDirectory: s.dataDirectory,
  93  |         details,
  94  |       },
  95  |       null,
  96  |       2,
  97  |     ),
  98  |   )
  99  | }
  100 | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  101 |   await mkdir(output, { recursive: true })
  102 |   await writeFile(
  103 |     `${output}/${name}-assertion.json`,
  104 |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  105 |   )
> 106 |   expect.soft(pass, `${id}: ${name}`).toBe(true)
      |                                       ^ Error: UX06: empty-partial-full-actions
  107 | }
  108 | test.afterEach(async ({ request }) => {
  109 |   await control(request, {
  110 |     role: 'admin',
  111 |     memberStatus: 'active',
  112 |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  113 |     failure: false,
  114 |   })
  115 | })
  116 | 
  117 | test('V6 U01: 11 실제 화면을 다섯 viewport로 읽고 본문 넘침을 계측한다', async ({
  118 |   page,
  119 |   request,
  120 | }) => {
  121 |   test.setTimeout(600000)
  122 |   const rows = []
  123 |   for (const width of [320, 390, 768, 1440, 1920]) {
  124 |     await page.setViewportSize({ width, height: 900 })
  125 |     for (const screen of screens) {
  126 |       await ready(page, screen)
  127 |       const dimensions = await page.evaluate(() => ({
  128 |         width: innerWidth,
  129 |         body: document.body.scrollWidth,
  130 |         document: document.documentElement.scrollWidth,
  131 |       }))
  132 |       rows.push({ screen, ...dimensions })
  133 |       await fact(
  134 |         page,
  135 |         'U01',
  136 |         `layout-${width}-${screen}`,
  137 |         dimensions.document <= width && dimensions.body <= width,
  138 |         dimensions,
  139 |       )
  140 |       await evidence(page, request, `layout-${width}-${screen}`, dimensions)
  141 |     }
  142 |   }
  143 |   await writeFile(`${output}/layout-matrix.json`, JSON.stringify(rows, null, 2))
  144 | })
  145 | 
  146 | test('V6 U04: 200% CSS 확대·긴 한국어·회색조에서 핵심 본문을 계측한다', async ({
  147 |   page,
  148 |   request,
  149 | }) => {
  150 |   await page.setViewportSize({ width: 1440, height: 900 })
  151 |   const rows = []
  152 |   for (const screen of screens) {
  153 |     await ready(page, screen)
  154 |     // Chromium 실제 렌더링의 CSS zoom이다. 브라우저 toolbar 확대의 증거로 확대하지 않는다.
  155 |     await page.evaluate(() => {
  156 |       document.documentElement.style.zoom = '2'
  157 |       document.documentElement.style.filter = 'grayscale(1)'
  158 |     })
  159 |     const metrics = await page.evaluate(() => ({
  160 |       viewport: innerWidth,
  161 |       body: document.body.scrollWidth,
  162 |       document: document.documentElement.scrollWidth,
  163 |       zoom: getComputedStyle(document.documentElement).zoom,
  164 |     }))
  165 |     rows.push({ screen, ...metrics })
  166 |     await fact(
  167 |       page,
  168 |       'U04',
  169 |       `zoom-${screen}`,
  170 |       metrics.document <= metrics.viewport && metrics.body <= metrics.viewport,
  171 |       metrics,
  172 |     )
  173 |     await evidence(page, request, `zoom-${screen}`, metrics)
  174 |   }
  175 |   await ready(page, 'service')
  176 |   const long =
  177 |     '분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거 정정 검토 '
  178 |       .repeat(2)
  179 |       .trim()
  180 |       .slice(0, 95)
  181 |   await page.getByLabel('업무 이름', { exact: true }).fill(long)
  182 |   await page.getByRole('button', { name: '업무 개정 저장', exact: true }).click()
  183 |   await expect(page.getByTestId('service-revision')).toContainText(long)
  184 |   await page.evaluate(() => {
  185 |     document.documentElement.style.zoom = '2'
  186 |     document.documentElement.style.filter = 'grayscale(1)'
  187 |   })
  188 |   const metrics = await page.evaluate(() => ({
  189 |     width: innerWidth,
  190 |     scroll: document.documentElement.scrollWidth,
  191 |   }))
  192 |   await fact(page, 'U04', 'long-korean', metrics.scroll <= metrics.width, metrics)
  193 |   await evidence(page, request, 'long-korean', { long, metrics })
  194 |   await writeFile(`${output}/zoom-matrix.json`, JSON.stringify(rows, null, 2))
  195 | })
  196 | 
  197 | test('V6 UX02: 모바일 메뉴 Escape·현재 항목 재선택·초점 복귀 원래 oracle', async ({
  198 |   page,
  199 |   request,
  200 | }) => {
  201 |   await page.setViewportSize({ width: 390, height: 844 })
  202 |   await ready(page, 'overview')
  203 |   const menu = page.getByRole('button', { name: '전사 메뉴', exact: true })
  204 |   await menu.focus()
  205 |   await page.keyboard.press('Enter')
  206 |   await expect(menu).toHaveAttribute('aria-expanded', 'true')
```