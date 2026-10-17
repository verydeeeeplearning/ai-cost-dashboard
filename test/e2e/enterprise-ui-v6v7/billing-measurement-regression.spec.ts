import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { click } from './repair-flows'
const root = '/enterprise/synthetic-server/screens',
  output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/repair')}/evidence`
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
async function ready(page: Page, screen: string) {
  await page.goto(`${root}/${screen}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
}
async function evidence(page: Page, name: string, detail: unknown = null) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        mode: 'synthetic actor/data; actual compiled Next HTTP+production UoW+migrated isolated PGlite',
        url: page.url(),
        body: await page.locator('main').innerText(),
        detail,
      },
      null,
      2,
    ),
  )
}
test('J07 기존 공수·품질 actual Next 저장·정정·재방문과 합성 계획', async ({ page, request }) => {
  await ready(page, 'actuals')
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  const measurement = page.getByRole('region', { name: '서버 실적 확인·정정', exact: true })
  const clickMeasurement = async (name: string) => {
    const button = measurement.getByRole('button', { name, exact: true })
    await expect(button).toBeEnabled()
    await button.click()
  }
  for (const kind of ['labor', 'quality']) {
    await measurement.getByRole('combobox', { name: /^실적 종류/ }).selectOption(kind)
    await measurement.getByLabel('실적 코호트 ID', { exact: true }).fill(`${kind}-${randomUUID()}`)
    await clickMeasurement('같은 종류의 실적 예시 불러오기')
    await clickMeasurement('서버 실적 미리보기 저장')
    await clickMeasurement('서버 실적 검증')
    await expect(
      measurement.getByRole('region', { name: '서버 실적 import', exact: true }),
    ).toContainText('검증 오류 0건')
    await clickMeasurement('서버 실적 확정 확인')
    await click(page, '실적 확정 취소')
    await expect(
      measurement.getByRole('region', { name: '서버 확정 실적', exact: true }),
    ).toHaveCount(0)
    await clickMeasurement('서버 실적 확정 확인')
    await click(page, '실적 확정 저장')
    const saved = measurement.getByRole('region', { name: '서버 확정 실적', exact: true })
    await expect(saved).toContainText(`자료 종류 ${kind}`)
    const oldRevision = new URL(page.url()).searchParams.get('datasetRevision')!
    const old = await (
      await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
    ).json()
    await page.reload()
    await expect(measurement.getByRole('combobox', { name: /^실적 종류/ })).toHaveValue(kind)
    await expect(saved).toContainText(oldRevision)
    const text = JSON.parse(
      await measurement.getByRole('textbox', { name: '실적 JSON 입력', exact: true }).inputValue(),
    )
    if (kind === 'labor') text[1].value.quantity = '900'
    else text[0].jointPassedCount = '85'
    await measurement
      .getByRole('textbox', { name: '실적 JSON 입력', exact: true })
      .fill(JSON.stringify(text))
    await clickMeasurement('서버 실적 미리보기 저장')
    await clickMeasurement('서버 실적 검증')
    await clickMeasurement('서버 실적 정정 확인')
    await click(page, '실적 확정 저장')
    await expect(saved).toContainText('revision 2')
    const before = await (
      await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
    ).json()
    expect(before.revision).toEqual(old.revision)
    await evidence(page, `repair-${kind}-corrected`, { oldRevision, oldRows: old.revision.records })
  }
  await page.getByLabel('첫 확인일').fill('2026-11-01')
  await page.getByLabel('자료 담당 역할').fill('품질 확인 담당')
  await page.getByLabel('필수 품질 확인 임계값').fill('0.9')
  await page.getByLabel('유효 결과당 최대 비용 임계값').fill('0.001')
  await click(page, '측정 계획 저장')
  await page.reload()
  await expect(page.getByText('저장된 브라우저 측정 계획:', { exact: false })).toContainText(
    '품질 확인 담당',
  )
  const browserPlans = await page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith('enterprise-synthetic-measurement-plan:'))
      .map(([, value]) => JSON.parse(value)),
  )
  expect(browserPlans).toContainEqual({
    firstCheck: '2026-11-01',
    ownerRole: '품질 확인 담당',
    minimumQuality: '0.9',
    maximumUnitCost: '0.001',
    synthetic: true,
  })
  await evidence(page, 'repair-measurement-plan-revisit', {
    planStorage: 'browser only',
    billing: '별도 J07 actual Next 청구 증거; 성과·편익의 동일 범위 연결은 미실행',
  })
})
