# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: next-http.spec.ts >> 실제 Next HTTP: withdrawal 고정값·현재 process/read 회수·restricted CSV·401·404·strict query
- Location: test\e2e\enterprise-ui-v6v7\next-http.spec.ts:206:5

# Error details

```
Error: {"code":"INTERNAL_ERROR","message":"작업을 완료하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다.","retryable":false,"requestId":"5f213fa9-d09b-4b1f-936c-ba8ded802ba8"}

expect(received).toBe(expected) // Object.is equality

Expected: 401
Received: 500
```

# Test source

```ts
  1   | import type { ResultDocument3 } from '@/application/tca/documents'
  2   | import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
  3   | import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'
  4   | import { randomUUID } from 'node:crypto'
  5   | import { mkdir, writeFile } from 'node:fs/promises'
  6   | const org = '00000000-0000-4000-8000-000000000201',
  7   |   base = `/api/organizations/${org}/enterprise`
  8   | const auth = { Authorization: 'Bearer synthetic-session' },
  9   |   headers = { ...auth, 'x-ui-next-http': '1' },
  10  |   origin = 'http://localhost:3192'
  11  | const writes = () => ({ ...headers, Origin: origin, 'Idempotency-Key': randomUUID() })
  12  | test.use({ baseURL: 'http://localhost:3192' })
  13  | test.skip(
  14  |   process.env.ENTERPRISE_UI_NEXT_HTTP_TEST !== 'true',
  15  |   '전용 actual Next HTTP 서버에서만 실행',
  16  | )
  17  | async function control(request: APIRequestContext, data: unknown) {
  18  |   expect((await request.post('/__ui-fixture/control', { headers: auth, data })).status()).toBe(200)
  19  | }
  20  | async function counts(request: APIRequestContext) {
  21  |   return (await (await request.get('/__ui-fixture/stats', { headers: auth })).json()).counts
  22  | }
  23  | async function actual(response: APIResponse, status: number) {
  24  |   expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
> 25  |   expect(response.status(), await response.text()).toBe(status)
      |                                                    ^ Error: {"code":"INTERNAL_ERROR","message":"작업을 완료하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다.","retryable":false,"requestId":"5f213fa9-d09b-4b1f-936c-ba8ded802ba8"}
  26  |   expect(response.headers()['cache-control']).toContain('no-store')
  27  |   return response
  28  | }
  29  | async function proof(request: APIRequestContext, name: string, details: unknown) {
  30  |   const witness = await (await request.get('/__ui-fixture/next-http-status')).json()
  31  |   expect(witness.enabled).toBe(true)
  32  |   expect(witness.containerReads).toBeGreaterThan(0)
  33  |   expect(witness.databaseReads).toBeGreaterThan(0)
  34  |   expect(witness.actualNextRequests).toBeGreaterThan(0)
  35  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/next-http`
  36  |   await mkdir(out, { recursive: true })
  37  |   await writeFile(
  38  |     `${out}/${name}.json`,
  39  |     JSON.stringify(
  40  |       {
  41  |         scope:
  42  |           'actual Next custom server/router/proxy/webpack-compiled route.ts + production composition/factory/UoW + migrated PGlite; test-only DB resolver/synthetic actor; customer/auth deferred; no durable file replay claim',
  43  |         witness,
  44  |         details,
  45  |       },
  46  |       null,
  47  |       2,
  48  |     ),
  49  |   )
  50  | }
  51  | test.beforeEach(async ({ request }) => {
  52  |   expect((await (await request.get('/__ui-fixture/next-http-status')).json()).enabled).toBe(true)
  53  |   await control(request, {
  54  |     nextActor: 'synthetic',
  55  |     memberStatus: 'active',
  56  |     permissions: { read: 'allowed', process: 'allowed' },
  57  |   })
  58  | })
  59  | test.afterEach(async ({ request }) => {
  60  |   await control(request, {
  61  |     nextActor: 'synthetic',
  62  |     memberStatus: 'active',
  63  |     permissions: { read: 'allowed', process: 'allowed' },
  64  |   })
  65  | })
  66  | test('실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409', async ({
  67  |   request,
  68  | }) => {
  69  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  70  |     scenario = b.scenario,
  71  |     before = await counts(request)
  72  |   const preview: ResultDocument3 = await (
  73  |     await actual(
  74  |       await request.post(`${base}/tca-evaluations/preview`, {
  75  |         headers: writes(),
  76  |         data: { scenario },
  77  |       }),
  78  |       200,
  79  |     )
  80  |   ).json()
  81  |   const key = randomUUID(),
  82  |     data = { scenario, previewFingerprint: preview.fingerprint },
  83  |     mutation = { ...headers, Origin: origin, 'Idempotency-Key': key }
  84  |   const fixed: TcaEvaluationRecord = await (
  85  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  86  |   ).json()
  87  |   const repeated = await (
  88  |     await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  89  |   ).json()
  90  |   expect(repeated).toEqual(fixed)
  91  |   expect((await counts(request)).tca).toBe(before.tca + 1)
  92  |   const read = await (
  93  |     await actual(
  94  |       await request.get(`${base}/tca-evaluations/${fixed.id}?dataMode=demo`, { headers }),
  95  |       200,
  96  |     )
  97  |   ).json()
  98  |   expect(read.document).toEqual(fixed.document)
  99  |   expect(read.runId).toBe(fixed.id)
  100 |   expect(read.document.version).toBe(3)
  101 |   expect(read.document.engineArtifactHash).toMatch(/^[a-f0-9]{64}$/)
  102 |   const exportData = {
  103 |     dataMode: 'demo',
  104 |     expectedFingerprint: fixed.document.fingerprint,
  105 |     projection: 'full',
  106 |   }
  107 |   const csv = await actual(
  108 |       await request.post(`${base}/tca-evaluations/${fixed.id}/export`, {
  109 |         headers: writes(),
  110 |         data: exportData,
  111 |       }),
  112 |       200,
  113 |     ),
  114 |     text = await csv.text()
  115 |   expect(csv.headers()['content-type']).toContain('text/csv')
  116 |   expect(text).toContain(fixed.document.fingerprint)
  117 |   expect(text).toContain('period_cost')
  118 |   await actual(
  119 |     await request.post(`${base}/tca-evaluations/${fixed.id}/export`, {
  120 |       headers: writes(),
  121 |       data: { ...exportData, expectedFingerprint: '0'.repeat(64) },
  122 |     }),
  123 |     409,
  124 |   )
  125 |   expect((await counts(request)).tca).toBe(before.tca + 1)
```