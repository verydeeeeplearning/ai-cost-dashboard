# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: next-http.spec.ts >> 실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409
- Location: test\e2e\enterprise-ui-v6v7\next-http.spec.ts:64:5

# Error details

```
Error: {"code":"MALFORMED_REQUEST","message":"요청 형식이 올바르지 않다. 페이지를 새로 고친 뒤 다시 시도한다.","retryable":false,"requestId":"576128d5-4dea-4bd6-bbc8-bce0c54464a8"}

expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 400
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'
  2   | import { randomUUID } from 'node:crypto'
  3   | import { mkdir, writeFile } from 'node:fs/promises'
  4   | const org = '00000000-0000-4000-8000-000000000201',
  5   |   base = `/api/organizations/${org}/enterprise`
  6   | const auth = { Authorization: 'Bearer synthetic-session' },
  7   |   headers = { ...auth, 'x-ui-next-http': '1' },
  8   |   origin = 'http://localhost:3192'
  9   | const writes = () => ({ ...headers, Origin: origin, 'Idempotency-Key': randomUUID() })
  10  | test.use({ baseURL: 'http://localhost:3192' })
  11  | test.skip(
  12  |   process.env.ENTERPRISE_UI_NEXT_HTTP_TEST !== 'true',
  13  |   '전용 actual Next HTTP 서버에서만 실행',
  14  | )
  15  | async function control(request: APIRequestContext, data: unknown) {
  16  |   expect((await request.post('/__ui-fixture/control', { headers: auth, data })).status()).toBe(200)
  17  | }
  18  | async function counts(request: APIRequestContext) {
  19  |   return (await (await request.get('/__ui-fixture/stats', { headers: auth })).json()).counts
  20  | }
  21  | async function actual(response: APIResponse, status: number) {
  22  |   expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
> 23  |   expect(response.status(), await response.text()).toBe(status)
      |                                                    ^ Error: {"code":"MALFORMED_REQUEST","message":"요청 형식이 올바르지 않다. 페이지를 새로 고친 뒤 다시 시도한다.","retryable":false,"requestId":"576128d5-4dea-4bd6-bbc8-bce0c54464a8"}
  24  |   expect(response.headers()['cache-control']).toContain('no-store')
  25  |   return response
  26  | }
  27  | async function proof(request: APIRequestContext, name: string, details: unknown) {
  28  |   const witness = await (await request.get('/__ui-fixture/next-http-status')).json()
  29  |   expect(witness.enabled).toBe(true)
  30  |   expect(witness.containerReads).toBeGreaterThan(0)
  31  |   expect(witness.databaseReads).toBeGreaterThan(0)
  32  |   expect(witness.actualNextRequests).toBeGreaterThan(0)
  33  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/next-http`
  34  |   await mkdir(out, { recursive: true })
  35  |   await writeFile(
  36  |     `${out}/${name}.json`,
  37  |     JSON.stringify(
  38  |       {
  39  |         scope:
  40  |           'actual Next custom server/router/proxy/webpack-compiled route.ts + production composition/factory/UoW + migrated PGlite; test-only DB resolver/synthetic actor; customer/auth deferred; no durable file replay claim',
  41  |         witness,
  42  |         details,
  43  |       },
  44  |       null,
  45  |       2,
  46  |     ),
  47  |   )
  48  | }
  49  | test.beforeEach(async ({ request }) => {
  50  |   expect((await (await request.get('/__ui-fixture/next-http-status')).json()).enabled).toBe(true)
  51  |   await control(request, {
  52  |     nextActor: 'synthetic',
  53  |     memberStatus: 'active',
  54  |     permissions: { read: 'allowed', process: 'allowed' },
  55  |   })
  56  | })
  57  | test.afterEach(async ({ request }) => {
  58  |   await control(request, {
  59  |     nextActor: 'synthetic',
  60  |     memberStatus: 'active',
  61  |     permissions: { read: 'allowed', process: 'allowed' },
  62  |   })
  63  | })
  64  | test('실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409', async ({
  65  |   request,
  66  | }) => {
  67  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  68  |     scenario = b.scenario,
  69  |     before = await counts(request)
  70  |   const preview = await (
  71  |     await actual(
  72  |       await request.post(`${base}/tca-evaluations/preview`, {
  73  |         headers: writes(),
  74  |         data: { scenario },
  75  |       }),
  76  |       200,
  77  |     )
  78  |   ).json()
  79  |   const key = randomUUID(),
  80  |     data = { scenario, previewFingerprint: preview.fingerprint },
  81  |     mutation = { ...headers, Origin: origin, 'Idempotency-Key': key }
  82  |   const fixed = await (
  83  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  84  |   ).json()
  85  |   const repeated = await (
  86  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  87  |   ).json()
  88  |   expect(repeated).toEqual(fixed)
  89  |   expect((await counts(request)).tca).toBe(before.tca + 1)
  90  |   const read = await (
  91  |     await actual(
  92  |       await request.get(`${base}/tca-evaluations/${fixed.runId}?dataMode=demo`, { headers }),
  93  |       200,
  94  |     )
  95  |   ).json()
  96  |   expect(read).toEqual(fixed)
  97  |   expect(read.document.version).toBe(3)
  98  |   expect(read.document.engineArtifactHash).toMatch(/^[a-f0-9]{64}$/)
  99  |   const exportData = {
  100 |     dataMode: 'demo',
  101 |     expectedFingerprint: fixed.fingerprint,
  102 |     projection: 'full',
  103 |   }
  104 |   const csv = await actual(
  105 |       await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  106 |         headers: writes(),
  107 |         data: exportData,
  108 |       }),
  109 |       200,
  110 |     ),
  111 |     text = await csv.text()
  112 |   expect(csv.headers()['content-type']).toContain('text/csv')
  113 |   expect(text).toContain(fixed.fingerprint)
  114 |   expect(text).toContain('period_cost')
  115 |   await actual(
  116 |     await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  117 |       headers: writes(),
  118 |       data: { ...exportData, expectedFingerprint: '0'.repeat(64) },
  119 |     }),
  120 |     409,
  121 |   )
  122 |   expect((await counts(request)).tca).toBe(before.tca + 1)
  123 |   await control(request, { permissions: { process: 'denied' } })
```