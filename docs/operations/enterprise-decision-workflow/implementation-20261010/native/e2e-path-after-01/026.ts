import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  headers = { Authorization: 'Bearer synthetic-session' }
async function click(page: Page, name: string) {
  const b = page.getByRole('button', { name, exact: true })
  await expect(b).toBeEnabled()
  await b.click()
}
test('J09 상품 전체 조건: 지원·증분·품질·요금 실제 저장/복원·고정 preview·유리/불리/미확인·invalid 무쓰기', async ({
  page,
  request,
}) => {
  await page.goto('/enterprise/synthetic-server/screens/product')
  await expect(page.getByRole('region', { name: '서버 상품 조건' })).toBeVisible()
  await expect(page.getByLabel('지원 비용', { exact: true })).toBeEnabled()
  const values = {
    '완료당 가격 가정': '1000',
    '예상 수요': '20000',
    '상품 처리 한도': '18000',
    '상품 원가 가정': '2000000',
    '지원 비용': '500000',
    '증분 원가': '700000',
    '품질 비율': '0.5',
    '포함 제공량': '1000',
    '기본 요금 가정': '100000',
    '할인 가정': '50000',
    '환불 가정': '25000',
  }
  for (const [name, value] of Object.entries(values))
    await page.getByLabel(name, { exact: true }).fill(value)
  await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  const entity = new URL(page.url()).searchParams.get('commercialPlan')!,
    read = async (revision?: string) => {
      const r = await request.get(
        `${base}/observations/commercial_plan/${entity}?dataMode=demo${revision ? `&revisionId=${revision}` : ''}`,
        { headers },
      )
      expect(r.status()).toBe(200)
      return r.json()
    }
  const original = await read()
  expect(original.revision.fields.supportCost).toBe('500000')
  expect(original.revision.fields.incrementalCost).toBe('700000')
  expect(original.revision.fields.qualityRate).toBe('0.5')
  await click(page, '서버 상품 조건 미리보기')
  const preview = page.getByTestId('commercial-preview')
  await expect(preview).toContainText('예상 매출 9025000 KRW')
  await expect(preview).toContainText('범위 차익 6525000')
  await expect(preview).toContainText('단위 원가 250')
  await expect(preview).toContainText('지원 비용 specified')
  await expect(preview).toContainText('실제 매출 아님')
  await page.getByLabel('지원 비용', { exact: true }).fill('999999')
  await click(page, '서버 상품 조건 미리보기')
  await expect(preview).toContainText('지원 비용 가정 500000')
  await expect(preview).not.toContainText('999999')
  expect((await read()).revision.id).toBe(original.revision.id)
  await page.reload()
  await expect(page.getByTestId('commercial-plan-revision')).toContainText(original.revision.id)
  for (const [name, value] of Object.entries(values))
    await expect(page.getByLabel(name, { exact: true })).toHaveValue(value)
  await page.getByLabel('지원 비용은 입력 원가에 이미 포함').check()
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  await click(page, '서버 상품 조건 미리보기')
  await expect(preview).toContainText('범위 차익 7025000')
  await expect(preview).toContainText('단위 원가 200')
  await page.getByLabel('지원 비용은 입력 원가에 이미 포함').uncheck()
  await page.getByLabel('상품 원가 가정', { exact: true }).fill('12000000')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 3')
  await click(page, '서버 상품 조건 미리보기')
  await expect(preview).toContainText('범위 차익 -3475000')
  await expect(preview).toContainText('단위 원가 1250')
  const adverse = await read(),
    before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  for (const [name, value, last] of [
    ['품질 비율', '1.1', '0.5'],
    ['지원 비용', '-1', '500000'],
    ['상품 원가 가정', '', '12000000'],
  ] as const) {
    await page.getByLabel(name, { exact: true }).fill(value)
    await click(page, '상품 조건 개정 저장')
    await expect(page.getByLabel(name, { exact: true })).toHaveValue(last)
    await expect(page.getByLabel(name, { exact: true })).toBeFocused()
    await expect(page.getByLabel(name, { exact: true })).toHaveAttribute('aria-invalid', 'true')
    expect((await read()).revision.id).toBe(adverse.revision.id)
  }
  const after = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(after.counts).toEqual(before.counts)
  await page.getByLabel('품질 비율', { exact: true }).fill('')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 4')
  await click(page, '서버 상품 조건 미리보기')
  await expect(preview).toContainText('QUALITY_UNKNOWN')
  expect((await read()).revision.fields.qualityRate).toBeNull()
  await page.getByLabel('품질 비율', { exact: true }).fill('0.5')
  await page.getByLabel('예상 수요', { exact: true }).fill('')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 5')
  await click(page, '서버 상품 조건 미리보기')
  await expect(preview).toContainText('DEMAND_OR_PRICE_UNKNOWN')
  expect((await read()).revision.fields.demand).toBeNull()
  expect((await read(original.revision.id)).revision).toEqual(original.revision)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/product-conditions`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/unknown-390.png`, fullPage: true })
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope: 'synthetic actor / actual Next page,TCP production factory,UoW,PGlite',
        oracle: {
          expectedRevenue: '9025000',
          supportSeparateMargin: '6525000',
          supportIncludedMargin: '7025000',
          adverseMargin: '-3475000',
          observedRevenue: null,
        },
        original,
        adverse,
        before: before.counts,
        after: after.counts,
        latest: await read(),
        body: await preview.innerText(),
      },
      null,
      2,
    ),
  )
})
