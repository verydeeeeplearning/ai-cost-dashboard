# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: next-http.spec.ts >> 실제 Next HTTP: withdrawal 고정값·현재 process/read 회수·restricted CSV·401·404·strict query
- Location: test\e2e\enterprise-ui-v6v7\next-http.spec.ts:202:5

# Error details

```
Error: {"code":"ORIGIN_MISMATCH","message":"다른 사이트에서 보낸 요청이라 처리하지 않았다.","retryable":false,"requestId":"ef99ed9c-37ff-4f5e-b968-26b8f6e9e715"}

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
      |                                                    ^ Error: {"code":"ORIGIN_MISMATCH","message":"다른 사이트에서 보낸 요청이라 처리하지 않았다.","retryable":false,"requestId":"ef99ed9c-37ff-4f5e-b968-26b8f6e9e715"}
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
  53  |     permissions: { read: 'allowed', process: 'allowed' },
  54  |   })
  55  | })
  56  | test.afterEach(async ({ request }) => {
  57  |   await control(request, {
  58  |     nextActor: 'synthetic',
  59  |     memberStatus: 'active',
  60  |     permissions: { read: 'allowed', process: 'allowed' },
  61  |   })
  62  | })
  63  | test('실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409', async ({
  64  |   request,
  65  | }) => {
  66  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  67  |     scenario = b.scenario,
  68  |     before = await counts(request)
  69  |   const preview = await (
  70  |     await actual(
  71  |       await request.post(`${base}/tca-evaluations/preview`, {
  72  |         headers: writes(),
  73  |         data: { scenario },
  74  |       }),
  75  |       200,
  76  |     )
  77  |   ).json()
  78  |   const key = randomUUID(),
  79  |     data = { scenario, previewFingerprint: preview.fingerprint },
  80  |     mutation = { ...headers, Origin: origin, 'Idempotency-Key': key }
  81  |   const fixed = await (
  82  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  83  |   ).json()
  84  |   const repeated = await (
  85  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  86  |   ).json()
  87  |   expect(repeated).toEqual(fixed)
  88  |   expect((await counts(request)).tca).toBe(before.tca + 1)
  89  |   const read = await (
  90  |     await actual(
  91  |       await request.get(`${base}/tca-evaluations/${fixed.runId}?dataMode=demo`, { headers }),
  92  |       200,
  93  |     )
  94  |   ).json()
  95  |   expect(read).toEqual(fixed)
  96  |   expect(read.document.version).toBe(3)
  97  |   expect(read.document.engineArtifactHash).toMatch(/^[a-f0-9]{64}$/)
  98  |   const exportData = {
  99  |     dataMode: 'demo',
  100 |     expectedFingerprint: fixed.fingerprint,
  101 |     projection: 'full',
  102 |   }
  103 |   const csv = await actual(
  104 |       await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  105 |         headers: writes(),
  106 |         data: exportData,
  107 |       }),
  108 |       200,
  109 |     ),
  110 |     text = await csv.text()
  111 |   expect(csv.headers()['content-type']).toContain('text/csv')
  112 |   expect(text).toContain(fixed.fingerprint)
  113 |   expect(text).toContain('period_cost')
  114 |   await actual(
  115 |     await request.post(`${base}/tca-evaluations/${fixed.runId}/export`, {
  116 |       headers: writes(),
  117 |       data: { ...exportData, expectedFingerprint: '0'.repeat(64) },
  118 |     }),
  119 |     409,
  120 |   )
  121 |   expect((await counts(request)).tca).toBe(before.tca + 1)
  122 |   await control(request, { permissions: { process: 'denied' } })
```