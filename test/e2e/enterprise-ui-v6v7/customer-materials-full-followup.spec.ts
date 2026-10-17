import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { EnterpriseEvidenceFixtureId } from '@/application/enterprise/evidence-demo-fixtures'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
const org = '00000000-0000-4000-8000-000000000201',
  root = `/api/organizations/${org}/enterprise`,
  headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  output = resolve(
    enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j07-j08-full-followup/browser'),
    'customer-materials-full',
  )
/** 대형 실행 보류 상태에서는 수집조차 실행하지 않는다. 별도 조율 뒤 전용 서버와 함께 활성화한다. */
test.skip(
  process.env.ENTERPRISE_UI_J08_FULL_FOLLOWUP !== 'true',
  '추가 native fixture·실브라우저 실행 조율 필요',
)
async function initial(page: Page, fixture: EnterpriseEvidenceFixtureId, publicPointer = false) {
  await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  await page.getByLabel('합성 구조 선택', { exact: true }).selectOption(fixture)
  const p = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  await expect(
    p.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  ).toBeEnabled()
  if (publicPointer)
    await p
      .getByRole('checkbox', { name: '공개 고정 참조 · aws-h100-on-demand', exact: true })
      .check()
  await p.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/customer-reviews'),
  )
  await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  const response = await created
  expect(response.status(), await response.text()).toBe(201)
  const fixed = await response.json()
  await expect(p.getByTestId('server-customer-review-initial')).toContainText(fixed.id)
  await expect(p.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  const materials = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  await materials
    .getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true })
    .click()
  await expect(materials.getByLabel('자료 업무 ID', { exact: true })).not.toHaveValue('')
  return materials
}
async function save(page: Page, kind: 'material' | 'evaluation') {
  const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  await p
    .getByRole('button', {
      name: kind === 'material' ? '자료 개정 저장 확인' : '현재 자료로 새 평가 확인',
      exact: true,
    })
    .click()
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      r.url().endsWith(kind === 'material' ? '/material-revisions' : '/evaluations'),
  )
  await page
    .getByRole('button', {
      name: kind === 'material' ? '고정 자료 개정 저장' : '새 평가 서버 고정',
      exact: true,
    })
    .click()
  const response = await created
  expect(response.status(), await response.text()).toBe(201)
  const fixed = await response.json()
  await expect(
    p.getByTestId(kind === 'material' ? 'customer-material-fixed' : 'customer-evaluation-fixed'),
  ).toContainText(fixed.id)
  await expect(
    p.getByTestId(kind === 'material' ? 'customer-material-fixed' : 'customer-evaluation-fixed'),
  ).toContainText('not_approved')
}
async function ids(page: Page) {
  return page.evaluate(() => ({
    review: sessionStorage.getItem('enterprise-server-ref:customerReview')!,
    material: sessionStorage.getItem('enterprise-server-ref:customerMaterial')!,
    evaluation: sessionStorage.getItem('enterprise-server-ref:customerEvaluation')!,
  }))
}
async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(`${root}/${path}`, { headers })
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  return response.json()
}
test('J08 공개 고정 pointer·Economic1·customer CSV·정정 후 과거 manifest를 실제 Next 브라우저로 대조', async ({
  page,
  request,
}) => {
  await mkdir(output, { recursive: true })
  const p = await initial(page, 'OPS-MONTH', true)
  await expect(page.getByTestId('server-customer-review-initial')).toContainText(
    '내부값 0개 · 관측 0개 · 공개 pointer 1개',
  )
  await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  await p.getByRole('checkbox', { name: 'quality · 합성 기간 비용 10 USD', exact: true }).check()
  await p
    .getByRole('checkbox', { name: 'quality · 합성 측정 자료 · 서버 필드 확인', exact: true })
    .check()
  await save(page, 'material')
  const firstIds = await ids(page),
    firstMaterial = await read<CustomerReviewMaterialRevision>(
      request,
      `customer-reviews/${firstIds.review}/material-revisions/${firstIds.material}?dataMode=customer`,
    )
  expect(firstMaterial.publicReferences).toEqual([
    { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
  ])
  expect(firstMaterial.requirements[0]?.missingFields).toEqual([
    'qualityPopulation',
    'reviewMinutes',
  ])
  await p.getByLabel('새 평가 종류', { exact: true }).selectOption('economic')
  await save(page, 'evaluation')
  const firstEvaluationIds = await ids(page),
    firstLink = await read<CustomerReviewEvaluationLink>(
      request,
      `customer-reviews/${firstIds.review}/evaluations/${firstEvaluationIds.evaluation}?dataMode=customer`,
    ),
    firstNative = await read<ObservationViewDto>(
      request,
      `economic-evaluations/${firstLink.run.runId}?dataMode=customer`,
    )
  expect(firstNative.revision.recordKind).toBe('economic_evaluation')
  if (firstNative.revision.recordKind !== 'economic_evaluation')
    throw new Error('Economic native result required')
  const firstRevision = firstNative.revision
  expect(firstRevision.document).toMatchObject({
    cost: { status: 'unknown', knownPartial: '10' },
    value: { status: 'unknown' },
    roi: { status: 'unknown' },
    syntheticDependency: true,
  })
  await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 10 USD')
  const reportPanel = page.getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
  await expect(
    reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  ).toBeEnabled()
  await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  )
  await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  const response = await created
  expect(response.status()).toBe(201)
  const receipt = (await response.json()) as EnterpriseReviewExportReceipt
  expect(receipt).toMatchObject({
    dataMode: 'customer',
    artifactFormat: 'csv',
    fixed: {
      runId: firstRevision.id,
      fingerprint: firstRevision.payloadHash,
      fingerprintBasis: 'revision_payload_hash',
    },
    syntheticDependency: true,
    returnPosition: { path: `/enterprise/${org}/reviews` },
  })
  const file = await request.get(
    `${root}/review-exports/${receipt.id}/download?dataMode=customer`,
    { headers },
  )
  expect(file.status()).toBe(200)
  const bytes = await file.body()
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(receipt.contentHash)
  const href = await reportPanel
    .getByRole('link', { name: 'P01 고정 출력 페이지', exact: true })
    .getAttribute('href')
  expect(new URL(href!, enterpriseUiOrigin(3192, 'localhost')).searchParams.get('dataMode')).toBe(
    'customer',
  )
  await page.goto(href!)
  await expect(
    page.getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true }),
  ).toBeVisible()
  const back = await page
    .getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true })
    .getAttribute('href')
  expect(new URL(back!, enterpriseUiOrigin(3192, 'localhost')).searchParams.get('dataMode')).toBe(
    'customer',
  )
  await page.getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true }).click()
  await expect(page.getByTestId('server-native-economic')).toContainText(firstRevision.id)
  await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  await p
    .getByRole('checkbox', { name: 'quality · 합성 기간 비용 20 USD 정정', exact: true })
    .check()
  await p
    .getByRole('checkbox', { name: 'quality · 합성 측정 자료 · 서버 필드 확인', exact: true })
    .check()
  await save(page, 'material')
  await p.getByLabel('새 평가 종류', { exact: true }).selectOption('economic')
  await save(page, 'evaluation')
  await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 20 USD')
  const nextIds = await ids(page),
    nextLink = await read<CustomerReviewEvaluationLink>(
      request,
      `customer-reviews/${nextIds.review}/evaluations/${nextIds.evaluation}?dataMode=customer`,
    )
  expect(nextLink.run.runId).not.toBe(firstLink.run.runId)
  expect(nextLink.run.inputHash).not.toBe(firstLink.run.inputHash)
  expect(
    await read<CustomerReviewMaterialRevision>(
      request,
      `customer-reviews/${firstIds.review}/material-revisions/${firstIds.material}?dataMode=customer`,
    ),
  ).toEqual(firstMaterial)
  expect(
    await read<ObservationViewDto>(
      request,
      `economic-evaluations/${firstRevision.id}?dataMode=customer`,
    ),
  ).toEqual(firstNative)
  const report = await read<EnterpriseReviewReport>(
    request,
    `reviews/economic/${firstRevision.id}?dataMode=customer&projection=full&expectedFingerprint=${firstRevision.payloadHash}`,
  )
  expect(report.document).toEqual(firstRevision.document)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByTestId('server-native-economic')).toContainText(nextLink.run.runId)
  await page.screenshot({ path: resolve(output, 'public-economic-mobile.png'), fullPage: true })
  await writeFile(
    resolve(output, 'public-economic.json'),
    JSON.stringify(
      {
        fixture: 'synthetic_customer_mode',
        publicPointer: 'actual_fixed_bundle',
        firstMaterial,
        firstLink,
        firstNative,
        receipt,
        nextLink,
        report,
        csvHash: receipt.contentHash,
      },
      null,
      2,
    ),
  )
})
test('J08 native 견적·가정 매출 선택은 미입수·합성·not_approved 상태를 보존한다', async ({
  page,
  request,
}) => {
  await mkdir(output, { recursive: true })
  const evidence = []
  for (const [fixture, key, candidate] of [
    ['B-CASH', 'contract', '합성 견적 · 체결·지급 미확인'],
    ['P-PRODUCT', 'revenue', '합성 가정 매출 · 인식 7 USD·환불 2 USD'],
  ] as const) {
    const p = await initial(page, fixture)
    await p.getByLabel(`자료 변경 · ${key}`, { exact: true }).selectOption('replace')
    await p.getByRole('checkbox', { name: `${key} · ${candidate}`, exact: true }).check()
    await save(page, 'material')
    const saved = await ids(page),
      material = await read<CustomerReviewMaterialRevision>(
        request,
        `customer-reviews/${saved.review}/material-revisions/${saved.material}?dataMode=customer`,
      ),
      need = material.requirements.find((n) => n.key === key)!
    expect(material).toMatchObject({
      completeness: key === 'contract' ? 'unknown' : 'partial',
      syntheticDependency: true,
      approvalState: 'not_approved',
    })
    if (key === 'contract') {
      expect(need.providedFields).toEqual([])
      expect(need.missingFields).toEqual(['paymentEvents', 'servicePeriod', 'terminationTerms'])
    } else {
      expect(need.providedFields).toContain('recognizedRevenue')
      expect(need.providedFields).toContain('refunds')
      expect(need.missingFields).toEqual(['supportHours'])
    }
    evidence.push({ fixture, key, material })
    await page.reload()
    await expect(page.getByTestId('customer-material-fixed')).toContainText(material.id)
  }
  await writeFile(resolve(output, 'quote-revenue.json'), JSON.stringify(evidence, null, 2))
})
