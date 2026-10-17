import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
const names = ['perceptron/perceptron-mk1.5', 'fireworks/ember-1'] as const
const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' }
const output = resolve(
  enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j01-followup/browser-r1'),
  'public-api-candidates',
)
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
async function control(request: APIRequestContext, permissions: object) {
  const r = await request.post('/__ui-fixture/j01-control', { headers, data: { permissions } })
  expect(r.status()).toBe(200)
}
async function expectDenied(page: Page) {
  const alert = page.getByRole('alert').filter({
    hasText: '현재 권한으로 이 자료를 확인할 수 없습니다.',
  })
  await expect(alert).toBeVisible()
  const details = alert.locator('..').locator('details')
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await expect(details).toContainText(/\bHTTP 403\b/)
  await details.locator('summary').click()
}
test('J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일', async ({
  page,
  request,
}) => {
  test.setTimeout(300000)
  await mkdir(output, { recursive: true })
  const b = (await (
    await request.get('/__ui-fixture/bootstrap')
  ).json()) as ServerWorkspaceBootstrap
  expect(b.publicApi).toBeTruthy()
  const publicPath = `/api/catalog/releases/${b.publicApi!.releaseId}/prices`
  const publicResponse = await request.get(publicPath, { headers })
  expect(publicResponse.status()).toBe(200)
  expect(publicResponse.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  const fixed = (await publicResponse.json()) as PublishedPriceObservationData
  expect(fixed.observations).toHaveLength(4)
  expect(new Set(fixed.observations.map((o) => o.price.modelId))).toEqual(new Set(names))
  expect(
    fixed.observations.every(
      (o) => o.price.region === null && o.price.effectiveDateStatus === 'unknown',
    ),
  ).toBe(true)
  const network: { method: string; url: string; body: unknown }[] = [],
    errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().includes('/enterprise/tca-') && r.method() === 'POST')
      network.push({ method: r.method(), url: r.url(), body: r.postDataJSON() })
  })
  await page.goto('/enterprise/synthetic-server/screens/service')
  await expect(panel(page, names[0])).toBeVisible()
  await expect(page.getByLabel('문의 초안 건수')).toHaveValue('20000')
  await expect(panel(page, names[0])).toContainText('백만 토큰 입력 0.15 / 출력 1.5 USD')
  await expect(panel(page, names[1])).toContainText('백만 토큰 입력 3 / 출력 15 USD')
  const beforeCancel = await stats(request)
  await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  await button(page, '공개 후보 저장 취소').click()
  expect((await stats(request)).counts).toEqual(beforeCancel.counts)
  const writeStart = network.length
  const save = async (name: string) => {
    await button(page, `공개 후보 수량 저장 · ${name}`).click()
    await button(page, '공개 후보 새 개정 저장').evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
      el.click()
    })
    await expect(panel(page, name).getByTestId(`public-ledger-${name}`)).toBeVisible()
  }
  await save(names[0])
  await save(names[1])
  expect(network.slice(writeStart).filter((x) => /tca-ledgers$/.test(x.url))).toHaveLength(2)
  const root = `/api/organizations/${b.scenario.tca.organizationId}/enterprise`
  const original: TcaEvaluationView[] = []
  for (const [index, name] of names.entries()) {
    await button(page, `공개 후보 TC 미리보기 · ${name}`).click()
    await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
      'PRICE_EFFECTIVE_DATE_UNCONFIRMED',
    )
    await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
      'human-review',
    )
    await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
      'retry-usage',
    )
    const count = (await stats(request)).counts.tca
    await button(page, `공개 후보 TC 고정 · ${name}`).evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
    })
    await expect(panel(page, name).getByTestId(`public-fixed-${name}`)).toContainText(
      `직접비 부분금액 ${index === 0 ? '21' : '270'} USD`,
    )
    expect((await stats(request)).counts.tca).toBe(count + 1)
    const inputPriceId = fixed.observations.find(
      (o) => o.price.modelId === name && o.price.dimension === 'input_token',
    )!.price.id
    const runId = await page.evaluate(
      (id) => sessionStorage.getItem(`enterprise-server-ref:publicApiRun-${id}`),
      inputPriceId,
    )
    const run = await request.get(`${root}/tca-evaluations/${runId}?dataMode=demo`, { headers })
    expect(run.status()).toBe(200)
    const view = (await run.json()) as TcaEvaluationView
    expect(view.document?.result.total.status).toBe('unknown')
    expect(view.document?.result.claimEligibility).toEqual({
      boundaryTotal: false,
      realizedSavings: false,
    })
    original.push(view)
  }
  await page.screenshot({ path: resolve(output, 'same-20000-desktop.png'), fullPage: true })
  const countBeforeVisit = (await stats(request)).counts
  await page
    .locator('summary')
    .filter({ hasText: /^업무 정의·요구 조건 · 화면 이동$/ })
    .click()
  const navigation = page.getByRole('navigation', { name: '서버 11개 화면', exact: true })
  await expect(navigation).toBeVisible()
  await navigation.getByRole('link', { name: '비용·경제성', exact: true }).click()
  await page.waitForURL('**/screens/economics**')
  await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
    '직접비 부분금액 270 USD',
  )
  await page.reload()
  await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
    '직접비 부분금액 21 USD',
  )
  expect((await stats(request)).counts).toEqual(countBeforeVisit)
  await page.getByLabel('문의 초안 건수').fill('10000')
  await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  await page.getByRole('dialog').press('Escape')
  expect((await stats(request)).counts).toEqual(countBeforeVisit)
  await save(names[0])
  await expect(panel(page, names[0])).toContainText('20000000 input_token / 5000000 output_token')
  await expect(page.getByText('공통 수량 비교 보류', { exact: true })).toBeVisible()
  await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  await expect(panel(page, names[0]).getByTestId(`public-preview-${names[0]}`)).toBeVisible()
  await button(page, `공개 후보 TC 고정 · ${names[0]}`).click()
  await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
    '직접비 부분금액 10.5 USD',
  )
  for (const v of original)
    expect(
      await (
        await request.get(`${root}/tca-evaluations/${v.runId}?dataMode=demo`, { headers })
      ).json(),
    ).toEqual(v)
  await control(request, { process: 'denied' })
  const deniedBefore = (await stats(request)).counts
  await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  await expectDenied(page)
  expect((await stats(request)).counts).toEqual(deniedBefore)
  await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
    '직접비 부분금액 10.5 USD',
  )
  expect(await (await request.get(publicPath, { headers })).json()).toEqual(fixed)
  await control(request, { read: 'denied' })
  await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  await expectDenied(page)
  await expect(page.getByTestId(`public-fixed-${names[0]}`)).toHaveCount(0)
  const masked = await request.get(`${root}/tca-evaluations/${original[0]!.runId}?dataMode=demo`, {
    headers,
  })
  expect(await masked.json()).toMatchObject({
    access: 'restricted',
    document: null,
    sourceWarnings: [],
  })
  await control(request, { read: 'allowed', process: 'allowed' })
  await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
    '직접비 부분금액 10.5 USD',
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
    '직접비 부분금액 270 USD',
  )
  const mobileNavigation = page.getByRole('navigation', { name: '서버 11개 화면' })
  await expect(mobileNavigation).toBeHidden()
  await page.locator('summary').filter({ hasText: '비용·경제성 · 화면 이동' }).click()
  await expect(mobileNavigation).toBeVisible()
  await page
    .getByRole('navigation', { name: '서버 11개 화면' })
    .getByRole('link', { name: '업무 정의·요구 조건', exact: true })
    .click()
  await page.waitForURL('**/screens/service**')
  await expect(panel(page, names[0])).toBeVisible()
  await page.goBack()
  await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
    '직접비 부분금액 10.5 USD',
  )
  await page.screenshot({ path: resolve(output, 'corrected-mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`).scrollIntoViewIfNeeded()
  await page.screenshot({ path: resolve(output, 'mobile-viewport.png') })
  const next = await (await request.get('/__ui-fixture/next-http-status')).json()
  expect(next.containerReads).toBeGreaterThan(0)
  expect(next.databaseReads).toBeGreaterThan(0)
  const finish = await stats(request)
  expect(
    finish.journal
      .filter((x: { path: string; transport?: string }) => x.path.includes('/enterprise/tca-'))
      .every((x: { transport?: string }) => x.transport === 'actual-next-http-webpack'),
  ).toBe(true)
  expect(errors).toEqual([])
  for (const command of network.filter((x) => /tca-ledgers(?:$|\/[^/]+\/revisions$)/.test(x.url))) {
    const body = command.body as { publicRates: object[] }
    expect(body.publicRates).toHaveLength(2)
    for (const row of body.publicRates) {
      expect(row).not.toHaveProperty('rate')
      expect(row).not.toHaveProperty('origin')
    }
  }
  await writeFile(
    resolve(output, 'proof.json'),
    JSON.stringify(
      {
        journey: 'J01',
        oracle:
          '문의 초안 20,000건, API 두 후보, 재시도·공수·가격 개정 연결; 직접 비용·공수·미확인·선택 조건을 같은 범위로 표시',
        publicPrice: fixed,
        originalRuns: original,
        network,
        next,
        counts: finish.counts,
        transport:
          'actual compiled Next HTTP + Chromium + migrated isolated PGlite; synthetic actor/publication/rights/usage',
        checks: {
          cancelNoWrite: true,
          repeatedClickOneWrite: true,
          revisit: true,
          correctionPreservesOldRuns: true,
          currentProcessDenied: true,
          currentReadMasks: true,
          back: true,
          mobile390: true,
          totalUnknown: true,
          partialAmounts: ['21', '270'],
          customerIntegration: 'deferred',
        },
      },
      null,
      2,
    ) + '\n',
  )
})
