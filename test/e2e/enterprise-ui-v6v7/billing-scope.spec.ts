import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Locator } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  disabled = process.env.ENTERPRISE_UI_BILLING_TEST === 'disabled',
  output = resolve(
    enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j07-followup/browser'),
    'billing-scope',
  )
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
async function expectErrorDetails(panel: Locator, expected: string) {
  await expect(panel.getByRole('alert')).toBeVisible()
  const details = panel.locator('details').filter({ hasText: expected })
  await expect(details).toHaveCount(1)
  await expect(details).not.toHaveAttribute('open', '')
  await details
    .locator('summary')
    .filter({ hasText: /^오류 상세$/ })
    .click()
  await expect(details).toHaveAttribute('open', '')
  await expect(details).toContainText(expected)
}
test('J07 writer 비활성 actual Next422는 청구 저장을 만들지 않는다', async ({ page, request }) => {
  test.skip(!disabled, 'writer 비활성 격리 process')
  await mkdir(output, { recursive: true })
  const before = await stats(request)
  await page.goto('/enterprise/synthetic-server/screens/actuals')
  const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  await expect(
    panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  ).toBeEnabled()
  await panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }).click()
  const rejected = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `${base}/billing-demo-imports`,
  )
  await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
  const disabledResponse = await rejected
  expect(disabledResponse.status(), await disabledResponse.text()).toBe(422)
  await expectErrorDetails(panel, 'HTTP 422')
  const after = (await stats(request)).counts
  // 거부 응답의 공통 멱등 기록은 남지만 업무 저장·head·감사는 증가하지 않습니다.
  const { completed_keys: beforeKeys, ...beforeBusiness } = before.counts
  const { completed_keys: afterKeys, ...afterBusiness } = after
  expect(afterBusiness).toEqual(beforeBusiness)
  expect(afterKeys).toBe(beforeKeys + 1)
  await writeFile(
    resolve(output, 'disabled-proof.json'),
    JSON.stringify(
      {
        before: before.counts,
        after: (await stats(request)).counts,
        status: 422,
        transport: (await stats(request)).journal.filter((x: { path: string }) =>
          x.path.includes('/billing-'),
        ),
        writer: 'defaultfalse; isolatedprocess only',
      },
      null,
      2,
    ) + '\n',
  )
})
test('J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일', async ({
  page,
  request,
}) => {
  test.skip(disabled, 'writer 활성 합성 process')
  test.setTimeout(300000)
  await mkdir(output, { recursive: true })
  const before = await stats(request),
    oldRun = before.initialRunId,
    oldPath = `${base}/tca-evaluations/${oldRun}?dataMode=demo`,
    old = await (await request.get(oldPath, { headers })).json(),
    network: { path: string; key: string | null; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/billing'))
      network.push({
        path: new URL(r.url()).pathname,
        key: r.headers()['idempotency-key'] ?? null,
        body: r.postDataJSON(),
      })
  })
  await page.goto('/enterprise/synthetic-server/screens/actuals')
  const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
    open = panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
    save = page.getByRole('button', { name: '청구 단계 저장', exact: true })
  await expect(open).toBeEnabled()
  await open.click()
  await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  expect((await stats(request)).counts).toEqual(before.counts)
  await open.click()
  await save.evaluate((el: HTMLButtonElement) => {
    el.click()
    el.click()
    el.click()
  })
  await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  expect(network.filter((n) => n.path.endsWith('billing-demo-imports'))).toHaveLength(1)
  const initialImport = await page.evaluate(() =>
    sessionStorage.getItem('enterprise-server-ref:billingImport'),
  )
  const initialPreview = await (
    await request.get(`/api/billing/imports/${initialImport}`, { headers })
  ).json()
  expect(initialPreview.import.totals).toBeDefined()
  expect((await stats(request)).counts.billing_imports).toBe(before.counts.billing_imports + 1)
  expect((await stats(request)).counts.billing_admissions).toBe(
    before.counts.billing_admissions + 1,
  )
  await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  expect((await stats(request)).counts.billing_heads).toBe(before.counts.billing_heads)
  await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  await save.click()
  await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  await panel
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('j07-invoice-event-1')
  await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  await save.click()
  await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  await expect(panel.getByTestId('billing-comparison')).toContainText('전체 TCA false')
  await expect(panel.getByTestId('billing-comparison')).toContainText('saving null')
  const mappingId = await page.evaluate(() =>
      sessionStorage.getItem('enterprise-server-ref:billingMapping'),
    ),
    originalRevision = await page.evaluate(() =>
      sessionStorage.getItem('enterprise-server-ref:billingOriginalRevision'),
    ),
    mappingPath = `${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${originalRevision}`,
    originalMapping = await (await request.get(mappingPath, { headers })).json(),
    firstResponse = await request.get(
      `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${originalRevision}&join=cost_only`,
      { headers },
    ),
    first = await firstResponse.json()
  expect(firstResponse.headers()['cache-control']).toBe('private, no-store')
  expect(first.costComparison).toMatchObject({
    planned: '25',
    actual: '25',
    delta: '0',
    wholeTca: false,
  })
  expect(first.saving).toBeNull()
  expect(first.lineage.sources[0].parser.artifactHash).toHaveLength(64)
  const countsAfterBase = (await stats(request)).counts
  await page.reload()
  await expect(panel.getByTestId('billing-comparison')).toContainText(first.dataFingerprint)
  expect((await stats(request)).counts).toEqual(countsAfterBase)
  await panel.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  await open.click()
  await save.click()
  await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  const correctedImport = await page.evaluate(() =>
    sessionStorage.getItem('enterprise-server-ref:billingImport'),
  )
  expect(correctedImport).not.toBeNull()
  const rejected = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/billing/imports/${correctedImport}/confirm`,
  )
  await save.click()
  const conflictResponse = await rejected
  expect(conflictResponse.status(), await conflictResponse.text()).toBe(409)
  await expect(panel.getByRole('alert')).toContainText('다른 변경이 있습니다.')
  await expectErrorDetails(panel, 'HTTP 409')
  expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals)
  await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  await panel.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  await save.evaluate((el: HTMLButtonElement) => {
    el.click()
    el.click()
  })
  await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals + 1)
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('BILLING_MAPPING_MISSING')
  expect(await (await request.get(mappingPath, { headers })).json()).toEqual(originalMapping)
  // 동일 원문 재송은 고정 admission을 재사용하며 GET으로 현재 confirmed 상태를 확인합니다.
  await open.click()
  await save.click()
  await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  await panel
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('j07-invoice-event-1')
  await panel.getByRole('button', { name: '청구 비교 범위 새 개정 확인', exact: true }).click()
  await save.click()
  await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  const currentRevision = await page.evaluate(() =>
      sessionStorage.getItem('enterprise-server-ref:billingMappingRevision'),
    ),
    secondResponse = await request.get(
      `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only`,
      { headers },
    ),
    second = await secondResponse.json()
  expect(second.dataFingerprint).not.toBe(first.dataFingerprint)
  expect(second.saving).toBeNull()
  expect(second.costComparison.wholeTca).toBe(false)
  const conflict = await request.get(
    `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only&expectedFingerprint=${first.dataFingerprint}`,
    { headers },
  )
  expect(conflict.status()).toBe(409)
  await panel.getByRole('button', { name: '이전 고정 청구 범위 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-historical')).toContainText(originalRevision!)
  expect(await (await request.get(mappingPath, { headers })).json()).toMatchObject({
    revision: originalMapping.revision,
  })
  await panel.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('OUTCOME_MISSING')
  await expect(panel.getByTestId('billing-comparison')).toContainText('COUNTERFACTUAL_MISSING')
  const afterCorrection = (await stats(request)).counts
  expect(await (await request.get(oldPath, { headers })).json()).toEqual(old)
  expect(afterCorrection.tca).toBe(before.counts.tca)
  expect(afterCorrection.baselines).toBe(before.counts.baselines)
  const confirmed = network.filter((n) => n.path.endsWith('/confirm')).at(-1)!
  const replay = await request.post(confirmed.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': confirmed.key!,
    },
    data: confirmed.body,
  })
  expect(replay.status()).toBe(200)
  expect((await stats(request)).counts).toEqual(afterCorrection)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expectErrorDetails(panel, 'HTTP 404')
  await expect(panel.getByTestId('billing-comparison')).toHaveCount(0)
  await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  const billingSourceId = second.lineage.sources[0].source.id
  expect(
    (
      await request.post('/__ui-fixture/billing-control', {
        headers,
        data: { sourceId: billingSourceId, process: 'denied' },
      })
    ).status(),
  ).toBe(200)
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expectErrorDetails(panel, 'VALIDATION_BLOCKED · HTTP 422')
  await expect(panel.getByTestId('billing-comparison')).toHaveCount(0)
  await panel.getByRole('button', { name: '이전 고정 청구 범위 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-historical')).toContainText(originalRevision!)
  expect((await request.get(mappingPath, { headers })).status()).toBe(200)
  expect(
    (
      await request.get(
        `${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${currentRevision}`,
        { headers },
      )
    ).status(),
  ).toBe(200)
  expect(
    (
      await request.get(
        `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only`,
        { headers },
      )
    ).status(),
  ).toBe(422)
  expect(
    (
      await request.post('/__ui-fixture/billing-control', {
        headers,
        data: { sourceId: billingSourceId, process: 'allowed' },
      })
    ).status(),
  ).toBe(200)
  await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  await page.getByRole('button', { name: '전사 메뉴', exact: true }).click()
  await page.getByRole('link', { name: '결정 현황', exact: true }).click()
  await page.waitForURL('**/screens/overview*')
  await page.goBack()
  await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await panel.getByTestId('billing-comparison').scrollIntoViewIfNeeded()
  await page.screenshot({ path: resolve(output, 'comparison-mobile.png') })
  const final = await stats(request),
    transport = final.journal.filter((x: { path: string }) => x.path.includes('/billing'))
  expect(
    transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  ).toBe(true)
  expect(final.counts).toEqual(afterCorrection)
  await writeFile(
    resolve(output, 'proof.json'),
    JSON.stringify(
      {
        scope:
          'synthetic actor/org/CSV/writer; actual compiled Next HTTP production UoW/migrated isolatedDB',
        first,
        second,
        originalMapping,
        network,
        before: before.counts,
        after: final.counts,
        transport,
        checks: {
          cancelNoWrite: true,
          repeatedClickOnePreview: true,
          explicitReplacement409: true,
          correctionSignalOnce: true,
          oldMappingRevisionUnchanged: true,
          oldFixedTcaUnchanged: true,
          newComparisonFingerprint: true,
          wholeTcaFalseSavingNull: true,
          missingOutcomeAndCounterfactualUnknown: true,
          sameKeyConfirmReplay: true,
          currentMembership404: true,
          sourceProcess422PastRead200Recovery: true,
          revisit: true,
          back: true,
          mobile390: true,
        },
        remaining:
          'same-scope quality/value facade and TC/downstream billing lineage not yet integrated; original whole J07 adjudication separate',
      },
      null,
      2,
    ) + '\n',
  )
})
