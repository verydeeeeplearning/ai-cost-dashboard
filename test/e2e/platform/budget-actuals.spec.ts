import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

test.setTimeout(300_000)

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const RESOLUTIONS = [
  [2560, 1440],
  [1920, 1080],
  [1536, 864],
  [1440, 900],
  [390, 844],
] as const
const DAY_MS = 86_400_000
const CSV = [
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id',
  'org-e2e,2026-09-01,2026-09-02,cost,r1,reported_cost,12.5,USD,charge,proj_a',
  'org-e2e,2026-09-02,2026-09-03,cost,r2,reported_cost,4,USD,charge,proj_b',
  'org-e2e,2026-09-02,2026-09-03,cost,r3,reported_cost,oops,USD,charge,proj_a',
].join('\n')

/** 해상도마다 가로 넘침이 없는지 확인하고 캡처한다. focus가 있으면 그 요소가 보이도록 이동한 뒤 캡처한다. */
async function captureAll(page: Page, directory: string, name: string, focus?: Locator) {
  for (const [width, height] of RESOLUTIONS) {
    await page.setViewportSize({ width, height })
    await focus?.scrollIntoViewIfNeeded()
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      ),
    ).toBeLessThanOrEqual(0)
    await page.screenshot({ path: resolve(directory, `${name}-${width}x${height}.png`) })
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
}

/** 첫 기간은 2026-09-01부터 2일이고, 다음 기간은 365일씩 이어진다. */
const periodDates = (index: number) => {
  const date = (offset: number) =>
    new Date(Date.parse('2026-09-01T00:00:00Z') + offset * DAY_MS).toISOString().slice(0, 10)
  return index === 0
    ? { start: date(0), end: date(2) }
    : { start: date(2 + (index - 1) * 365), end: date(2 + index * 365) }
}

/**
 * 2C-7단계 7-9의 실적 흐름이다. 조직 설정의 실적 자료 탭에서 CSV 미리보기·정상 행 확정·외부 프로젝트 매핑을 수행하고,
 * 프로젝트의 예산 대비 실적 화면에서 예산 기간의 날짜를 지정해 비교하며, 내려받기 파일이 화면과 같은 합계를 기록하는지
 * 확인한다. 또한 두 화면을 해상도 5개에서 캡처한다.
 */
