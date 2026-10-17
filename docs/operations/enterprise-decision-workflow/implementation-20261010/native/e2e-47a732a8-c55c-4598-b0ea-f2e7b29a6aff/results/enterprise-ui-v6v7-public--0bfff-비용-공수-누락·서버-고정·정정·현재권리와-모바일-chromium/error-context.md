# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\public-api-candidates.spec.ts >> J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일
- Location: test\e2e\enterprise-ui-v6v7\public-api-candidates.spec.ts:22:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
  5   | import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
  6   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  7   | const names = ['perceptron/perceptron-mk1.5', 'fireworks/ember-1'] as const
  8   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' }
  9   | const output = resolve(
  10  |   process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j01-followup/browser-r1',
  11  |   'public-api-candidates',
  12  | )
  13  | const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
  14  | const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
  15  | async function stats(request: APIRequestContext) {
  16  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  17  | }
  18  | async function control(request: APIRequestContext, permissions: object) {
  19  |   const r = await request.post('/__ui-fixture/j01-control', { headers, data: { permissions } })
  20  |   expect(r.status()).toBe(200)
  21  | }
  22  | test('J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일', async ({
  23  |   page,
  24  |   request,
  25  | }) => {
  26  |   test.setTimeout(300000)
  27  |   await mkdir(output, { recursive: true })
> 28  |   const b = (await (
      |              ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  29  |     await request.get('/__ui-fixture/bootstrap')
  30  |   ).json()) as ServerWorkspaceBootstrap
  31  |   expect(b.publicApi).toBeTruthy()
  32  |   const publicPath = `/api/catalog/releases/${b.publicApi!.releaseId}/prices`
  33  |   const publicResponse = await request.get(publicPath, { headers })
  34  |   expect(publicResponse.status()).toBe(200)
  35  |   expect(publicResponse.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  36  |   const fixed = (await publicResponse.json()) as PublishedPriceObservationData
  37  |   expect(fixed.observations).toHaveLength(4)
  38  |   expect(new Set(fixed.observations.map((o) => o.price.modelId))).toEqual(new Set(names))
  39  |   expect(
  40  |     fixed.observations.every(
  41  |       (o) => o.price.region === null && o.price.effectiveDateStatus === 'unknown',
  42  |     ),
  43  |   ).toBe(true)
  44  |   const network: { method: string; url: string; body: unknown }[] = [],
  45  |     errors: string[] = []
  46  |   page.on('pageerror', (e) => errors.push(e.message))
  47  |   page.on('request', (r) => {
  48  |     if (r.url().includes('/enterprise/tca-') && r.method() === 'POST')
  49  |       network.push({ method: r.method(), url: r.url(), body: r.postDataJSON() })
  50  |   })
  51  |   await page.goto('/enterprise/synthetic-server/screens/service')
  52  |   await expect(panel(page, names[0])).toBeVisible()
  53  |   await expect(page.getByLabel('문의 초안 건수')).toHaveValue('20000')
  54  |   await expect(panel(page, names[0])).toContainText('백만 토큰 입력 0.15 / 출력 1.5 USD')
  55  |   await expect(panel(page, names[1])).toContainText('백만 토큰 입력 3 / 출력 15 USD')
  56  |   const beforeCancel = await stats(request)
  57  |   await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  58  |   await button(page, '공개 후보 저장 취소').click()
  59  |   expect((await stats(request)).counts).toEqual(beforeCancel.counts)
  60  |   const writeStart = network.length
  61  |   const save = async (name: string) => {
  62  |     await button(page, `공개 후보 수량 저장 · ${name}`).click()
  63  |     await button(page, '공개 후보 새 개정 저장').evaluate((el: HTMLButtonElement) => {
  64  |       el.click()
  65  |       el.click()
  66  |       el.click()
  67  |     })
  68  |     await expect(panel(page, name).getByTestId(`public-ledger-${name}`)).toBeVisible()
  69  |   }
  70  |   await save(names[0])
  71  |   await save(names[1])
  72  |   expect(network.slice(writeStart).filter((x) => /tca-ledgers$/.test(x.url))).toHaveLength(2)
  73  |   const root = `/api/organizations/${b.scenario.tca.organizationId}/enterprise`
  74  |   const original: TcaEvaluationView[] = []
  75  |   for (const [index, name] of names.entries()) {
  76  |     await button(page, `공개 후보 TC 미리보기 · ${name}`).click()
  77  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  78  |       'PRICE_EFFECTIVE_DATE_UNCONFIRMED',
  79  |     )
  80  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  81  |       'human-review',
  82  |     )
  83  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  84  |       'retry-usage',
  85  |     )
  86  |     const count = (await stats(request)).counts.tca
  87  |     await button(page, `공개 후보 TC 고정 · ${name}`).evaluate((el: HTMLButtonElement) => {
  88  |       el.click()
  89  |       el.click()
  90  |     })
  91  |     await expect(panel(page, name).getByTestId(`public-fixed-${name}`)).toContainText(
  92  |       `직접비 부분금액 ${index === 0 ? '21' : '270'} USD`,
  93  |     )
  94  |     expect((await stats(request)).counts.tca).toBe(count + 1)
  95  |     const inputPriceId = fixed.observations.find(
  96  |       (o) => o.price.modelId === name && o.price.dimension === 'input_token',
  97  |     )!.price.id
  98  |     const runId = await page.evaluate(
  99  |       (id) => sessionStorage.getItem(`enterprise-server-ref:publicApiRun-${id}`),
  100 |       inputPriceId,
  101 |     )
  102 |     const run = await request.get(`${root}/tca-evaluations/${runId}?dataMode=demo`, { headers })
  103 |     expect(run.status()).toBe(200)
  104 |     const view = (await run.json()) as TcaEvaluationView
  105 |     expect(view.document?.result.total.status).toBe('unknown')
  106 |     expect(view.document?.result.claimEligibility).toEqual({
  107 |       boundaryTotal: false,
  108 |       realizedSavings: false,
  109 |     })
  110 |     original.push(view)
  111 |   }
  112 |   await page.screenshot({ path: resolve(output, 'same-20000-desktop.png'), fullPage: true })
  113 |   const countBeforeVisit = (await stats(request)).counts
  114 |   await page
  115 |     .getByRole('navigation', { name: '서버 11개 화면' })
  116 |     .getByRole('link', { name: '비용·경제성', exact: true })
  117 |     .click()
  118 |   await page.waitForURL('**/screens/economics**')
  119 |   await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
  120 |     '직접비 부분금액 270 USD',
  121 |   )
  122 |   await page.reload()
  123 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  124 |     '직접비 부분금액 21 USD',
  125 |   )
  126 |   expect((await stats(request)).counts).toEqual(countBeforeVisit)
  127 |   await page.getByLabel('문의 초안 건수').fill('10000')
  128 |   await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
```