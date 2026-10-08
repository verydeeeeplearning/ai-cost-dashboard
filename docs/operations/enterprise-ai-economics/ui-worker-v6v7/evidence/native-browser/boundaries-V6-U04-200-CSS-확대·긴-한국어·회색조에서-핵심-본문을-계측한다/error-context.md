# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: boundaries.spec.ts >> V6 U04: 200% CSS 확대·긴 한국어·회색조에서 핵심 본문을 계측한다
- Location: test\e2e\enterprise-ui-v6v7\boundaries.spec.ts:146:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('service-revision')
Expected substring: "분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거 정정 검토 분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거"
Received string:    "업무 a6b400c8-4479-4bff-a9c5-cedf108d02d9 · 개정 a7c5fc33-b049-40fd-9143-3fba7fd78950 · 세대 2 · 상태 proposed · 채택 정의 없음"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByTestId('service-revision') with timeout 30000ms
  - waiting for getByTestId('service-revision')
    2 × locator resolved to <p data-testid="service-revision">…</p>
      - unexpected value "업무 a6b400c8-4479-4bff-a9c5-cedf108d02d9 · 개정 48dd44b8-f025-44ae-8101-8687c6d0cecd · 세대 1 · 상태 proposed · 채택 정의 없음"
    60 × locator resolved to <p data-testid="service-revision">…</p>
       - unexpected value "업무 a6b400c8-4479-4bff-a9c5-cedf108d02d9 · 개정 a7c5fc33-b049-40fd-9143-3fba7fd78950 · 세대 2 · 상태 proposed · 채택 정의 없음"

```

```yaml
- paragraph: 업무 a6b400c8-4479-4bff-a9c5-cedf108d02d9 · 개정 a7c5fc33-b049-40fd-9143-3fba7fd78950 · 세대 2 · 상태 proposed · 채택 정의 없음
```

# Test source

```ts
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
  106 |   expect.soft(pass, `${id}: ${name}`).toBe(true)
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
> 183 |   await expect(page.getByTestId('service-revision')).toContainText(long)
      |                                                      ^ Error: expect(locator).toContainText(expected) failed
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
  207 |   await page.keyboard.press('Escape')
  208 |   const escaped = (await menu.getAttribute('aria-expanded')) === 'false'
  209 |   const returned = await menu.evaluate((el) => el === document.activeElement)
  210 |   await fact(page, 'UX02', 'mobile-escape-return', escaped && returned, { escaped, returned })
  211 |   await evidence(page, request, 'mobile-escape-return')
  212 |   if (!escaped) await menu.click()
  213 |   await menu.click()
  214 |   await page.getByRole('link', { name: '전사 현황', exact: true }).click()
  215 |   const closed = (await menu.getAttribute('aria-expanded')) === 'false'
  216 |   await fact(page, 'UX02', 'mobile-current-reselect', closed, { closed })
  217 |   await evidence(page, request, 'mobile-current-reselect')
  218 | })
  219 | 
  220 | test('V6 TC: 키보드 취소·한 번 저장·재방문·비용 입력 오류·빈/부분/전체 행동 원래 oracle', async ({
  221 |   page,
  222 |   request,
  223 | }) => {
  224 |   await ready(page, 'economics')
  225 |   const before = (await stats(request)).counts
  226 |   const name = page.getByLabel('TC 검토 이름')
  227 |   await name.fill('V6-J01-fixed')
  228 |   await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  229 |   const freeze = page.getByRole('button', { name: '서버 TC 고정 저장', exact: true })
  230 |   await expect(freeze).toBeEnabled()
  231 |   await freeze.focus()
  232 |   await page.keyboard.press('Enter')
  233 |   await expect(page.getByRole('dialog')).toBeVisible()
  234 |   await page.keyboard.press('Escape')
  235 |   await expect(page.getByRole('dialog')).not.toBeVisible()
  236 |   const focused = await freeze.evaluate((el) => el === document.activeElement)
  237 |   await fact(page, 'U03', 'tc-modal-focus-return', focused, { focused })
  238 |   expect((await stats(request)).counts).toEqual(before)
  239 |   await freeze.click()
  240 |   await page
  241 |     .getByRole('button', { name: '고정 저장 확인', exact: true })
  242 |     .evaluate((el: HTMLButtonElement) => {
  243 |       el.click()
  244 |       el.click()
  245 |     })
  246 |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  247 |   expect((await stats(request)).counts.tca).toBe(before.tca! + 1)
  248 |   const fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
  249 |     url = page.url(),
  250 |     runId = new URL(url).searchParams.get('tcaRun')!
  251 |   const result = await request.get(`${base}/tca-evaluations/${runId}?dataMode=demo`, { headers })
  252 |   expect(result.status()).toBe(200)
  253 |   const fixed = await result.json()
  254 |   await evidence(page, request, 'tc-fixed', { fixed, cancelledCounts: before })
  255 |   await name.fill('고정 뒤 편집 초안')
  256 |   expect(await page.getByTestId('tca-fingerprint').innerText()).toBe(fingerprint)
  257 |   await page.reload()
  258 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  259 |   await page.goto(`${root}/operations`)
  260 |   await page.goBack()
  261 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  262 |   await evidence(page, request, 'tc-deeplink-revisit', { runId, fingerprint })
  263 |   const amount = page.getByLabel('월간 API 비용 가정'),
  264 |     lastValid = await amount.inputValue()
  265 |   await amount.fill('-1')
  266 |   await page.getByRole('button', { name: '비용 가정 원장 개정 저장', exact: true }).click()
  267 |   await expect(page.locator('p[role=alert]')).toBeVisible()
  268 |   const fieldError = (await amount.getAttribute('aria-invalid')) === 'true',
  269 |     preserved = (await amount.inputValue()) === lastValid
  270 |   await fact(
  271 |     page,
  272 |     'UX04',
  273 |     'invalid-last-valid',
  274 |     { fieldError, preserved }.fieldError && preserved,
  275 |     {
  276 |       lastValid,
  277 |       fieldError,
  278 |       preserved,
  279 |       current: await amount.inputValue(),
  280 |       alert: await page.locator('p[role=alert]').innerText(),
  281 |     },
  282 |   )
  283 |   await fact(
```