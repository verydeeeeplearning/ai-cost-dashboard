import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
test('상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리', async ({
  page,
  request,
}) => {
  await page.goto('/enterprise/synthetic-server/screens/product')
  const product = page.getByRole('region', { name: '서버 상품 조건', exact: true })
  await expect(
    product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }),
  ).toBeEnabled()
  await product.getByLabel('상품 원가 가정', { exact: true }).fill('2000000')
  await product.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  await product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  const entity = new URL(page.url()).searchParams.get('commercialPlan')!,
    plan = await (
      await request.get(`${base}/observations/commercial_plan/${entity}?dataMode=demo`, { headers })
    ).json(),
    period = plan.revision.fields.period,
    panel = page.getByRole('region', { name: '상품 매출 모의 자료', exact: true }),
    counts = async () =>
      (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  await expect(
    panel.getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true }),
  ).toBeEnabled()
  const row = {
    transactionKey: `MOCK-ONE-${randomUUID()}`,
    transactionAt: period.start,
    servicePeriod: period,
    currency: 'KRW',
    gross: '100000',
    discount: '10000',
    refund: '5000',
    recognized: '85000',
    recognitionPolicy: 'service_period',
    unit: 'effective_completion',
    quantity: '100',
  }
  await panel
    .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
    .fill(JSON.stringify([row]))
  const before = await counts()
  await panel
    .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
    .click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  const afterPreview = await counts()
  expect(afterPreview.revenue_imports).toBe(before.revenue_imports + 1)
  expect(afterPreview.revenue_datasets).toBe(before.revenue_datasets)
  await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  await page.getByRole('button', { name: '매출 확정 취소 · 초안 보존', exact: true }).click()
  expect((await counts()).revenue_datasets).toBe(before.revenue_datasets)
  await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  await page
    .getByRole('button', { name: '매출 확정 실행', exact: true })
    .evaluate((b: HTMLButtonElement) => {
      b.click()
      b.click()
      b.click()
    })
  await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 1')
  const dataEntity = new URL(page.url()).searchParams.get('productRevenueEntity')!,
    originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
    original = await (
      await request.get(
        `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
        {
          headers,
        },
      )
    ).json(),
    afterConfirm = await counts()
  expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  const preview = panel.getByTestId('product-revenue-preview')
  await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  await expect(preview).toContainText('실제 관측 매출 없음')
  const r = await request.get(
      `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
      { headers },
    ),
    serverPreview = await r.json()
  expect(serverPreview.revenue.basis).toBe('assumed')
  expect(serverPreview.revenue.revenue).toBe('85000')
  expect(serverPreview.result.observedRevenue).toBeNull()
  await page.reload()
  await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
  await expect
    .poll(async () =>
      JSON.parse(
        await panel.getByRole('textbox', { name: '매출 모의 자료 입력', exact: true }).inputValue(),
      ),
    )
    .toEqual([row])
  await panel
    .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
    .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  await panel
    .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
    .click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
    corrected = await (
      await request.get(
        `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${correctedId}`,
        {
          headers,
        },
      )
    ).json()
  expect(corrected.revision.entityId).toBe(original.revision.entityId)
  expect(corrected.revision.parentRevisionId).toBe(original.revision.id)
  expect(corrected.revision.records[0].recognized).toBe('75000')
  expect(
    (
      await (
        await request.get(
          `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
          {
            headers,
          },
        )
      ).json()
    ).revision,
  ).toEqual(original.revision)
  await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  await expect(preview).toContainText('매출 가정 집계 75000 KRW · assumed')
  await panel
    .getByRole('combobox', { name: '매출 인식 기준', exact: true })
    .selectOption('cash_received')
  await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  await expect(preview).toContainText('REVENUE_BASIS_MISMATCH')
  await panel
    .getByRole('combobox', { name: '매출 인식 기준', exact: true })
    .selectOption('service_period')
  await panel.getByRole('combobox', { name: '매출 자료 범위', exact: true }).selectOption('partial')
  await panel.getByLabel('매출 누락 범위', { exact: true }).fill('MOCK-TWO 누락')
  await panel
    .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
    .fill(
      JSON.stringify([
        { ...row, transactionKey: `MOCK-PARTIAL-${randomUUID()}`, recognized: '80000' },
      ]),
    )
  await panel
    .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
    .click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 3')
  await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  await expect(preview).toContainText('REVENUE_PARTIAL')
  await expect(preview).toContainText('실제 관측 매출 없음')
  await expect(panel.getByTestId('product-revenue-dataset')).toContainText('MOCK-TWO 누락')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/product-revenue`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/partial-390.png`, fullPage: true })
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope:
          'synthetic assumed revenue / actual Next page,TCP production factory,UoW,PGlite; Next API composition wrapper UNRUN',
        original,
        corrected,
        before,
        afterPreview,
        afterConfirm,
        serverPreview,
        body: await panel.innerText(),
      },
      null,
      2,
    ),
  )
})
