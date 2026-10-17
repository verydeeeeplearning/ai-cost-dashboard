import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext } from '@playwright/test'
import { expectServerErrorDetails } from './server-error-details'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise/customer-reviews'
const disabled = process.env.ENTERPRISE_UI_CUSTOMER_REVIEW_TEST === 'disabled'
const output = resolve(
  enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j08-followup/browser'),
  'customer-review-server',
)
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
test('J08 초기 입력서 writer 비활성은 actual Next 422이며 서버·브라우저 내부값을 만들지 않는다', async ({
  page,
  request,
}) => {
  test.skip(!disabled, '비활성 writer 격리 프로세스 전용')
  await mkdir(output, { recursive: true })
  const before = await stats(request)
  await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  const panel = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  await expect(
    panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  ).toBeEnabled()
  await panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  await expectServerErrorDetails(panel, 'HTTP 422')
  expect((await stats(request)).counts).toEqual(before.counts)
  await writeFile(
    resolve(output, 'disabled-proof.json'),
    JSON.stringify(
      {
        before: before.counts,
        after: (await stats(request)).counts,
        status: 422,
        writer: 'false; process-only; default unchanged',
        transport: (await stats(request)).journal.filter((x: { path: string }) => x.path === base),
      },
      null,
      2,
    ) + '\n',
  )
})
test('J08 초기 입력서만 실제 서버 저장·응답유실 같은UUID재시도·현재권한·재방문·mock분리·모바일', async ({
  page,
  request,
}) => {
  test.skip(disabled, '활성 writer 합성 프로세스 전용')
  test.setTimeout(300000)
  await mkdir(output, { recursive: true })
  const before = await stats(request),
    network: { key: string | null; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === base)
      network.push({ key: r.headers()['idempotency-key'] ?? null, body: r.postDataJSON() })
  })
  await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  const panel = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true }),
    open = panel.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true })
  await expect(open).toBeEnabled()
  await open.click()
  await page.getByRole('button', { name: '서버 초기 입력서 저장 취소', exact: true }).click()
  expect((await stats(request)).counts).toEqual(before.counts)
  let savedAfterLostAck: EnterpriseCustomerReview | null = null
  await page.route('**/enterprise/customer-reviews', async (route) => {
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
    savedAfterLostAck = await response.json()
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK', retryable: true }),
    })
  })
  await open.click()
  await page
    .getByRole('button', { name: '서버 초기 입력서 생성', exact: true })
    .evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
      el.click()
    })
  await expectServerErrorDetails(panel, 'HTTP 503')
  expect(network).toHaveLength(1)
  const afterLostAck = await stats(request)
  expect(afterLostAck.counts.customer_reviews).toBe(before.counts.customer_reviews + 1)
  expect(afterLostAck.counts.audit).toBe(before.counts.audit + 1)
  await page.unroute('**/enterprise/customer-reviews')
  // ID가 응답에서 유실돼도 reload 후 동일 body/key를 명시적으로 재시도한다.
  await page.reload()
  await expect(open).toBeEnabled()
  await open.click()
  await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  await expect(panel.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  expect(network).toHaveLength(2)
  expect(network[1]!.key).toBe(network[0]!.key)
  expect(network[1]!.body).toEqual({ fixtureId: 'OPS-MONTH' })
  expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  const id = await page.evaluate(() =>
    sessionStorage.getItem('enterprise-server-ref:customerReview'),
  )
  const read = await request.get(`${base}/${id}?dataMode=customer`, { headers })
  expect(read.status()).toBe(200)
  expect(read.headers()['cache-control']).toContain('no-store')
  const view = (await read.json()) as EnterpriseCustomerReview
  expect(view).toEqual(savedAfterLostAck)
  expect(view).toMatchObject({
    dataMode: 'customer',
    status: 'connection_deferred',
    resultState: 'not_evaluated',
    internalValues: {},
    observations: [],
    publicReferences: [],
    syntheticDependency: false,
    derivedFrom: { fixtureRevisionId: 'DEMO-OPS-MONTH-r1', relationship: 'audit_only' },
  })
  expect(view.id).not.toBe(view.revisionId)
  expect(view.requirements.every((n) => n.fixed === null && n.status === 'missing')).toBe(true)
  const conflict = await request.post(base, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': network[0]!.key!,
    },
    data: { fixtureId: 'PF-Q4' },
  })
  expect(conflict.status()).toBe(409)
  expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  await page.getByRole('button', { name: '새 빈 검토 입력서 준비 확인', exact: true }).click()
  await page.getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true }).click()
  await page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }).fill('12000')
  await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  await page.getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true }).click()
  expect(await (await request.get(`${base}/${id}?dataMode=customer`, { headers })).json()).toEqual(
    view,
  )
  expect((await stats(request)).counts).toEqual(afterLostAck.counts)
  expect(
    (
      await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
    ).status(),
  ).toBe(200)
  await panel
    .getByRole('button', { name: '현재 권한으로 서버 입력서 다시 조회', exact: true })
    .click()
  await expectServerErrorDetails(panel, 'HTTP 404')
  await expect(panel.getByTestId('server-customer-review-initial')).toHaveCount(0)
  expect((await request.get(`${base}/${id}?dataMode=customer`, { headers })).status()).toBe(404)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  await panel
    .getByRole('button', { name: '현재 권한으로 서버 입력서 다시 조회', exact: true })
    .click()
  await expect(panel.getByTestId('server-customer-review-initial')).toContainText(id!)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(panel.getByTestId('server-customer-review-initial')).toContainText(id!)
  await page.getByRole('link', { name: '서버 업무 요약으로 돌아가기', exact: true }).click()
  await page.waitForURL('**/screens/overview')
  await page.goBack()
  await expect(panel.getByTestId('server-customer-review-initial')).toContainText(id!)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: resolve(output, 'initial-mobile.png') })
  const final = await stats(request),
    transport = final.journal.filter((x: { path: string }) => x.path.startsWith(base))
  expect(
    transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  ).toBe(true)
  expect(final.counts).toEqual(afterLostAck.counts)
  await writeFile(
    resolve(output, 'initial-proof.json'),
    JSON.stringify(
      {
        scope:
          'initial server customer review only; synthetic actor/organization/writer; actual Next HTTP/UoW/migrated isolatedDB; customer integration deferred',
        view,
        network,
        before: before.counts,
        afterLostAck: afterLostAck.counts,
        final: final.counts,
        transport,
        checks: {
          cancelNoWrite: true,
          repeatedClickOneCreate: true,
          lostAckSameKeyAfterReload: true,
          conflict409: true,
          revisit: true,
          mockDraftNotSent: true,
          currentMembership404: true,
          back: true,
          mobile390: true,
        },
        wholeJ08: 'UNRUN: partial replacement/mixing/recalculation has no server contract',
      },
      null,
      2,
    ) + '\n',
  )
})
