import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { expectServerErrorDetails } from './server-error-details'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { BillingNativeLedgerView } from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { MeasurementDatasetViewDto } from '@/application/enterprise/dtos/observations'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
const org = '00000000-0000-4000-8000-000000000201',
  base = `/api/organizations/${org}/enterprise`,
  headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  output = resolve(
    enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j07-j08-native/browser'),
    'billing-native',
  )
test.skip(process.env.ENTERPRISE_UI_J07_NATIVE !== 'true', '전용 same-service native fixture 필요')
async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const r = await request.get(base + '/' + path, { headers })
  expect(r.status(), await r.text()).toBe(200)
  expect(r.headers()['cache-control']).toContain('no-store')
  return r.json()
}
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
async function ref(page: Page, name: string) {
  return page.evaluate((n) => sessionStorage.getItem(`enterprise-server-ref:${n}`)!, name)
}
async function billingSave(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
}
async function resultSave(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: '청구 결과 서버 저장', exact: true }).click()
}
test('J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변', async ({
  page,
  request,
}) => {
  test.setTimeout(600000)
  await mkdir(output, { recursive: true })
  const before = await stats(request),
    commands: { path: string; key: string | null; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/enterprise/'))
      commands.push({
        path: new URL(r.url()).pathname,
        key: r.headers()['idempotency-key'] ?? null,
        body: r.postDataJSON(),
      })
  })
  await page.goto('/enterprise/synthetic-server/screens/actuals')
  const billing = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
    obs = page.getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }),
    native = page.getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true })
  await expect(
    billing.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  ).toBeEnabled()
  await billingSave(page, '청구 미리보기 저장 확인')
  await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  await billingSave(page, '청구 확정·정정 확인')
  await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  const datasets = []
  for (const kind of ['labor', 'quality'] as const) {
    await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption(kind)
    await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
    await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
    await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
    await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
    await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
    await page.getByRole('button', { name: '청구 업무 입력 취소', exact: true }).click()
    await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
    await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
    await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(kind)
    await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(
      'generation 1',
    )
    datasets.push(await obs.getByTestId('billing-native-measurement-dataset').innerText())
  }
  await obs.getByRole('button', { name: '청구 업무 가치 초안 저장 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  await expect(obs.getByTestId('billing-native-value')).toContainText('draft')
  await obs
    .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
    .click()
  await billing
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('j07-native-invoice-event')
  await billingSave(page, '청구 비교 범위 고정 확인')
  await expect(billing.getByTestId('billing-mapping')).toContainText('generation 1')
  await billing.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  const mappingId = await ref(page, 'billingMapping'),
    prefix = `billing-native:${org}:${mappingId}`
  await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 결과 저장 취소', exact: true }).click()
  expect((await stats(request)).counts.billing_native_ledgers).toBe(
    before.counts.billing_native_ledgers,
  )
  await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  await page
    .getByRole('button', { name: '청구 결과 서버 저장', exact: true })
    .evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
      el.click()
    })
  await expect(native.getByTestId('billing-native-ledger')).toContainText('25 USD')
  const firstLedgerId = await ref(page, `${prefix}:ledger`),
    firstLedger = await read<BillingNativeLedgerView>(
      request,
      `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
    )
  expect(firstLedger.generation).toBe(1)
  expect(firstLedger.revision.lines[0]).toMatchObject({
    cashDate: null,
    origin: 'organization_record',
    evidenceLevel: 'assumed',
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  })
  expect((await stats(request)).counts.billing_native_ledgers).toBe(
    before.counts.billing_native_ledgers + 1,
  )
  await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 25 USD')
  await resultSave(page, '청구 새 TC 고정 확인')
  await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 25 USD')
  const firstTcId = await ref(page, `${prefix}:tc`),
    firstTc = await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`)
  expect(firstTc.document!.inputManifest.ledgerRevisionId).toBe(firstLedgerId)
  expect(firstTc.document!.inputManifest.costLineRevisions).toEqual(
    firstLedger.revision.lines.map((l) => ({ id: l.id, hash: l.payloadHash })),
  )
  expect(firstTc.document!.result.total.status).toBe('unknown')
  const csvResponse = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' && r.url().includes(`/tca-evaluations/${firstTcId}/export`),
  )
  await native.getByRole('button', { name: '청구 TC CSV 내려받기', exact: true }).click()
  const csv = await csvResponse
  expect(csv.status()).toBe(200)
  const csvBytes = await csv.body()
  expect(csvBytes.toString('utf8').split('\n')[0]).toContain('recognitionBasis')
  expect(csvBytes.toString('utf8')).toContain('period_cost')
  await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 25 USD')
  const firstEconomicId = await ref(page, `${prefix}:economic`),
    firstEconomic = await read<ObservationViewDto>(
      request,
      `economic-evaluations/${firstEconomicId}?dataMode=demo`,
    )
  if (firstEconomic.revision.recordKind !== 'economic_evaluation')
    throw new Error('native Economic required')
  expect(firstEconomic.revision.document).toMatchObject({
    cost: { status: 'unknown', knownPartial: '25' },
    outcome: { status: 'calculated', value: '80' },
    value: { status: 'unknown' },
    roi: { status: 'unknown' },
    syntheticDependency: true,
  })
  expect(firstEconomic.revision.document.manifest.costLedgerRevisionId).toBe(firstLedgerId)
  const fixedQuality = await read<MeasurementDatasetViewDto>(
    request,
    `measurement-datasets/${firstEconomic.revision.document.manifest.outcomeDatasetRevisionId}?dataMode=demo`,
  )
  expect(fixedQuality).toMatchObject({
    syntheticDependency: true,
    revision: { measurementKind: 'quality', datumBasis: 'assumed', cohort: { closed: false } },
  })
  expect(firstTc.document!.scenario.tca.outcome).toMatchObject({
    status: 'calculated',
    confidence: 'assumed',
    cohortComplete: false,
  })
  const reportPanel = page
    .getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
    .last()
  await expect(
    reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  ).toBeEnabled()
  await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  )
  await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  const receiptResponse = await created
  expect(receiptResponse.status()).toBe(201)
  const receipt = (await receiptResponse.json()) as EnterpriseReviewExportReceipt
  expect(receipt.fixed.runId).toBe(firstEconomicId)
  expect(receipt.fixed.fingerprint).toBe(firstEconomic.revision.payloadHash)
  const firstArtifactResponse = await request.get(
      `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
      { headers },
    ),
    firstArtifact = await firstArtifactResponse.body()
  expect(createHash('sha256').update(firstArtifact).digest('hex')).toBe(receipt.contentHash)
  const countsBeforeRevisit = (await stats(request)).counts
  await page.reload()
  await expect(native.getByTestId('billing-native-ledger')).toContainText(firstLedgerId)
  await expect(page.getByTestId('server-native-economic')).toContainText(firstEconomicId)
  expect((await stats(request)).counts).toEqual(countsBeforeRevisit)
  // 같은 dataset에 품질을80→70으로 정정한다. 새 청구30은 별도 current billing mapping을 요구한다.
  await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption('quality')
  await obs.getByRole('button', { name: '청구 업무 실적 현재 조회', exact: true }).click()
  await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 1')
  const rows = JSON.parse(await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).inputValue())
  rows[0].qualityPassedCount = '80'
  rows[0].jointPassedCount = '70'
  await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).fill(JSON.stringify(rows))
  await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
  await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
  await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 2')
  await obs
    .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
    .click()
  await billing.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  await billingSave(page, '청구 미리보기 저장 확인')
  await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  await billing.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  await billingSave(page, '청구 확정·정정 확인')
  await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  await billing
    .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
    .fill('j07-native-invoice-event')
  await billingSave(page, '청구 비교 범위 새 개정 확인')
  await expect(billing.getByTestId('billing-mapping')).toContainText('generation 2')
  await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  await expect(billing.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  await resultSave(page, '청구 native 원장 저장·정정 확인')
  await expect(native.getByTestId('billing-native-ledger')).toContainText('generation 2')
  await expect(native.getByTestId('billing-native-ledger')).toContainText('30 USD')
  const secondLedgerId = await ref(page, `${prefix}:ledger`),
    secondLedger = await read<BillingNativeLedgerView>(
      request,
      `billing-ledger-materializations/${secondLedgerId}?dataMode=demo`,
    )
  expect(secondLedger.ledgerId).toBe(firstLedger.ledgerId)
  expect(secondLedger.materialization.bindingHash).not.toBe(firstLedger.materialization.bindingHash)
  await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 30 USD')
  await resultSave(page, '청구 새 TC 고정 확인')
  await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 30 USD')
  await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 30 USD')
  await expect(page.getByTestId('server-native-economic')).toContainText('성과 calculated · 70')
  const secondTcId = await ref(page, `${prefix}:tc`),
    secondTc = await read<TcaEvaluationView>(
      request,
      `tca-evaluations/${secondTcId}?dataMode=demo`,
    ),
    secondEconomicId = await ref(page, `${prefix}:economic`),
    secondEconomic = await read<ObservationViewDto>(
      request,
      `economic-evaluations/${secondEconomicId}?dataMode=demo`,
    )
  expect(secondTc.fingerprint).not.toBe(firstTc.fingerprint)
  expect(secondEconomicId).not.toBe(firstEconomicId)
  expect(
    await read<BillingNativeLedgerView>(
      request,
      `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
    ),
  ).toEqual(firstLedger)
  expect(
    await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`),
  ).toEqual(firstTc)
  expect(
    await read<ObservationViewDto>(
      request,
      `economic-evaluations/${firstEconomicId}?dataMode=demo`,
    ),
  ).toEqual(firstEconomic)
  const afterArtifact = await request.get(
    `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
    { headers },
  )
  expect(await afterArtifact.body()).toEqual(firstArtifact)
  const materializeCommand = commands
      .filter((c) => c.path.endsWith('/ledger-materializations'))
      .at(-1)!,
    counts = (await stats(request)).counts
  const replay = await request.post(materializeCommand.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': materializeCommand.key!,
    },
    data: materializeCommand.body,
  })
  expect(replay.status()).toBe(201)
  expect((await stats(request)).counts).toEqual(counts)
  const sourceId = secondLedger.materialization.binding.admissions[0]!.source.id
  await request.post('/__ui-fixture/billing-control', {
    headers,
    data: { sourceId, process: 'denied' },
  })
  const deniedReplay = await request.post(materializeCommand.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': materializeCommand.key!,
    },
    data: materializeCommand.body,
  })
  expect(deniedReplay.status()).toBe(422)
  expect(
    await read<BillingNativeLedgerView>(
      request,
      `billing-ledger-materializations/${secondLedgerId}?dataMode=demo`,
    ),
  ).toEqual(secondLedger)
  await request.post('/__ui-fixture/billing-control', {
    headers,
    data: { sourceId, process: 'allowed' },
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByTestId('server-native-economic')).toContainText(secondEconomicId)
  await page.getByRole('button', { name: '전사 메뉴', exact: true }).click()
  await page.getByRole('link', { name: '결정 현황', exact: true }).click()
  await page.waitForURL('**/screens/overview*')
  await page.goBack()
  await expect(page.getByTestId('server-native-economic')).toContainText(secondEconomicId)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: resolve(output, 'billing-native-mobile.png'), fullPage: true })
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  await billing.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expectServerErrorDetails(billing, 'HTTP 404')
  await expect(page.getByTestId('billing-native-ledger')).toHaveCount(0)
  await expect(page.getByTestId('billing-native-tc')).toHaveCount(0)
  await expect(page.getByTestId('server-native-economic')).toHaveCount(0)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  await billing.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  await expect(page.getByTestId('server-native-economic')).toContainText(secondEconomicId)
  await writeFile(
    resolve(output, 'proof.json'),
    JSON.stringify(
      {
        scope:
          'actual compiled Next TCP/native UoW/formal0047 memory PGlite; synthetic actor/org/sources/inputs, no customer connection',
        datasets,
        firstLedger,
        secondLedger,
        firstTc,
        secondTc,
        firstEconomic,
        secondEconomic,
        receipt,
        csv: {
          sha256: createHash('sha256').update(csvBytes).digest('hex'),
          content: csvBytes.toString('utf8'),
          durableReplayProof: false,
        },
        commands,
        before: before.counts,
        after: (await stats(request)).counts,
        originalOracle:
          'partialAPI/labor/quality corrected, native new evaluation and old report immutable; no fullBudget-partialBilling savings',
      },
      null,
      2,
    ),
  )
})
