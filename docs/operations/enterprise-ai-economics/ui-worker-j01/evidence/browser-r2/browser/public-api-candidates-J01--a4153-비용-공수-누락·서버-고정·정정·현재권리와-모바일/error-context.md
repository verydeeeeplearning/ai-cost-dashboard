# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-api-candidates.spec.ts >> J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일
- Location: test\e2e\enterprise-ui-v6v7\public-api-candidates.spec.ts:22:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-preview-perceptron/perceptron-mk1.5')
Expected substring: "미확인"
Received string:    "미리보기 · 전체 TCA 미산정 · PRICE_EFFECTIVE_DATE_UNCONFIRMED · 확인 부분 21 USD누락 category.personnel · price.3c4de606-6029-4410-8d0e-addb4e7c1400.applicability · public_price:3c4de606-6029-4410-8d0e-addb4e7c1400 · price.c7e0eb10-8df8-4ff0-beaf-1775f0da248d.applicability · public_price:c7e0eb10-8df8-4ff0-beaf-1775f0da248d · human-review · retry-usage공개 후보 TC 고정 · perceptron/perceptron-mk1.5"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-preview-perceptron/perceptron-mk1.5') with timeout 30000ms
  - waiting for getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-preview-perceptron/perceptron-mk1.5')
    50 × locator resolved to <div data-testid="public-preview-perceptron/perceptron-mk1.5">…</div>
       - unexpected value "미리보기 · 전체 TCA 미산정 · PRICE_EFFECTIVE_DATE_UNCONFIRMED · 확인 부분 21 USD누락 category.personnel · price.3c4de606-6029-4410-8d0e-addb4e7c1400.applicability · public_price:3c4de606-6029-4410-8d0e-addb4e7c1400 · price.c7e0eb10-8df8-4ff0-beaf-1775f0da248d.applicability · public_price:c7e0eb10-8df8-4ff0-beaf-1775f0da248d · human-review · retry-usage공개 후보 TC 고정 · perceptron/perceptron-mk1.5"

```

```yaml
- paragraph: 미리보기 · 전체 TCA 미산정 · PRICE_EFFECTIVE_DATE_UNCONFIRMED · 확인 부분 21 USD
- paragraph: 누락 category.personnel · price.3c4de606-6029-4410-8d0e-addb4e7c1400.applicability · public_price:3c4de606-6029-4410-8d0e-addb4e7c1400 · price.c7e0eb10-8df8-4ff0-beaf-1775f0da248d.applicability · public_price:c7e0eb10-8df8-4ff0-beaf-1775f0da248d · human-review · retry-usage
- button "공개 후보 TC 고정 · perceptron/perceptron-mk1.5"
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
  28  |   const b = (await (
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
> 77  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText('미확인')
      |                                                                           ^ Error: expect(locator).toContainText(expected) failed
  78  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  79  |       'human-review',
  80  |     )
  81  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  82  |       'retry-usage',
  83  |     )
  84  |     const count = (await stats(request)).counts.tca
  85  |     await button(page, `공개 후보 TC 고정 · ${name}`).evaluate((el: HTMLButtonElement) => {
  86  |       el.click()
  87  |       el.click()
  88  |     })
  89  |     await expect(panel(page, name).getByTestId(`public-fixed-${name}`)).toContainText(
  90  |       `직접비 부분금액 ${index === 0 ? '21' : '270'} USD`,
  91  |     )
  92  |     expect((await stats(request)).counts.tca).toBe(count + 1)
  93  |     const inputPriceId = fixed.observations.find(
  94  |       (o) => o.price.modelId === name && o.price.dimension === 'input_token',
  95  |     )!.price.id
  96  |     const runId = await page.evaluate(
  97  |       (id) => sessionStorage.getItem(`enterprise-server-ref:publicApiRun-${id}`),
  98  |       inputPriceId,
  99  |     )
  100 |     const run = await request.get(`${root}/tca-evaluations/${runId}?dataMode=demo`, { headers })
  101 |     expect(run.status()).toBe(200)
  102 |     const view = (await run.json()) as TcaEvaluationView
  103 |     expect(view.document?.result.claimEligibility).toEqual({
  104 |       boundaryTotal: false,
  105 |       realizedSavings: false,
  106 |     })
  107 |     original.push(view)
  108 |   }
  109 |   await page.screenshot({ path: resolve(output, 'same-20000-desktop.png'), fullPage: true })
  110 |   const countBeforeVisit = (await stats(request)).counts
  111 |   await page
  112 |     .getByRole('navigation', { name: '서버 11개 화면' })
  113 |     .getByRole('link', { name: '비용·경제성', exact: true })
  114 |     .click()
  115 |   await page.waitForURL('**/screens/economics**')
  116 |   await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
  117 |     '직접비 부분금액 270 USD',
  118 |   )
  119 |   await page.reload()
  120 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  121 |     '직접비 부분금액 21 USD',
  122 |   )
  123 |   expect((await stats(request)).counts).toEqual(countBeforeVisit)
  124 |   await page.getByLabel('문의 초안 건수').fill('10000')
  125 |   await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  126 |   await page.getByRole('dialog').press('Escape')
  127 |   expect((await stats(request)).counts).toEqual(countBeforeVisit)
  128 |   await save(names[0])
  129 |   await expect(panel(page, names[0])).toContainText('20000000 input_token / 5000000 output_token')
  130 |   await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  131 |   await expect(panel(page, names[0]).getByTestId(`public-preview-${names[0]}`)).toBeVisible()
  132 |   await button(page, `공개 후보 TC 고정 · ${names[0]}`).click()
  133 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  134 |     '직접비 부분금액 10.5 USD',
  135 |   )
  136 |   for (const v of original)
  137 |     expect(
  138 |       await (
  139 |         await request.get(`${root}/tca-evaluations/${v.runId}?dataMode=demo`, { headers })
  140 |       ).json(),
  141 |     ).toEqual(v)
  142 |   await control(request, { process: 'denied' })
  143 |   const deniedBefore = (await stats(request)).counts
  144 |   await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  145 |   await expect(page.getByRole('alert').filter({ hasText: 'HTTP 403' })).toBeVisible()
  146 |   expect((await stats(request)).counts).toEqual(deniedBefore)
  147 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  148 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  149 |     '직접비 부분금액 10.5 USD',
  150 |   )
  151 |   expect(await (await request.get(publicPath, { headers })).json()).toEqual(fixed)
  152 |   await control(request, { read: 'denied' })
  153 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  154 |   await expect(page.getByRole('alert').filter({ hasText: 'HTTP 403' })).toBeVisible()
  155 |   await expect(page.getByTestId(`public-fixed-${names[0]}`)).toHaveCount(0)
  156 |   const masked = await request.get(`${root}/tca-evaluations/${original[0]!.runId}?dataMode=demo`, {
  157 |     headers,
  158 |   })
  159 |   expect(await masked.json()).toMatchObject({
  160 |     access: 'restricted',
  161 |     document: null,
  162 |     sourceWarnings: [],
  163 |   })
  164 |   await control(request, { read: 'allowed', process: 'allowed' })
  165 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  166 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  167 |     '직접비 부분금액 10.5 USD',
  168 |   )
  169 |   await page.setViewportSize({ width: 390, height: 844 })
  170 |   await page.reload()
  171 |   await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
  172 |     '직접비 부분금액 270 USD',
  173 |   )
  174 |   await page
  175 |     .getByRole('navigation', { name: '서버 11개 화면' })
  176 |     .getByRole('link', { name: '업무 정의·요구 조건', exact: true })
  177 |     .click()
```