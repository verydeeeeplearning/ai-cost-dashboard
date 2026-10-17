import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type {
  ProviderServerOfferingRecord,
  ProviderServerFrozen,
  ProviderServerCostLedger,
} from '@/infrastructure/api-client/enterprise-provider-input-api-client'
import type { TcaServerLedger } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'

const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
const headers = {
  Authorization: 'Bearer synthetic-session',
  Origin: enterpriseUiOrigin(3193, 'localhost'),
  'x-ui-next-http': '1',
}
const out = resolve(enterpriseUiOutputRoot('.data/canonical-not-enabled'))
test.skip(
  process.env.ENTERPRISE_UI_NEXT_HTTP !== 'true',
  '격리 Next·합성 SQL 전용 설정에서 실행합니다.',
)
async function get(request: APIRequestContext, path: string) {
  const response = await request.get(path, { headers })
  expect(response.status(), await response.text()).toBe(200)
  return response.json()
}
async function post(request: APIRequestContext, path: string, data: unknown, status = 201) {
  const response = await request.post(path, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data,
  })
  expect(response.status(), await response.text()).toBe(status)
  return response.json()
}
async function responseFor(
  page: Page,
  suffix: string,
  action: () => Promise<unknown>,
  status = 201,
) {
  const pending = page.waitForResponse(
    (r) => r.url().endsWith(suffix) && r.request().method() === 'POST',
  )
  await action()
  const response = await pending
  expect(response.status(), await response.text()).toBe(status)
  return response.json()
}

