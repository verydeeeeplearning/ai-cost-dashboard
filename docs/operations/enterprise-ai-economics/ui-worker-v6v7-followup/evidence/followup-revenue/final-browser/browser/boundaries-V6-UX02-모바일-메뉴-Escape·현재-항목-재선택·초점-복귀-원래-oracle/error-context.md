# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: boundaries.spec.ts >> V6 UX02: 모바일 메뉴 Escape·현재 항목 재선택·초점 복귀 원래 oracle
- Location: test\e2e\enterprise-ui-v6v7\boundaries.spec.ts:218:5

# Error details

```
Error: UX02: mobile-escape-return

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: UX02: mobile-current-reselect

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e2]:
    - link "본문으로 이동" [ref=e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e4]:
      - button "전사 메뉴" [expanded] [ref=e5]
      - generic [ref=e8]: 업무·검토 요약
      - generic [ref=e9]:
        - link "전사 현황" [active] [ref=e10] [cursor=pointer]:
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
    - generic [ref=e42]:
      - banner [ref=e43]:
        - generic [ref=e44]:
          - generic [ref=e45]:
            - heading "업무·검토 요약" [level=1] [ref=e46]
            - generic [ref=e47]: 합성 시연 데이터
          - paragraph [ref=e48]: 합성 자료 · 로컬 서버 고정 개정
        - button "검토안 고정" [disabled] [ref=e49]
        - generic [ref=e50]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e51]:
        - generic [ref=e52]:
          - generic [ref=e56]:
            - strong [ref=e57]: 전용 로컬 서버 저장
            - paragraph [ref=e58]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e59]:
            - link "업무·검토 요약" [ref=e60] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e61] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e62] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e63] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e64] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e65] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e66] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e67] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e68] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 업무 요약" [ref=e71]:
            - heading "서버 업무 요약" [level=2] [ref=e72]
            - button "현재 서버 업무 목록 조회" [ref=e73] [cursor=pointer]
            - region "실제 서버 업무 목록 가로 스크롤" [ref=e74]:
              - table "실제 서버 업무 목록" [ref=e75]:
                - rowgroup [ref=e76]:
                  - row [ref=e77]:
                    - columnheader "업무" [ref=e78]
                    - columnheader "상태" [ref=e79]
                    - columnheader "고정 개정" [ref=e80]
                    - columnheader "세대" [ref=e81]
                - rowgroup [ref=e82]:
                  - row [ref=e83]:
                    - rowheader "업무 분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거 정정 검토 분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거" [ref=e84]
                    - cell "상태 proposed" [ref=e85]
                    - cell "고정 개정 9c9db17d-c1b0-4e19-a017-63a450a58720" [ref=e86]
                    - cell "세대 2" [ref=e87]
                  - row [ref=e88]:
                    - rowheader "업무 PF-Q4 B 집중 지원" [ref=e89]
                    - cell "상태 proposed" [ref=e90]
                    - cell "고정 개정 5f168b3a-93b7-4e98-8246-580928a7dff1" [ref=e91]
                    - cell "세대 1" [ref=e92]
                  - row [ref=e93]:
                    - rowheader "업무 관측 교차검증 합성 업무" [ref=e94]
                    - cell "상태 proposed" [ref=e95]
                    - cell "고정 개정 fa83fd67-5557-4b35-9942-cfba435e055d" [ref=e96]
                    - cell "세대 1" [ref=e97]
                  - row [ref=e98]:
                    - rowheader "업무 PF-Q4 C 개발 업무 지원" [ref=e99]
                    - cell "상태 proposed" [ref=e100]
                    - cell "고정 개정 15c49d30-12ad-48ca-a8a4-2294a7b08353" [ref=e101]
                    - cell "세대 1" [ref=e102]
                  - row [ref=e103]:
                    - rowheader "업무 PF-Q4 A 상담 초안 실증" [ref=e104]
                    - cell "상태 proposed" [ref=e105]
                    - cell "고정 개정 0aa80714-e44f-4e71-8868-906226dd9f6f" [ref=e106]
                    - cell "세대 1" [ref=e107]
                  - row [ref=e108]:
                    - rowheader "업무 PF-Q4 S 공통 평가 기반" [ref=e109]
                    - cell "상태 proposed" [ref=e110]
                    - cell "고정 개정 201c3dc1-b422-438a-be85-721e7c4d24c4" [ref=e111]
                    - cell "세대 1" [ref=e112]
  - button "Open Next.js Dev Tools" [ref=e118] [cursor=pointer]
  - alert [ref=e122]
```

# Test source

```ts
  6   | const base = `/api/organizations/${org}/enterprise`
  7   | const root = '/enterprise/synthetic-server/screens'
  8   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`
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
      |                                       ^ Error: UX02: mobile-current-reselect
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
  175 |   const initial = await stats(request)
  176 |   await ready(page, 'economics', `?tcaRun=${initial.initialRunId}`)
  177 |   await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).toBeVisible()
  178 |   await page.evaluate(() => {
  179 |     document.documentElement.style.zoom = '2'
  180 |     document.documentElement.style.filter = 'grayscale(1)'
  181 |   })
  182 |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText('KRW')
  183 |   await evidence(page, request, 'zoom-fixed-money', {
  184 |     method: 'CSS zoom 2; browser toolbar unsupported in headless',
  185 |     runId: initial.initialRunId,
  186 |   })
  187 |   await ready(page, 'service')
  188 |   await expect(page.getByTestId('service-revision')).toBeVisible()
  189 |   const long =
  190 |     '분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거 정정 검토 '
  191 |       .repeat(2)
  192 |       .trim()
  193 |       .slice(0, 95)
  194 |   await page.getByLabel('업무 이름', { exact: true }).fill(long)
  195 |   await page.getByRole('button', { name: '업무 개정 저장', exact: true }).click()
  196 |   await expect(page.getByTestId('service-revision')).toBeVisible()
  197 |   await expect(page.getByLabel('업무 이름', { exact: true })).toHaveValue(long)
  198 |   const b = await stats(request)
  199 |   const saved = await request.get(
  200 |     `${base}/services/${b.bootstrap.operatingService.service.id}?dataMode=demo`,
  201 |     { headers },
  202 |   )
  203 |   expect(saved.status()).toBe(200)
  204 |   expect((await saved.json()).revision.name).toBe(long)
  205 |   await page.evaluate(() => {
  206 |     document.documentElement.style.zoom = '2'
```