# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\customer-review-server.spec.ts >> J08 초기 입력서만 실제 서버 저장·응답유실 같은UUID재시도·현재권한·재방문·mock분리·모바일
- Location: test\e2e\enterprise-ui-v6v7\customer-review-server.spec.ts:46:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
  5   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  6   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise/customer-reviews'
  7   | const disabled = process.env.ENTERPRISE_UI_CUSTOMER_REVIEW_TEST === 'disabled'
  8   | const output = resolve(
  9   |   process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j08-followup/browser',
  10  |   'customer-review-server',
  11  | )
  12  | async function stats(request: APIRequestContext) {
  13  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  14  | }
  15  | test('J08 초기 입력서 writer 비활성은 actual Next 422이며 서버·브라우저 내부값을 만들지 않는다', async ({
  16  |   page,
  17  |   request,
  18  | }) => {
  19  |   test.skip(!disabled, '비활성 writer 격리 프로세스 전용')
  20  |   await mkdir(output, { recursive: true })
  21  |   const before = await stats(request)
  22  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  23  |   const panel = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  24  |   await expect(
  25  |     panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  26  |   ).toBeEnabled()
  27  |   await panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  28  |   await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  29  |   await expect(panel.getByRole('alert')).toContainText('HTTP 422')
  30  |   expect((await stats(request)).counts).toEqual(before.counts)
  31  |   await writeFile(
  32  |     resolve(output, 'disabled-proof.json'),
  33  |     JSON.stringify(
  34  |       {
  35  |         before: before.counts,
  36  |         after: (await stats(request)).counts,
  37  |         status: 422,
  38  |         writer: 'false; process-only; default unchanged',
  39  |         transport: (await stats(request)).journal.filter((x: { path: string }) => x.path === base),
  40  |       },
  41  |       null,
  42  |       2,
  43  |     ) + '\n',
  44  |   )
  45  | })
  46  | test('J08 초기 입력서만 실제 서버 저장·응답유실 같은UUID재시도·현재권한·재방문·mock분리·모바일', async ({
  47  |   page,
  48  |   request,
  49  | }) => {
  50  |   test.skip(disabled, '활성 writer 합성 프로세스 전용')
  51  |   test.setTimeout(300000)
  52  |   await mkdir(output, { recursive: true })
> 53  |   const before = await stats(request),
      |                  ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  54  |     network: { key: string | null; body: unknown }[] = []
  55  |   page.on('request', (r) => {
  56  |     if (r.method() === 'POST' && new URL(r.url()).pathname === base)
  57  |       network.push({ key: r.headers()['idempotency-key'] ?? null, body: r.postDataJSON() })
  58  |   })
  59  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  60  |   const panel = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true }),
  61  |     open = panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true })
  62  |   await expect(open).toBeEnabled()
  63  |   await open.click()
  64  |   await page.getByRole('button', { name: '서버 초기 입력서 저장 취소', exact: true }).click()
  65  |   expect((await stats(request)).counts).toEqual(before.counts)
  66  |   let savedAfterLostAck: EnterpriseCustomerReview | null = null
  67  |   await page.route('**/enterprise/customer-reviews', async (route) => {
  68  |     const response = await route.fetch()
  69  |     expect(response.status()).toBe(201)
  70  |     expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  71  |     savedAfterLostAck = await response.json()
  72  |     await route.fulfill({
  73  |       status: 503,
  74  |       contentType: 'application/json',
  75  |       body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK', retryable: true }),
  76  |     })
  77  |   })
  78  |   await open.click()
  79  |   await page
  80  |     .getByRole('button', { name: '서버 초기 입력서 생성', exact: true })
  81  |     .evaluate((el: HTMLButtonElement) => {
  82  |       el.click()
  83  |       el.click()
  84  |       el.click()
  85  |     })
  86  |   await expect(panel.getByRole('alert')).toContainText('HTTP 503')
  87  |   expect(network).toHaveLength(1)
  88  |   const afterLostAck = await stats(request)
  89  |   expect(afterLostAck.counts.customer_reviews).toBe(before.counts.customer_reviews + 1)
  90  |   expect(afterLostAck.counts.audit).toBe(before.counts.audit + 1)
  91  |   await page.unroute('**/enterprise/customer-reviews')
  92  |   // ID가 응답에서 유실돼도 reload 후 동일 body/key를 명시적으로 재시도한다.
  93  |   await page.reload()
  94  |   await expect(open).toBeEnabled()
  95  |   await open.click()
  96  |   await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  97  |   await expect(panel.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  98  |   expect(network).toHaveLength(2)
  99  |   expect(network[1]!.key).toBe(network[0]!.key)
  100 |   expect(network[1]!.body).toEqual({ fixtureId: 'OPS-MONTH' })
  101 |   expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  102 |   const id = await page.evaluate(() =>
  103 |     sessionStorage.getItem('enterprise-server-ref:customerReview'),
  104 |   )
  105 |   const read = await request.get(`${base}/${id}?dataMode=customer`, { headers })
  106 |   expect(read.status()).toBe(200)
  107 |   expect(read.headers()['cache-control']).toContain('no-store')
  108 |   const view = (await read.json()) as EnterpriseCustomerReview
  109 |   expect(view).toEqual(savedAfterLostAck)
  110 |   expect(view).toMatchObject({
  111 |     dataMode: 'customer',
  112 |     status: 'connection_deferred',
  113 |     resultState: 'not_evaluated',
  114 |     internalValues: {},
  115 |     observations: [],
  116 |     publicReferences: [],
  117 |     syntheticDependency: false,
  118 |     derivedFrom: { fixtureRevisionId: 'DEMO-OPS-MONTH-r1', relationship: 'audit_only' },
  119 |   })
  120 |   expect(view.id).not.toBe(view.revisionId)
  121 |   expect(view.requirements.every((n) => n.fixed === null && n.status === 'missing')).toBe(true)
  122 |   const conflict = await request.post(base, {
  123 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': network[0]!.key! },
  124 |     data: { fixtureId: 'PF-Q4' },
  125 |   })
  126 |   expect(conflict.status()).toBe(409)
  127 |   expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  128 |   await page.getByRole('button', { name: '새 빈 검토 입력서 준비 확인', exact: true }).click()
  129 |   await page.getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true }).click()
  130 |   await page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }).fill('12000')
  131 |   await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  132 |   await page.getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true }).click()
  133 |   expect(await (await request.get(`${base}/${id}?dataMode=customer`, { headers })).json()).toEqual(
  134 |     view,
  135 |   )
  136 |   expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  137 |   expect(
  138 |     (
  139 |       await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  140 |     ).status(),
  141 |   ).toBe(200)
  142 |   await panel
  143 |     .getByRole('button', { name: '현재 권한으로 서버 입력서 다시 조회', exact: true })
  144 |     .click()
  145 |   await expect(panel.getByRole('alert')).toContainText('HTTP 404')
  146 |   await expect(panel.getByTestId('server-customer-review-initial')).toHaveCount(0)
  147 |   expect((await request.get(`${base}/${id}?dataMode=customer`, { headers })).status()).toBe(404)
  148 |   await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  149 |   await panel
  150 |     .getByRole('button', { name: '현재 권한으로 서버 입력서 다시 조회', exact: true })
  151 |     .click()
  152 |   await expect(panel.getByTestId('server-customer-review-initial')).toContainText(id!)
  153 |   await page.setViewportSize({ width: 390, height: 844 })
```