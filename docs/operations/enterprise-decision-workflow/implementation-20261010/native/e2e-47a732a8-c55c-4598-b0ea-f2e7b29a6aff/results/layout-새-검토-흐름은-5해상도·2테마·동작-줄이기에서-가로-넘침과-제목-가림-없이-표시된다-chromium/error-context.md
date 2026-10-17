# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> 새 검토 흐름은 5해상도·2테마·동작 줄이기에서 가로 넘침과 제목 가림 없이 표시된다
- Location: test\e2e\layout.spec.ts:12:5

# Error details

```
Error: expect(locator).toBeInViewport() failed

Locator:  getByRole('heading', { level: 1 }).first()
Expected: in viewport
Received: viewport ratio 0
Timeout:  5000ms

Call log:
  - Expect "toBeInViewport" getByRole('heading', { level: 1 }).first() with timeout 5000ms
  - waiting for getByRole('heading', { level: 1 }).first()
    14 × locator resolved to <h1 id="_r_7_" class="report-brief_title__fAn_v">임원 요약</h1>
       - unexpected value "viewport ratio 0"

```

```yaml
- heading "임원 요약" [level=1]
```

# Test source

```ts
  1   | import { openExample } from '../support/example-page'
  2   | import { expect, test, type Locator, type Page } from '@playwright/test'
  3   | import { mkdir } from 'node:fs/promises'
  4   | import { resolve } from 'node:path'
  5   | 
  6   | const WIDE_VIEWPORTS = [
  7   |   { name: '1920×1080', width: 1920, height: 1080 },
  8   |   { name: '2560×1440', width: 2560, height: 1440 },
  9   |   { name: '1440×900', width: 1440, height: 900 },
  10  | ] as const
  11  | 
  12  | test('새 검토 흐름은 5해상도·2테마·동작 줄이기에서 가로 넘침과 제목 가림 없이 표시된다', async ({
  13  |   page,
  14  | }) => {
  15  |   test.setTimeout(180_000)
  16  |   const directory = resolve('captures/decision-workflow/dw7-3/local')
  17  |   await mkdir(directory, { recursive: true })
  18  |   const screens = [
  19  |     ['home', '/', () => page.getByRole('heading', { name: '검토할 안을 선택한다', exact: true })],
  20  |     [
  21  |       'workloads',
  22  |       '/workloads',
  23  |       () => page.getByRole('heading', { name: '업무·조건', exact: true }),
  24  |     ],
  25  |     ['models', '/models', () => page.getByRole('table', { name: '모델별 성능과 비용' })],
  26  |     [
  27  |       'hardware',
  28  |       '/hardware?example=1',
  29  |       () => page.getByRole('region', { name: 'GPU 하드웨어 곡선' }),
  30  |     ],
  31  |     ['cost', '/mix?example=1', () => page.getByTestId('mix-results')],
  32  |     [
  33  |       'improvements',
  34  |       '/experiments?example=1',
  35  |       () => page.getByRole('region', { name: '실험 설정' }),
  36  |     ],
  37  |     ['brief', '/report/brief?example=1', () => page.getByRole('article', { name: '임원 요약' })],
  38  |   ] as const
  39  |   for (const colorScheme of ['light', 'dark'] as const) {
  40  |     await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
  41  |     for (const [width, height] of [
  42  |       [1920, 1080],
  43  |       [2560, 1440],
  44  |       [1440, 900],
  45  |       [1536, 864],
  46  |       [390, 844],
  47  |     ] as const) {
  48  |       await page.setViewportSize({ width, height })
  49  |       for (const [name, path, ready] of screens) {
  50  |         await page.goto(path)
  51  |         await expect(ready()).toBeVisible()
  52  |         if (name === 'workloads') {
  53  |           await page
  54  |             .getByRole('combobox', { name: '견적 방식', exact: true })
  55  |             .selectOption('enterprise')
  56  |           await page
  57  |             .getByRole('textbox', { name: /년차 직원 수/ })
  58  |             .first()
  59  |             .fill('123')
  60  |         }
  61  |         expect(
  62  |           await page.evaluate(
  63  |             () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  64  |           ),
  65  |           `${name} ${colorScheme} ${width}`,
  66  |         ).toBeLessThanOrEqual(0)
  67  |         const heading = page.getByRole('heading', { level: 1 }).first()
> 68  |         await expect(heading).toBeInViewport()
      |                               ^ Error: expect(locator).toBeInViewport() failed
  69  |         expect(
  70  |           await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
  71  |         ).toBe(true)
  72  |         const button = page.getByRole('button').first()
  73  |         if (await button.count())
  74  |           expect(
  75  |             await button.evaluate((element) => getComputedStyle(element).transitionDuration),
  76  |           ).toBe('0s')
  77  |         await page.screenshot({
  78  |           path: resolve(directory, `${name}-${colorScheme}-${width}x${height}.png`),
  79  |           fullPage: true,
  80  |         })
  81  |       }
  82  |     }
  83  |   }
  84  | })
  85  | 
  86  | const ROUTES: readonly { readonly path: string; readonly ready: (page: Page) => Locator }[] = [
  87  |   { path: '/', ready: (page) => page.getByRole('region', { name: '추천 조합' }) },
  88  |   { path: '/mix', ready: (page) => page.getByTestId('mix-results') },
  89  |   { path: '/crossover', ready: (page) => page.getByRole('group', { name: '연차 사용량' }) },
  90  |   {
  91  |     path: '/hardware',
  92  |     ready: (page) => page.getByRole('region', { name: 'GPU 하드웨어 곡선' }),
  93  |   },
  94  |   { path: '/models', ready: (page) => page.getByRole('table', { name: '모델별 성능과 비용' }) },
  95  |   { path: '/experiments', ready: (page) => page.getByRole('region', { name: '실험 설정' }) },
  96  |   { path: '/catalog', ready: (page) => page.getByRole('table', { name: '모델 목록' }) },
  97  |   {
  98  |     path: '/report',
  99  |     ready: (page) => page.getByRole('heading', { level: 1, name: '비용 검토 보고서' }),
  100 |   },
  101 |   {
  102 |     path: '/report/brief',
  103 |     ready: (page) => page.getByRole('heading', { level: 1, name: '임원 요약' }),
  104 |   },
  105 | ]
  106 | 
  107 | interface Box {
  108 |   readonly left: number
  109 |   readonly right: number
  110 |   readonly top: number
  111 |   readonly width: number
  112 |   readonly height: number
  113 | }
  114 | 
  115 | interface LayoutMetrics {
  116 |   readonly scrollWidth: number
  117 |   readonly clientWidth: number
  118 |   readonly nav: Box
  119 |   readonly bar: Box
  120 |   readonly main: Box
  121 |   /** 본문의 좌우 여백을 뺀 폭이다. */
  122 |   readonly contentWidth: number
  123 |   readonly paddingInline: number
  124 |   readonly childWidths: readonly number[]
  125 | }
  126 | 
  127 | /** 공통 틀의 배치를 측정한다. 픽셀 비교 대신 요소의 위치와 폭을 비교한다. */
  128 | async function measure(page: Page): Promise<LayoutMetrics> {
  129 |   return page.evaluate(() => {
  130 |     const box = (element: Element | null): Box => {
  131 |       const rect = element?.getBoundingClientRect()
  132 |       return {
  133 |         left: rect?.left ?? Number.NaN,
  134 |         right: rect?.right ?? Number.NaN,
  135 |         top: rect?.top ?? Number.NaN,
  136 |         width: rect?.width ?? Number.NaN,
  137 |         height: rect?.height ?? Number.NaN,
  138 |       }
  139 |     }
  140 |     const main = document.querySelector('main')
  141 |     const style = main === null ? undefined : getComputedStyle(main)
  142 |     const paddingInline =
  143 |       style === undefined
  144 |         ? Number.NaN
  145 |         : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
  146 |     return {
  147 |       scrollWidth: document.documentElement.scrollWidth,
  148 |       clientWidth: document.documentElement.getBoundingClientRect().width,
  149 |       nav: box(document.querySelector('nav[aria-label="화면"]')),
  150 |       bar: box(document.querySelector('header[aria-label="시나리오 정보"]')),
  151 |       main: box(main),
  152 |       contentWidth: (main?.clientWidth ?? Number.NaN) - paddingInline,
  153 |       paddingInline,
  154 |       childWidths: Array.from(main?.children ?? []).map(
  155 |         (child) => child.getBoundingClientRect().width,
  156 |       ),
  157 |     }
  158 |   })
  159 | }
  160 | 
  161 | test.describe('넓은 화면 공통 틀', () => {
  162 |   for (const viewport of WIDE_VIEWPORTS) {
  163 |     for (const route of ROUTES) {
  164 |       test(`${viewport.name} ${route.path}: 가로 넘침 없이 이동 막대 오른쪽의 전체 폭을 사용한다`, async ({
  165 |         page,
  166 |       }) => {
  167 |         await page.setViewportSize({ width: viewport.width, height: viewport.height })
  168 |         await openExample(page, route.path)
```