test('실적 CSV를 미리보기·정상 행 확정·매핑한 뒤, 예산 기간 날짜를 지정해 예산 대비 실적과 내려받기 합계를 확인한다', async ({
  page,
}) => {
  // Arrange: 전용 조직과 승인 예산을 준비한다.
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const me = await platformRequest(page, 'GET', '/api/me')
  const userId = stringField(record(me.body).user, 'id')
  const organizationId = randomUUID()
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  try {
    await database.query(
      "insert into organizations (id, name, kind, created_by) values ($1, $2, 'team', $3)",
      [organizationId, '실적 시험 조직', userId],
    )
    await database.query(
      "insert into memberships (organization_id, user_id, roles, status) values ($1, $2, $3, 'active')",
      [organizationId, userId, ['admin']],
    )
    await database.query(
      'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0)',
      [organizationId],
    )
  } finally {
    await database.end()
  }
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '실적 비교 시험',
    defaultCurrency: 'USD',
  })
  expect(project.status).toBe(201)
  const projectId = stringField(project.body, 'id')
  const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '기본안',
    input: PARITY_SCENARIOS[0]![1],
  })
  expect(saved.status).toBe(201)
  const approved = await platformRequest(
    page,
    'POST',
    `/api/projects/${projectId}/budget-baselines`,
    {
      runId: stringField(record(saved.body).run, 'id'),
      reason: '실적 비교 기준',
      expectedCurrentBaselineId: null,
    },
  )
  expect(approved.status).toBe(201)
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )

  // Act: 실적 자료 탭을 키보드로 열고, CSV를 올린다.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/settings/organization')
  const links = page.getByRole('tab', { name: '공개 링크' })
  await links.click()
  // 공개 링크 다음은 환율 탭, 그다음이 실적 자료 탭이다.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  const billingTab = page.getByRole('tab', { name: '실적 자료' })
  await expect(billingTab).toBeFocused()
  await expect(billingTab).toHaveAttribute('aria-selected', 'true')
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByText(/운영자가 서버에 관리자 키를 등록해야 연결할 수 있다/)).toBeVisible()
  await panel.getByLabel('실적 CSV 파일').setInputFiles({
    name: 'billing-september.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(CSV),
  })
  await panel.getByRole('button', { name: '미리보기 만들기' }).click()

  // Assert: 미리보기 상세는 오류 행을 표시하고, 전체 확정 대신 정상 행만 확정한다.
  const drawer = page.getByRole('dialog', { name: /실적 배치 상세/ })
  await expect(drawer.getByRole('table', { name: '배치 행' })).toContainText('금액 형식 오류')
  await expect(drawer.getByRole('button', { name: '전체 확정' })).toBeDisabled()
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-7-9')
  await mkdir(directory, { recursive: true })
  await captureAll(page, directory, 'billing-import-detail')
  await drawer.getByRole('button', { name: '정상 행만 확정' }).click()
  // 확정한 배치는 확정·반려 동작을 표시하지 않는다.
  await expect(drawer.getByRole('button', { name: '정상 행만 확정' })).toHaveCount(0)
  await drawer.getByRole('button', { name: '닫기' }).click()
  await expect(panel.getByRole('table', { name: '실적 배치' })).toContainText('확정')

  // Act: 미배분 외부 프로젝트 proj_a를 시험 프로젝트에 매핑한다.
  const unmapped = panel.getByRole('table', { name: '미배분 외부 차원' })
  const row = unmapped.getByRole('row', { name: /proj_a/ })
  await row.getByLabel('proj_a 프로젝트').selectOption(projectId)
  await row.getByLabel('proj_a 적용 시작일').fill('2026-09-01')
  await row.getByRole('button', { name: '매핑' }).click()
  await expect(panel.getByRole('table', { name: '프로젝트 매핑' })).toContainText('실적 비교 시험')
  await expect(unmapped).toContainText('proj_b')
  await captureAll(page, directory, 'billing-tab', panel)

  // Act: 예산 대비 실적 화면에서 예산 기간마다 날짜를 지정한다.
  await page.goto(`/projects/${projectId}`)
  const actualsLink = page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '실적·변경' })
  await expect(actualsLink).toHaveAttribute('href', `/projects/${projectId}/actuals`)
  await actualsLink.click()
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/actuals$`))
  await expect(page.getByText(/1년차·2년차 같은 예산 기간은 실제 날짜가 아니다/)).toBeVisible()
  const starts = page.getByLabel(/ 시작일$/)
  const ends = page.getByLabel(/ 종료일\(제외\)$/)
  const count = await starts.count()
  expect(count).toBeGreaterThan(0)
  for (let index = 0; index < count; index++) {
    const { start, end } = periodDates(index)
    await starts.nth(index).fill(start)
    await ends.nth(index).fill(end)
  }
  await captureAll(page, directory, 'actual-periods-form')
  await page.getByRole('button', { name: '기간 날짜 저장' }).click()

  // Assert: 요약은 매핑한 프로젝트의 실적만 합산하고, 미배분 금액을 따로 표시한다.
  const summary = page.getByRole('region', { name: '실적 요약' })
  await expect(summary).toContainText('$12.50')
  await expect(summary).toContainText('USD 4')
  const table = page.getByRole('table', { name: '기간별 예산 대비 실적' })
  // 정상 행만 확정한 부분 배치이므로, 첫 기간은 일부 자료이고 차이를 계산하지 않는다.
  await expect(table.getByRole('row').nth(1)).toContainText('일부 자료')
  await expect(table.getByRole('row').nth(1)).toContainText('부분 확정 자료')
  await expect(summary).toContainText('비교할 수 없음')
  await captureAll(page, directory, 'budget-actuals', summary)

  // Act and Assert: CSV 내려받기는 같은 합계와 자료 기준을 기록한다.
  const [download, downloadedResponse] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForResponse(
      (response) => response.url().includes('/actuals?') && response.url().includes('format=csv'),
    ),
    page.getByRole('button', { name: 'CSV 내려받기' }).click(),
  ])
  const csv = (await readFile(await download.path())).toString('utf8').replace(/^﻿/, '')
  expect(csv.split(/\r?\n/)[0]).toContain('기간 ID,기간,시작일,종료일(제외),상태')
  expect(csv).toContain('12.5')
  expect(csv).toContain('미배분')
  expect(csv).toContain('USD 4')

  const queried = new URL(downloadedResponse.url()).searchParams
  const originalFingerprint = queried.get('expectedFingerprint')!
  expect(originalFingerprint).toMatch(/^[a-f0-9]{64}$/)
  queried.delete('format')
  queried.delete('expectedFingerprint')
  const viewed = await platformRequest(page, 'GET', `/api/projects/${projectId}/actuals?${queried}`)
  const corrected = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/billing/imports`,
    {
      provider: 'openai',
      fileName: 'corrected.csv',
      content: CSV.split('\n').slice(0, 3).join('\n').replace('12.5,USD', '20,USD'),
    },
  )
  expect(corrected.status).toBe(201)
  const replacement = record(record(corrected.body).import)
  const confirmed = await platformRequest(
    page,
    'POST',
    `/api/billing/imports/${stringField(replacement, 'id')}/confirm`,
    {
      fileHash: stringField(replacement, 'fileHash'),
      replace: true,
      expectedCurrentImportIds: record(viewed.body).importIds,
    },
  )
  expect(confirmed.status).toBe(200)
  let staleDownloaded = false
  const trackDownload = () => {
    staleDownloaded = true
  }
  page.on('download', trackDownload)
  const staleResponse = page.waitForResponse(
    (response) => response.url().includes('/actuals?') && response.url().includes('format=csv'),
  )
  await page.getByRole('button', { name: 'CSV 내려받기' }).click()
  expect((await staleResponse).status()).toBe(409)
  await expect(summary.getByRole('alert')).toContainText('실적 자료가 바뀌었다.')
  expect(staleDownloaded).toBe(false)
  await page.getByRole('button', { name: '새 실적 확인' }).click()
  await expect(
    page.getByRole('table', { name: '기간별 예산 대비 실적' }).getByRole('row').nth(1),
  ).toContainText('$20')
  expect(staleDownloaded).toBe(false)
  page.off('download', trackDownload)
  const newDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV 내려받기' }).click()
  const newCsv = await readFile((await (await newDownload).path())!, 'utf8')
  expect(newCsv).toContain(',20,')
  expect(newCsv).not.toContain(originalFingerprint)
  const baselineId = stringField(record(approved.body).baseline, 'id')
  const withdrawn = await platformRequest(
    page,
    'POST',
    `/api/budget-baselines/${baselineId}/withdraw`,
    { reason: '실적 이력 읽기 확인' },
  )
  expect(withdrawn.status).toBe(200)
  await page.goto(`/projects/${projectId}/actuals?baselineId=${baselineId}`)
  await expect(page.getByText(/철회한 예산은 읽기 전용/)).toBeVisible()
  await expect(page.getByRole('region', { name: '실적 요약' })).toContainText('$20')
  await expect(page.getByRole('button', { name: '새 기간 날짜 지정' })).toHaveCount(0)
})