test('공급 가격을 실제 원장·TC·상품 조건에 고정하고 독립 평가 정정 뒤 과거 금액을 보존합니다', async ({
  page,
  request,
}) => {
  test.setTimeout(600000)
  await mkdir(out, { recursive: true })
  const b = (await get(request, '/__ui-fixture/bootstrap')) as ServerWorkspaceBootstrap
  const boundary = (await post(request, `${base}/tca-ledgers`, {
    dataMode: 'demo',
    boundary: {
      ...b.ledgerDraft.boundary,
      period: b.measurement.fields.period,
      reportingCurrency: 'USD',
      fxPolicyRevisionId: null,
      expectedInputs: [{ key: 'provider.compute', categoryId: 'compute', required: true }],
      categoryScope: b.ledgerDraft.boundary.categoryScope.map((row) => ({
        ...row,
        status: row.categoryId === 'compute' ? 'included' : 'unknown',
      })),
    },
    lines: [],
  })) as TcaServerLedger
  await page.goto(
    `/enterprise/synthetic-server/screens/economics?editableLedger=${boundary.ledgerId}`,
  )
  const panel = page.getByRole('region', { name: '공급 상품·고정 가격 입력' })
  await expect(panel).toContainText(boundary.boundary.id)
  await panel.getByText('공급 상품·가격·평가 정정', { exact: true }).click()
  const offering = (await responseFor(page, '/provider-offerings', () =>
    panel.getByRole('button', { name: '새 합성 공급 상품 저장' }).click(),
  )) as ProviderServerOfferingRecord
  await expect(panel.getByTestId('provider-channel-status')).toContainText('점수 미평가')
  const proof = await post(
    request,
    '/__ui-fixture/provider-evidence',
    { offeringId: offering.offering.id },
    200,
  )
  expect(proof.syntheticDependency).toBe(true)
  await panel.getByLabel('공급 새 단가', { exact: true }).fill('6.88')
  await panel.getByLabel('공급 가격 원 통화', { exact: true }).fill('USD')
  await panel.getByLabel('공급 가격 시작 ISO').fill(boundary.boundary.period.start)
  await panel.getByLabel('공급 가격 종료 ISO').fill(boundary.boundary.period.end)
  await panel.getByLabel('공급 가격 시간대').fill(boundary.boundary.period.timeZone)
  await panel.getByLabel('공급 근거 고정 개정 ID').fill(proof.link.evidenceRevisionId)
  await panel.getByLabel('공급 적용성 고정 개정 ID').fill(proof.link.applicabilityRevisionId)
  const price = await responseFor(page, '/prices', () =>
    panel.getByRole('button', { name: '공급 가격 새 고정 개정 저장' }).click(),
  )
  await expect(panel.getByTestId('provider-fixed-price')).toContainText(price.payloadHash)
  await panel.getByLabel('공급 판단 채널').selectOption('technical_measurement')
  await panel.getByLabel('공급 판단 상태').selectOption('exact')
  await panel.getByLabel('공급 판단 이유').fill('독립 기술 채널의 합성 측정 가정')
  await panel.getByLabel('공급 기술 측정 이름').fill('synthetic-throughput')
  await panel.getByLabel('공급 기술 측정 값').fill('120')
  await panel.getByLabel('공급 기술 측정 단위').fill('request/hour')
  const technical = await responseFor(page, '/applications', () =>
    panel.getByRole('button', { name: '공급 독립 판단 개정 저장' }).click(),
  )
  await expect(panel.getByTestId('provider-channel-status')).toContainText('기술 측정 exact')
  await expect(panel.getByTestId('provider-channel-status')).toContainText('점수 미평가')
  await panel.getByRole('button', { name: '공급 입력 고정 확인' }).click()
  await page.getByRole('button', { name: '공급 저장 취소' }).click()
  await expect(panel.getByTestId('provider-input-reference')).toHaveCount(0)
  await panel.getByRole('button', { name: '공급 입력 고정 확인' }).click()
  const frozen = (await responseFor(page, '/frozen-inputs', () =>
    page.getByRole('button', { name: '공급 저장 확정' }).dblclick(),
  )) as ProviderServerFrozen
  await expect(panel.getByTestId('provider-input-subtotal')).toContainText('68.8 USD')
  expect(frozen.input.inputManifest.technicalMeasurement?.id).toBe(technical.id)
  expect(frozen.input.inputManifest.publicAssessment).toBeNull()
  await panel.getByLabel('공급 경계 포함 입력 key').fill('provider.compute')
  await responseFor(
    page,
    '/provider-input-consumers/preview',
    () => panel.getByRole('button', { name: '공급 가격 원장 미리보기' }).click(),
    200,
  )
  await expect(panel.getByTestId('provider-cost-preview')).toContainText('확인 부분합 68.8 USD')
  await panel.getByRole('button', { name: '공급 가격 부분합 새 원장 저장 확인' }).click()
  await page.getByRole('button', { name: '공급 저장 취소' }).click()
  expect(new URL(page.url()).searchParams.get('editableLedger')).toBe(boundary.ledgerId)
  await panel.getByRole('button', { name: '공급 가격 부분합 새 원장 저장 확인' }).click()
  const saved = (await responseFor(page, '/provider-input-consumers/ledgers', () =>
    page.getByRole('button', { name: '공급 저장 확정' }).dblclick(),
  )) as ProviderServerCostLedger
  await expect(page).toHaveURL(new RegExp(`editableLedger=${saved.ledgerId}`))
  await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  await responseFor(page, '/tca-evaluations', () =>
    page.getByRole('button', { name: '고정 저장 확인', exact: true }).click(),
  )
  const runInput = page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })
  await expect(runInput).not.toHaveValue('')
  const runId = await runInput.inputValue()
  const fixed = (await get(
    request,
    `${base}/tca-evaluations/${runId}?dataMode=demo`,
  )) as TcaEvaluationView
  expect(fixed.document?.result.total).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '68.8', currency: 'USD' },
  })
  await panel.getByLabel('공급 판단 채널').selectOption('public_assessment')
  await panel.getByLabel('공급 공개 점수').fill('8')
  await panel.getByLabel('공급 공개 등급').fill('B')
  const assessment = await responseFor(page, '/applications', () =>
    panel.getByRole('button', { name: '공급 독립 판단 개정 저장' }).click(),
  )
  expect(assessment.channel).toBe('public_assessment')
  const updated = await get(
    request,
    `${base}/provider-offerings/${offering.offering.id}?dataMode=demo`,
  )
  expect(updated.technicalMeasurement.id).toBe(technical.id)
  expect(updated.rating).toMatchObject({ score: '8', grade: 'B', rank: null })
  expect((await get(request, `${base}/tca-evaluations/${runId}?dataMode=demo`)).document).toEqual(
    fixed.document,
  )
  expect(
    await get(
      request,
      `${base}/provider-offerings/${offering.offering.id}/frozen-inputs/${frozen.input.id}?dataMode=demo`,
    ),
  ).toEqual(frozen)
  await panel.getByRole('button', { name: '공급 입력 고정 확인' }).click()
  const newer = (await responseFor(page, '/frozen-inputs', () =>
    page.getByRole('button', { name: '공급 저장 확정' }).click(),
  )) as ProviderServerFrozen
  expect(newer.input.inputManifest.publicAssessment?.id).toBe(assessment.id)
  expect(newer.input.payloadHash).not.toBe(frozen.input.payloadHash)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(panel.getByTestId('provider-input-reference')).toContainText(newer.input.payloadHash)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await panel.screenshot({ path: resolve(out, 'provider-mobile.png') })

  await page.goto('/enterprise/synthetic-server/screens/product')
  await page.getByLabel('상품 원통화', { exact: true }).fill('USD')
  const planResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith('/observations') &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().fields.recordKind === 'commercial_plan',
  )
  await page.getByRole('button', { name: '상품 조건 개정 저장' }).click()
  const planSaved = await planResponse
  expect(planSaved.status(), await planSaved.text()).toBe(201)
  const originalPlan = (await planSaved.json()) as ObservationViewDto
  await expect(panel.getByTestId('provider-input-reference')).toContainText(newer.input.id)
  await panel.getByRole('button', { name: '공급 가격을 상품 원가로 정정 확인' }).click()
  await page.getByRole('button', { name: '공급 저장 취소' }).click()
  await panel.getByRole('button', { name: '공급 가격을 상품 원가로 정정 확인' }).click()
  const commercial = (await responseFor(
    page,
    `/provider-input-consumers/commercial-plans/${originalPlan.revision.entityId}/revisions`,
    () => page.getByRole('button', { name: '공급 저장 확정' }).dblclick(),
  )) as ObservationViewDto
  if (
    commercial.revision.recordKind !== 'commercial_plan' ||
    originalPlan.revision.recordKind !== 'commercial_plan'
  )
    throw new Error('상품 조건 개정이 필요합니다.')
  expect(commercial.revision.fields.cost).toMatchObject({ amount: '68.8', complete: false })
  expect(commercial.revision.fields.price).toBe(originalPlan.revision.fields.price)
  expect(commercial.revision.fields.demand).toBe(originalPlan.revision.fields.demand)
  expect(commercial.revision.fields.providerInput?.inputId).toBe(newer.input.id)
  await expect(page.getByLabel('상품 원가 가정', { exact: true })).toHaveValue('68.8')
  await expect(page.getByLabel('합성 범위의 완전 원가 가정 확인')).not.toBeChecked()
  await page.reload()
  await expect(page.getByLabel('상품 원가 가정', { exact: true })).toHaveValue('68.8')
  await page.getByLabel('완료당 가격 가정', { exact: true }).fill('1100')
  const editedResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith('/observations') &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().fields.recordKind === 'commercial_plan',
  )
  await page.getByRole('button', { name: '상품 조건 개정 저장' }).click()
  const editSaved = await editedResponse
  expect(editSaved.status(), await editSaved.text()).toBe(201)
  const edited = (await editSaved.json()) as ObservationViewDto
  expect(edited.revision).toMatchObject({
    parentRevisionId: commercial.revision.id,
    fields: {
      price: '1100',
      cost: { amount: '68.8', complete: false },
      providerInput: commercial.revision.fields.providerInput,
    },
  })
  await page.reload()
  await expect(page.getByLabel('완료당 가격 가정', { exact: true })).toHaveValue('1100')
  await expect(page.getByLabel('상품 원가 가정', { exact: true })).toHaveValue('68.8')
  await writeFile(
    resolve(out, 'provider-consumer-evidence.json'),
    JSON.stringify(
      {
        scope: '실제 Next API/격리 SQL/Chromium; 합성 가격 가정; 실제 고객·투자 승인 미포함',
        offering,
        price,
        technical,
        frozen,
        saved,
        fixed,
        assessment,
        newer,
        originalPlan,
        commercial,
        edited,
      },
      null,
      2,
    ),
  )
})
