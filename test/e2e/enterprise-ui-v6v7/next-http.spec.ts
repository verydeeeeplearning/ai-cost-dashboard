import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
const org = '00000000-0000-4000-8000-000000000201',
  base = `/api/organizations/${org}/enterprise`
const auth = { Authorization: 'Bearer synthetic-session' },
  headers = { ...auth, 'x-ui-next-http': '1' },
  origin = enterpriseUiOrigin(3192, 'localhost')
const writes = () => ({ ...headers, Origin: origin, 'Idempotency-Key': randomUUID() })
test.use({ baseURL: enterpriseUiOrigin(3192, 'localhost') })
test.skip(
  process.env.ENTERPRISE_UI_NEXT_HTTP_TEST !== 'true',
  '전용 actual Next HTTP 서버에서만 실행',
)
async function control(request: APIRequestContext, data: unknown) {
  expect((await request.post('/__ui-fixture/control', { headers: auth, data })).status()).toBe(200)
}
async function counts(request: APIRequestContext) {
  return (await (await request.get('/__ui-fixture/stats', { headers: auth })).json()).counts
}
async function actual(response: APIResponse, status: number) {
  expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  expect(response.status(), await response.text()).toBe(status)
  expect(response.headers()['cache-control']).toContain('no-store')
  return response
}
async function proof(request: APIRequestContext, name: string, details: unknown) {
  const witness = await (await request.get('/__ui-fixture/next-http-status')).json()
  expect(witness.enabled).toBe(true)
  expect(witness.containerReads).toBeGreaterThan(0)
  expect(witness.databaseReads).toBeGreaterThan(0)
  expect(witness.actualNextRequests).toBeGreaterThan(0)
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/next-http`
  await mkdir(out, { recursive: true })
  await writeFile(
    `${out}/${name}.json`,
    JSON.stringify(
      {
        scope:
          'actual Next custom server/router/proxy/webpack-compiled route.ts + production composition/factory/UoW + migrated PGlite; test-only DB resolver/synthetic actor; customer/auth deferred; no durable file replay claim',
        witness,
        details,
      },
      null,
      2,
    ),
  )
}
test.beforeEach(async ({ request }) => {
  expect((await (await request.get('/__ui-fixture/next-http-status')).json()).enabled).toBe(true)
  await control(request, {
    nextActor: 'synthetic',
    memberStatus: 'active',
    permissions: { read: 'allowed', process: 'allowed' },
  })
})
test.afterEach(async ({ request }) => {
  await control(request, {
    nextActor: 'synthetic',
    memberStatus: 'active',
    permissions: { read: 'allowed', process: 'allowed' },
  })
})
test('실제 Next HTTP: TC preview→freeze→성공 멱등 replay→고정 GET→full CSV·409', async ({
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    scenario = b.scenario,
    before = await counts(request)
  const preview: ResultDocument3 = await (
    await actual(
      await request.post(`${base}/tca-evaluations/preview`, {
        headers: writes(),
        data: { scenario },
      }),
      200,
    )
  ).json()
  const key = randomUUID(),
    data = { scenario, previewFingerprint: preview.fingerprint },
    mutation = { ...headers, Origin: origin, 'Idempotency-Key': key }
  const fixed: TcaEvaluationRecord = await (
    await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  ).json()
  const repeated = await (
    await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 201)
  ).json()
  expect(repeated).toEqual(fixed)
  expect((await counts(request)).tca).toBe(before.tca + 1)
  const read = await (
    await actual(
      await request.get(`${base}/tca-evaluations/${fixed.id}?dataMode=demo`, { headers }),
      200,
    )
  ).json()
  expect(read.document).toEqual(fixed.document)
  expect(read.runId).toBe(fixed.id)
  expect(read.document.version).toBe(3)
  expect(read.document.engineArtifactHash).toMatch(/^[a-f0-9]{64}$/)
  const exportData = {
    dataMode: 'demo',
    expectedFingerprint: fixed.document.fingerprint,
    projection: 'full',
  }
  const csv = await actual(
      await request.post(`${base}/tca-evaluations/${fixed.id}/export`, {
        headers: writes(),
        data: exportData,
      }),
      200,
    ),
    text = await csv.text()
  expect(csv.headers()['content-type']).toContain('text/csv')
  expect(text).toContain(fixed.document.fingerprint)
  expect(text).toContain('period_cost')
  await actual(
    await request.post(`${base}/tca-evaluations/${fixed.id}/export`, {
      headers: writes(),
      data: { ...exportData, expectedFingerprint: '0'.repeat(64) },
    }),
    409,
  )
  expect((await counts(request)).tca).toBe(before.tca + 1)
  await control(request, { permissions: { process: 'denied' } })
  await actual(await request.post(`${base}/tca-evaluations`, { headers: mutation, data }), 403)
  const readableAfterProcessRevoke = await (
    await actual(
      await request.get(`${base}/tca-evaluations/${fixed.id}?dataMode=demo`, { headers }),
      200,
    )
  ).json()
  expect(readableAfterProcessRevoke.document).toEqual(fixed.document)
  await control(request, { permissions: { process: 'allowed' } })
  await proof(request, 'fixed-replay-csv', {
    before,
    after: await counts(request),
    fixed,
    replayedSame: true,
    successfulReplayAfterCurrentProcessRevoke: 403,
    fixedReadAfterCurrentProcessRevoke: 200,
    csvHeaders: csv.headers(),
    csv: text,
    wrongFingerprintStatus: 409,
    exportDurableReplay: 'UNRUN: export idempotencyExempt',
  })
})
test('실제 Next HTTP: portfolio 현재 승인·예산 GET와 고정 ledger GET · no-store/current membership/무쓰기', async ({
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    seed = await (await request.get('/__ui-fixture/budget-link-journey')).json(),
    p = seed.portfolio.identity.id,
    before = await counts(request)
  const approval = await (
    await actual(
      await request.get(`${base}/portfolios/${p}/authorizations?dataMode=demo`, { headers }),
      200,
    )
  ).json()
  expect(approval).toBeNull()
  const budget = await (
    await actual(
      await request.get(`${base}/portfolios/${p}/budget-links?dataMode=demo`, { headers }),
      200,
    )
  ).json()
  expect(budget.links).toEqual([])
  const ledger = await (
    await actual(
      await request.get(
        `${base}/tca-ledger-revisions/${b.costLedgerRevisionId}?dataMode=demo&expectedLedgerHash=${b.scenario.tca.ledgerHash}`,
        { headers },
      ),
      200,
    )
  ).json()
  await control(request, { memberStatus: 'removed' })
  await actual(
    await request.get(`${base}/portfolios/${p}/authorizations?dataMode=demo`, { headers }),
    404,
  )
  await actual(
    await request.get(`${base}/portfolios/${p}/budget-links?dataMode=demo`, { headers }),
    404,
  )
  await control(request, { memberStatus: 'active' })
  const restored = await (
    await actual(
      await request.get(`${base}/portfolios/${p}/budget-links?dataMode=demo`, { headers }),
      200,
    )
  ).json()
  expect(restored).toEqual(budget)
  expect(await counts(request)).toEqual(before)
  await proof(request, 'current-portfolio-ledger', {
    approval,
    budget,
    ledger,
    restored,
    readNoWrite: true,
    linkedNativeUi: 'independent J06 browser proof; this wrapper case starts unapproved',
  })
})
test('실제 Next HTTP: withdrawal 고정값·현재 process/read 회수·restricted CSV·401·404·strict query', async ({
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    url = `${base}/tca-evaluations/${b.initialRunId}`,
    original = await (
      await actual(await request.get(url + '?dataMode=demo', { headers }), 200)
    ).json(),
    before = await counts(request)
  await control(request, { permissions: { process: 'denied' } })
  await actual(
    await request.post(`${base}/tca-evaluations/preview`, {
      headers: writes(),
      data: { scenario: b.scenario },
    }),
    403,
  )
  await control(request, { permissions: { process: 'allowed' }, state: 'withdrawn' })
  const withdrawn = await (
    await actual(await request.get(url + '?dataMode=demo', { headers }), 200)
  ).json()
  expect(withdrawn.document).toEqual(original.document)
  expect(withdrawn.sourceWarnings.some((x: { state: string }) => x.state === 'withdrawn')).toBe(
    true,
  )
  await actual(
    await request.post(`${base}/tca-evaluations/preview`, {
      headers: writes(),
      data: { scenario: b.scenario },
    }),
    422,
  )
  await control(request, { permissions: { read: 'denied', process: 'denied' } })
  const restricted = await (
    await actual(await request.get(url + '?dataMode=demo', { headers }), 200)
  ).json()
  expect(restricted.access).toBe('restricted')
  expect(restricted.document).toBeNull()
  expect(restricted.sourceWarnings).toEqual([])
  const exportData = {
    dataMode: 'demo',
    expectedFingerprint: original.fingerprint,
    projection: 'full',
  }
  await actual(await request.post(url + '/export', { headers: writes(), data: exportData }), 403)
  const meta = await actual(
    await request.post(url + '/export', {
      headers: writes(),
      data: { ...exportData, projection: 'restricted' },
    }),
    200,
  )
  expect(await meta.text()).not.toContain('5000000')
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed' },
    nextActor: 'none',
  })
  await actual(await request.get(url + '?dataMode=demo', { headers }), 401)
  await control(request, { nextActor: 'synthetic' })
  await actual(await request.get(url + '?dataMode=demo&dataMode=customer', { headers }), 400)
  await actual(await request.get(url + '?dataMode=demo&unknown=x', { headers }), 400)
  await actual(
    await request.get(url.replace(org, '00000000-0000-4000-8000-000000000999') + '?dataMode=demo', {
      headers,
    }),
    404,
  )
  const restored = await (
    await actual(await request.get(url + '?dataMode=demo', { headers }), 200)
  ).json()
  expect(restored.document).toEqual(original.document)
  expect((await counts(request)).tca).toBe(before.tca)
  await proof(request, 'current-rights', {
    original,
    withdrawn,
    restricted,
    metaCsv: await meta.text(),
    restored,
    auth: 'synthetic actor test-only',
    customer: 'deferred',
  })
})
