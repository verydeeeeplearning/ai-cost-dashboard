# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: next-http.spec.ts >> 실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409
- Location: test\e2e\enterprise-ui-v6v7\next-http.spec.ts:65:5

# Error details

```
Error: {"code":"ORIGIN_MISMATCH","message":"다른 사이트에서 보낸 요청이라 처리하지 않았다.","retryable":false,"requestId":"5a9eb1d0-79cf-4dce-aaa0-e53043b755da"}

expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 403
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
  8   |   origin = 'http://127.0.0.1:3192'
  9   | const writes = () => ({ ...headers, Origin: origin, 'Idempotency-Key': randomUUID() })
  10  | test.skip(
  11  |   process.env.ENTERPRISE_UI_NEXT_HTTP_TEST !== 'true',
  12  |   '전용 actual Next HTTP 서버에서만 실행',
  13  | )
  14  | async function control(request: APIRequestContext, data: unknown) {
  15  |   expect((await request.post('/__ui-fixture/control', { headers: auth, data })).status()).toBe(200)
  16  | }
  17  | async function counts(request: APIRequestContext) {
  18  |   return (await (await request.get('/__ui-fixture/stats', { headers: auth })).json()).counts
  19  | }
  20  | async function actual(response: APIResponse, status: number) {
  21  |   expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
> 22  |   expect(response.status(), await response.text()).toBe(status)
      |                                                    ^ Error: {"code":"ORIGIN_MISMATCH","message":"다른 사이트에서 보낸 요청이라 처리하지 않았다.","retryable":false,"requestId":"5a9eb1d0-79cf-4dce-aaa0-e53043b755da"}
  23  |   expect(response.headers()['cache-control']).toContain('no-store')
  24  |   return response
  25  | }
  26  | async function proof(request: APIRequestContext, name: string, details: unknown) {
  27  |   const witness = await (await request.get('/__ui-fixture/next-http-status')).json()
  28  |   expect(witness.enabled).toBe(true)
  29  |   expect(witness.containerReads).toBeGreaterThan(0)
  30  |   expect(witness.databaseReads).toBeGreaterThan(0)
  31  |   expect(witness.actualNextRequests).toBeGreaterThan(0)
  32  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/next-http`
  33  |   await mkdir(out, { recursive: true })
  34  |   await writeFile(
  35  |     `${out}/${name}.json`,
  36  |     JSON.stringify(
  37  |       {
  38  |         scope:
  39  |           'actual Next custom server/router/proxy/webpack-compiled route.ts + production composition/factory/UoW + migrated PGlite; test-only DB resolver/synthetic actor; customer/auth deferred; no durable file replay claim',
  40  |         witness,
  41  |         details,
  42  |       },
  43  |       null,
  44  |       2,
  45  |     ),
  46  |   )
  47  | }
  48  | test.beforeEach(async ({ request }) => {
  49  |   expect((await (await request.get('/__ui-fixture/next-http-status')).json()).enabled).toBe(true)
  50  |   await control(request, {
  51  |     nextActor: 'synthetic',
  52  |     memberStatus: 'active',
  53  |     state: 'available',
  54  |     permissions: { read: 'allowed', process: 'allowed' },
  55  |   })
  56  | })
  57  | test.afterEach(async ({ request }) => {
  58  |   await control(request, {
  59  |     nextActor: 'synthetic',
  60  |     memberStatus: 'active',
  61  |     state: 'available',
  62  |     permissions: { read: 'allowed', process: 'allowed' },
  63  |   })
  64  | })
  65  | test('실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409', async ({
  66  |   request,
  67  | }) => {
  68  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  69  |     scenario = b.scenario,
  70  |     before = await counts(request)
  71  |   const preview = await (
  72  |     await actual(
  73  |       await request.post(`${base}/tca-evaluations/preview`, {
  74  |         headers: writes(),
  75  |         data: { scenario },
  76  |       }),
  77  |       200,
  78  |     )
  79  |   ).json()
  80  |   const key = randomUUID(),
  81  |     data = { scenario, previewFingerprint: preview.fingerprint },
  82  |     mutation = { ...headers, Origin: origin, 'Idempotency-Key': key }
  83  |   const fixed = await (
  84  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  85  |   ).json()
  86  |   const repeated = await (
  87  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  88  |   ).json()
  89  |   expect(repeated).toEqual(fixed)
  90  |   expect((await counts(request)).tca).toBe(before.tca + 1)
  91  |   const read = await (
  92  |     await actual(
  93  |       await request.get(`${base}/tca-evaluations/${fixed.runId}?dataMode=demo`, { headers }),
  94  |       200,
  95  |     )
  96  |   ).json()
  97  |   expect(read).toEqual(fixed)
  98  |   expect(read.document.version).toBe(3)
  99  |   expect(read.document.engineArtifactHash).toMatch(/^[a-f0-9]{64}$/)
  100 |   const exportData = {
  101 |     dataMode: 'demo',
  102 |     expectedFingerprint: fixed.fingerprint,
  103 |     projection: 'full',
  104 |   }
  105 |   const csv = await actual(
  106 |       await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  107 |         headers: writes(),
  108 |         data: exportData,
  109 |       }),
  110 |       200,
  111 |     ),
  112 |     text = await csv.text()
  113 |   expect(csv.headers()['content-type']).toContain('text/csv')
  114 |   expect(text).toContain(fixed.fingerprint)
  115 |   expect(text).toContain('period_cost')
  116 |   await actual(
  117 |     await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  118 |       headers: writes(),
  119 |       data: { ...exportData, expectedFingerprint: '0'.repeat(64) },
  120 |     }),
  121 |     409,
  122 |   )
```