import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { expectServerErrorDetails } from './server-error-details'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { SharedResourceNativeView } from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  output = resolve(
    enterpriseUiOutputRoot(
      'output/enterprise-ui-v6v7/counterfactual-shared-resource/browser-connection/browser-r1',
    ),
  )
const factors = ['범위', '수요', '모델 구성', '가격', '운영', '환율', '세금·크레딧']
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
async function get<T>(request: APIRequestContext, path: string): Promise<T> {
  const r = await request.get(base + '/' + path, { headers })
  expect(r.status(), await r.text()).toBe(200)
  expect(r.headers()['cache-control']).toContain('no-store')
  return r.json()
}
async function ref(page: Page, name: string) {
  return page.evaluate((n) => sessionStorage.getItem('enterprise-server-ref:' + n)!, name)
}
async function save(page: Page, name: string, confirm: string) {
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: confirm, exact: true }).click()
}
test('actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단', async ({
  page,
  request,
}) => {
  test.setTimeout(600000)
  await mkdir(output, { recursive: true })
  const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  const writes: { path: string; key: string | null; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/billing-scope-mappings'))
      writes.push({
        path: new URL(r.url()).pathname,
        key: r.headers()['idempotency-key'] ?? null,
        body: r.postDataJSON(),
      })
  })
  await page.goto('/enterprise/synthetic-server/screens/actuals')
  const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  await expect(
    panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  ).toBeEnabled()
  await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  await save(page, '청구 확정·정정 확인', '청구 단계 저장')
  await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  await panel.getByLabel('고정 TC 반사실 연결', { exact: true }).check()
  await panel.getByLabel('재현 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  for (const factor of factors)
    await panel
      .getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true })
      .fill(seed.counterRunId)
  await panel
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('counter-shared-event')
  await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  expect(writes).toHaveLength(0)
  await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click({ clickCount: 3 })
  await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  expect(writes).toHaveLength(1)
  const mappingId = await ref(page, 'billingMapping'),
    revisionId = await ref(page, 'billingMappingRevision')
  const original = await get<BillingMappingView>(
    request,
    `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  )
  expect(original.revision.schemaVersion).toBe(2)
  expect(original.revision.counterfactual?.steps.map((s) => s.factor)).toEqual([
    'scope',
    'demand',
    'model_mix',
    'price',
    'operations',
    'fx',
    'tax_credits',
  ])
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 0 USD')
  await expect(panel.getByTestId('billing-variance-known')).toBeVisible()
  const counts = (await stats(request)).counts
  await page.reload()
  await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
    seed.counterRunId,
  )
  expect((await stats(request)).counts).toEqual(counts)
  await page.goto('/enterprise/synthetic-server/screens/resources')
  await page.goBack()
  await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
    seed.counterRunId,
  )
  // 정정 초안은 미선택 suffix를 명시하고 새 개정만 만든다.
  await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  await panel
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('counter-shared-event')
  for (const factor of factors.slice(1)) {
    await panel.getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true }).fill('')
    await panel
      .getByLabel(factor + ' 단계 선택 비용행 개정 ID · 선택 입력', { exact: true })
      .fill('')
  }
  await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  const historicalMapping = await get<BillingMappingView>(
    request,
    `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  )
  expect(historicalMapping.revision).toEqual(original.revision)
  expect(historicalMapping.generation).toBe(2)
  await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  await expectServerErrorDetails(panel, 'COMPARISON_SCOPE_MISMATCH · HTTP 422')
  await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  await expect(panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true })).toHaveValue(
    seed.wrongRunId,
  )
  const afterRejectedMapping = await get<BillingMappingView>(
    request,
    `billing-scope-mappings/${mappingId}?dataMode=demo`,
  )
  expect(afterRejectedMapping.generation).toBe(2)
  expect(afterRejectedMapping.revision.id).toBe(await ref(page, 'billingMappingRevision'))
  expect(
    (
      await get<BillingMappingView>(
        request,
        `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
      )
    ).revision,
  ).toEqual(original.revision)
  expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  await page.reload()
  await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
    seed.counterRunId,
  )
  const comparison = await (
    await request.get(
      base +
        `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
      { headers },
    )
  ).json()
  const sourceId = comparison.lineage.sources[0].source.id
  await request.post('/__ui-fixture/billing-control', {
    headers,
    data: { sourceId, process: 'denied' },
  })
  const replay = await request.post(writes[0]!.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': writes[0]!.key!,
    },
    data: writes[0]!.body,
  })
  expect(replay.status(), await replay.text()).toBe(422)
  expect((await replay.json()).code).toBe('VALIDATION_BLOCKED')
  expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  expect(
    (
      await get<BillingMappingView>(
        request,
        `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
      )
    ).revision,
  ).toEqual(original.revision)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  await writeFile(
    resolve(output, 'actuals-evidence.json'),
    JSON.stringify(
      {
        seed,
        original,
        historicalMapping,
        afterRejectedMapping,
        comparison,
        writes,
        processReplayStatus: replay.status(),
        stats: await stats(request),
      },
      null,
      2,
    ),
  )
})
test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  page,
  request,
}) => {
  test.setTimeout(600000)
  await mkdir(output, { recursive: true })
  const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  const nativeWrites: { path: string; key: string | null; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === base + '/shared-resource-ledgers')
      nativeWrites.push({
        path: new URL(r.url()).pathname,
        key: r.headers()['idempotency-key'] ?? null,
        body: r.postDataJSON(),
      })
  })
  await page.goto('/enterprise/synthetic-server/screens/resources')
  const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  await expect(
    resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  ).toBeEnabled()
  await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  await resource
    .getByRole('combobox', { name: '배부 업무 A 고정 개정', exact: true })
    .selectOption(seed.firstServiceRevisionId)
  await resource
    .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
    .selectOption(seed.secondServiceRevisionId)
  await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  const poolId = await ref(page, 'resource'),
    allocationId = await ref(page, `allocationRevision-${poolId}`)
  const boundary = await (
    await request.post('/__ui-fixture/shared-boundary', {
      headers,
      data: { allocationRevisionId: allocationId },
    })
  ).json()
  const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  await native
    .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
    .fill(boundary.boundaryRevisionId)
  await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  expect(nativeWrites).toHaveLength(0)
  const before = (await stats(request)).counts
  await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  await page
    .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
    .click({ clickCount: 3 })
  await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  expect(
    (await stats(request)).journal.filter(
      (r: { method: string; path: string }) =>
        r.method === 'POST' && r.path === base + '/shared-resource-ledgers',
    ),
  ).toHaveLength(1)
  const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
    ledgerId = await ref(page, prefix + ':ledger')
  const original = await get<SharedResourceNativeView>(
    request,
    `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  )
  expect(original.allocation.original).toMatchObject({
    status: 'calculated',
    value: { amount: '3000000' },
  })
  expect(
    original.allocation.allocations
      .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
      .sort(),
  ).toEqual(['1800000', '900000'])
  expect(original.allocation.capacityStatus).toBe('unknown')
  expect(original.allocation.realizedSavings).toBe(false)
  await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  const tcId = await ref(page, prefix + ':tc'),
    tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
  const downloaded = page.waitForEvent('download')
  await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  const download = await downloaded,
    path = await download.path()
  if (!path) throw new Error('CSV file required')
  const csv = await readFile(path)
  await writeFile(resolve(output, 'shared-native.csv'), csv)
  const counts = (await stats(request)).counts
  await page.reload()
  await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  expect((await stats(request)).counts).toEqual(counts)
  await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  await expect(
    native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  ).toBeDisabled()
  expect(
    await get<SharedResourceNativeView>(
      request,
      `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
    ),
  ).toEqual(original)
  expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  await page.goto('/enterprise/synthetic-server/screens/actuals')
  await page.goBack()
  await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  const newAllocationId = await ref(page, `allocationRevision-${poolId}`)
  const correctedBoundary = await (
    await request.post('/__ui-fixture/shared-boundary', {
      headers,
      data: { allocationRevisionId: newAllocationId },
    })
  ).json()
  await native
    .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
    .fill(correctedBoundary.boundaryRevisionId)
  await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  await expect(native.getByTestId('shared-resource-unallocated')).toContainText('600,000 KRW')
  await save(page, '공유 배부 원장 고정 확인', '공유 배부 서버 저장')
  await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  await expect(native.getByTestId('tc-preview-total')).toContainText('1,500,000 KRW')
  await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  await expect(native.getByTestId('tc-fixed-total')).toContainText('1,500,000 KRW')
  expect(
    await get<SharedResourceNativeView>(
      request,
      `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
    ),
  ).toEqual(original)
  expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  await page.screenshot({ path: resolve(output, 'resources-mobile.png'), fullPage: true })
  await request.post('/__ui-fixture/control', { headers, data: { role: 'viewer' } })
  const masked = await get<TcaEvaluationView>(
    request,
    `tca-evaluations/${await ref(page, prefix + ':tc')}?dataMode=demo`,
  )
  // synthetic/user assumption은 viewer의 organization_reference 읽기 범위에 남는다.
  expect(masked.access).toBe('available')
  const processReplay = await request.post(nativeWrites[0]!.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': nativeWrites[0]!.key!,
    },
    data: nativeWrites[0]!.body,
  })
  expect(processReplay.status(), await processReplay.text()).toBe(403)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  const readDenied = await request.get(
    base + `/tca-evaluations/${await ref(page, prefix + ':tc')}?dataMode=demo`,
    { headers },
  )
  expect(readDenied.status(), await readDenied.text()).toBe(404)
  const readDeniedBody = await readDenied.json()
  expect(readDeniedBody.code).toBe('NOT_FOUND')
  expect(readDeniedBody).not.toHaveProperty('document')
  await native.getByRole('button', { name: '공유 TC 현재 읽기 조회', exact: true }).click()
  await expectServerErrorDetails(native, 'HTTP 404')
  await expect(native.getByTestId('tc-fixed-total')).toHaveCount(0)
  await expect(native.getByTestId('shared-resource-original')).toHaveCount(0)
  await expect(
    native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }),
  ).toBeDisabled()
  await page.screenshot({
    path: resolve(output, 'resources-restricted-mobile.png'),
    fullPage: true,
  })
  await request.post('/__ui-fixture/control', {
    headers,
    data: { role: 'admin', memberStatus: 'active' },
  })
  await writeFile(
    resolve(output, 'resources-evidence.json'),
    JSON.stringify(
      {
        boundary,
        original,
        tc,
        csvHash: createHash('sha256').update(csv).digest('hex'),
        csvFilename: download.suggestedFilename(),
        viewerRead: masked.access,
        processReplayStatus: processReplay.status(),
        readDeniedStatus: readDenied.status(),
        readDeniedBody,
        nativeWrites,
        correctedBoundary,
        before,
        after: await stats(request),
      },
      null,
      2,
    ),
  )
})
