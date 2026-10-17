import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
const headers = {
    Authorization: 'Bearer synthetic-session',
    Origin: enterpriseUiOrigin(3188),
  },
  root = '/enterprise/synthetic-server/review-output',
  out = enterpriseUiArtifactPath('output/enterprise-ui-exports/evidence')
const permissionMessage =
  '현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요.'
const serverFailureMessage =
  '서버 오류로 처리 결과를 확인하지 못했습니다. 표시 결과를 초기화했습니다. 현재 기록을 조회하고 필요한 경우 같은 요청으로 다시 확인하세요.'
const conflictMessage =
  '다른 변경이 있습니다. 표시 결과를 초기화했습니다. 최신 내용을 다시 조회하고 남은 입력과 비교하세요.'
async function expectCommandError(page: Page, status: number, message: string) {
  const alert = page.locator('p[role=alert]').filter({ hasText: message })
  await expect(alert).toHaveText(message)
  const details = alert.locator('..').locator('details')
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await expect(details).toContainText(new RegExp(`\\bHTTP ${status}\\b`))
  await details.locator('summary').click()
}
const control = async (request: APIRequestContext, data: unknown) => {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status(), await r.text()).toBe(200)
}
const stats = async (request: APIRequestContext) =>
  (await request.get('/__ui-fixture/stats', { headers })).json()
async function ready(page: Page, url = root) {
  await page.goto(url)
  await expect(page.getByTestId('server-review-report')).toBeVisible()
  await expect(page.getByRole('button', { name: '고정 출력 저장', exact: true })).toBeEnabled()
}
async function evidence(page: Page, request: APIRequestContext, name: string, extra: unknown = {}) {
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true })
  await writeFile(
    `${out}/${name}.json`,
    JSON.stringify({ extra, stats: await stats(request) }, null, 2),
  )
}
async function receipt(
  page: Page,
  request: APIRequestContext,
): Promise<EnterpriseReviewExportReceipt> {
  const s = await stats(request),
    location = new URL(page.url())
  let id = location.searchParams.get('exportId')
  if (!id) {
    const link = page.getByRole('link', { name: 'P01 고정 출력 페이지', exact: true })
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href).toBeTruthy()
    const target = new URL(href!, location)
    expect(target.pathname).toBe(root)
    id = target.searchParams.get('exportId')
  }
  expect(id).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
  await expect(page.getByTestId('export-receipt')).toContainText(id!)
  const r = await request.get(
    `/api/organizations/${s.reviewTarget.scope.organizationId}/enterprise/review-exports/${id}?dataMode=demo`,
    { headers },
  )
  expect(r.status()).toBe(200)
  const result: EnterpriseReviewExportReceipt = await r.json()
  expect(result.id).toBe(id)
  return result
}
async function save(page: Page, format = 'PDF', projection = '전체 고정 문서', twice = false) {
  await page.getByLabel('파일 형식').selectOption({ label: format })
  await page.getByLabel('출력 범위').selectOption({ label: projection })
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  const button = page.getByRole('button', { name: '출력 저장 확인', exact: true })
  if (twice)
    await button.evaluate((el) => {
      ;(el as HTMLButtonElement).click()
      ;(el as HTMLButtonElement).click()
    })
  else await button.click()
  await expect(page.getByTestId('export-receipt')).toBeVisible()
  await expect(page.getByRole('button', { name: '저장 원본 다운로드', exact: true })).toBeEnabled()
}
async function download(page: Page, request: APIRequestContext, name: string) {
  const r = await receipt(page, request)
  const event = page.waitForEvent('download', { timeout: 30000 })
  await page.getByRole('button', { name: '저장 원본 다운로드', exact: true }).click()
  const file = await event
  await mkdir(out, { recursive: true })
  const path = `${out}/${name}.${r.artifactFormat}`
  await file.saveAs(path)
  const bytes = await readFile(path),
    hash = createHash('sha256').update(bytes).digest('hex')
  expect(hash).toBe(r.contentHash)
  expect(file.suggestedFilename()).toBe(`enterprise-review-${r.id}.${r.artifactFormat}`)
  if (r.artifactFormat === 'pdf') {
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  }
  await expect(page.getByTestId('download-verified')).toContainText(hash)
  return { receipt: r, hash, byteLength: bytes.length, path }
}
test.beforeEach(async ({ request }) => {
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
    failure: false,
    rendererDisabled: false,
    auditFailure: false,
    role: 'admin',
    memberStatus: 'active',
  })
})
test('S09/P01 PF-Q4 대사·취소·반복 클릭·실제 PDF/CSV 저장과 원본 복원', async ({
  page,
  request,
}) => {
  await ready(page, '/enterprise/synthetic-server/screens/reviews')
  await expect(page.getByTestId('portfolio-report-values')).toContainText('10,000,000 KRW')
  await expect(page.getByTestId('portfolio-report-values')).toContainText('130시간')
  await expect(page.getByTestId('portfolio-report-values')).toContainText('실측 미확인')
  const before = await stats(request)
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 취소', exact: true }).click()
  expect((await stats(request)).counts).toEqual(before.counts)
  await save(page, 'PDF', '전체 고정 문서', true)
  const after = await stats(request)
  expect(after.counts.receipts - before.counts.receipts).toBe(1)
  expect(after.counts.artifacts - before.counts.artifacts).toBe(1)
  expect(after.counts.audit - before.counts.audit).toBe(1)
  const pdf = await download(page, request, 'pf-q4-full')
  await evidence(page, request, '01-pdf', { before: before.counts, after: after.counts, pdf })
  await page.getByRole('link', { name: 'P01 고정 출력 페이지', exact: true }).click()
  await page.waitForURL('**/enterprise/synthetic-server/review-output?**')
  await expect(
    page.getByRole('heading', { name: 'P01 서버 고정 검토 출력', exact: true }),
  ).toBeVisible()
  await expect(page.getByTestId('export-receipt')).toContainText(pdf.receipt.id)
  await control(request, { rendererDisabled: true })
  const renders = (await stats(request)).rendererCalls
  await page.reload()
  await expect(page.getByTestId('export-receipt')).toContainText(pdf.receipt.id)
  const restored = await download(page, request, 'pf-q4-restored')
  expect(restored.hash).toBe(pdf.hash)
  expect((await stats(request)).rendererCalls).toBe(renders)
  await save(page, 'CSV')
  const csv = await download(page, request, 'pf-q4-full')
  const csvText = await readFile(csv.path, 'utf8')
  expect(csvText).toContain('10000000')
  expect(csvText).toContain('7800')
  expect(csvText).toContain('direct_only')
  expect(csvText).toContain('unknown')
  expect(csvText).toContain(pdf.receipt.fixed.fingerprint)
  await evidence(page, request, '02-csv', { csv, restored, rendererCalls: renders })
  await page.goBack()
  await expect(page.getByTestId('server-review-report')).toBeVisible()
})
test('현재 권리 회수는 화면·receipt·원본·성공 replay를 차단하고 명시 제한 파일은 확장하지 않는다', async ({
  page,
  request,
}) => {
  await ready(page)
  await save(page, 'CSV')
  const full = await receipt(page, request),
    s = await stats(request),
    base = `/api/organizations/${full.organizationId}/enterprise/review-exports`
  const created = s.journal
    .filter(
      (x: { method: string; path: string; status: number }) =>
        x.method === 'POST' && x.path === base && x.status === 201,
    )
    .at(-1)
  await control(request, { permissions: { internal_report: 'denied' } })
  await page.getByRole('button', { name: '현재 권한으로 출력 다시 조회', exact: true }).click()
  await expectCommandError(page, 403, permissionMessage)
  await expect(page.getByTestId('server-review-report')).toHaveCount(0)
  await expect(page.getByTestId('export-receipt')).toHaveCount(0)
  await expect(page.getByLabel('파일 형식')).toHaveValue('csv')
  expect((await request.get(`${base}/${full.id}?dataMode=demo`, { headers })).status()).toBe(403)
  expect(
    (await request.get(`${base}/${full.id}/download?dataMode=demo`, { headers })).status(),
  ).toBe(403)
  const replay = await request.post(base, {
    headers: { ...headers, 'Idempotency-Key': created.key },
    data: {
      ...s.reviewTarget,
      scope: undefined,
      dataMode: 'demo',
      logicalCommandId: full.logicalCommandId,
      projection: 'full',
      artifactFormat: 'csv',
    },
  })
  expect(replay.status()).toBe(403)
  await save(page, 'CSV', '제한 메타정보')
  const restricted = await download(page, request, 'pf-q4-restricted')
  await expect(page.getByTestId('restricted-report')).toBeVisible()
  const text = await readFile(restricted.path, 'utf8')
  expect(text).not.toContain('10000000')
  expect(text).not.toContain('7800')
  expect(text).not.toContain('costLines')
  await evidence(page, request, '03-withdrawn', { full, restricted, replayStatus: replay.status() })
  await control(request, { permissions: { internal_report: 'allowed' } })
  await page.reload()
  await expect(page.getByTestId('restricted-report')).toBeVisible()
  const restored = await download(page, request, 'pf-q4-restricted-restored')
  expect(restored.hash).toBe(restricted.hash)
  await evidence(page, request, '04-restricted-restored', { restored })
})
test('오류·감사 실패 재시도는 입력과 같은 명령을 보존하고 반쪽 저장하지 않는다', async ({
  page,
  request,
}) => {
  await ready(page)
  await control(request, { failure: true })
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  await expectCommandError(page, 503, serverFailureMessage)
  await expect(page.getByLabel('파일 형식')).toHaveValue('pdf')
  await control(request, { failure: false, auditFailure: true })
  const before = await stats(request)
  await page.getByRole('button', { name: '같은 요청 다시 시도', exact: true }).click()
  await expectCommandError(page, 500, serverFailureMessage)
  const failed = await stats(request)
  expect(failed.counts.receipts).toBe(before.counts.receipts)
  expect(failed.counts.artifacts).toBe(before.counts.artifacts)
  expect(failed.counts.audit).toBe(before.counts.audit)
  await control(request, { auditFailure: false })
  await page.getByRole('button', { name: '같은 요청 다시 시도', exact: true }).click()
  await expect(page.getByTestId('export-receipt')).toBeVisible()
  const after = await stats(request)
  expect(after.counts.receipts - before.counts.receipts).toBe(1)
  const paths = after.journal
    .filter(
      (x: { method: string; path: string; status: number }) =>
        x.method === 'POST' && x.path.endsWith('/review-exports'),
    )
    .slice(-2)
  expect(paths[0].key).toBe(paths[1].key)
  expect(paths[0].bodyHash).toBe(paths[1].bodyHash)
  await download(page, request, 'retry-pdf')
  await evidence(page, request, '05-retry', {
    before: before.counts,
    failed: failed.counts,
    after: after.counts,
    paths,
  })
})
test('모바일 320/390 재방문·다운로드·권한 회수와 키보드 취소', async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await ready(page)
  await save(page, 'CSV')
  const saved = await download(page, request, 'mobile-csv')
  await expect(page.getByTestId('portfolio-report-values')).toContainText('130시간')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await evidence(page, request, '06-mobile-320', { saved, viewport: { width: 320, height: 844 } })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByTestId('export-receipt')).toContainText(saved.receipt.id)
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await control(request, { permissions: { read: 'denied' } })
  await page.getByRole('button', { name: '현재 권한으로 출력 다시 조회', exact: true }).click()
  await expectCommandError(page, 403, permissionMessage)
  await expect(page.getByTestId('server-review-report')).toHaveCount(0)
  await evidence(page, request, '07-mobile-withdrawn', { viewport: { width: 390, height: 844 } })
})

test('S09 고정 안건의 같은 실행을 P01 CSV로 출력하고 stale 지문은 409로 제한한다', async ({
  page,
  request,
}) => {
  await ready(page, '/enterprise/synthetic-server/screens/reviews')
  await page.getByRole('button', { name: '서버 대안 평가 미리보기', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '서버 대안 평가 고정 저장', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: '서버 대안 평가 고정 저장', exact: true }).click()
  await page.getByRole('button', { name: '대안 평가 고정 저장 확인', exact: true }).click()
  await expect(page.getByTestId('decision-fingerprint')).toBeVisible()
  await page.getByRole('link', { name: '현재 고정 안건의 P01 출력', exact: true }).click()
  await page.waitForURL('**/enterprise/synthetic-server/review-output?**')
  await expect(
    page.getByRole('heading', { name: 'P01 서버 고정 검토 출력', exact: true }),
  ).toBeVisible()
  await expect(page.getByTestId('server-review-report')).toBeVisible()
  const url = new URL(page.url())
  await save(page, 'CSV')
  const file = await download(page, request, 'decision-full')
  expect(file.receipt.fixed.kind).toBe('decision')
  expect(file.receipt.fixed.runId).toBe(url.searchParams.get('runId'))
  expect(file.receipt.fixed.fingerprint).toBe(url.searchParams.get('fingerprint'))
  const csv = await readFile(file.path, 'utf8')
  expect(csv).toContain('ai-cost-dashboard/decision-evaluation')
  await evidence(page, request, '08-decision-same-run', { file })
  await page.getByRole('link', { name: '저장 당시 검토 위치로 돌아가기', exact: true }).click()
  await page.waitForURL('**/enterprise/synthetic-server/screens/reviews?**')
  await expect(page.getByTestId('export-receipt')).toContainText(file.receipt.id)
  const returned = new URL(page.url())
  expect(JSON.parse(returned.searchParams.get('returnPeriod')!)).toEqual(
    file.receipt.returnPosition.period,
  )
  expect(JSON.parse(returned.searchParams.get('returnFilter')!)).toEqual(
    file.receipt.returnPosition.filter,
  )
  expect(returned.searchParams.get('runId')).toBe(file.receipt.fixed.runId)
  await evidence(page, request, '10-return-position', {
    returnPosition: file.receipt.returnPosition,
  })
  await page.evaluate(
    (key) => sessionStorage.removeItem(key),
    `enterprise-review-output:${file.receipt.organizationId}:${file.receipt.dataMode}:decision:${file.receipt.fixed.runId}`,
  )
  url.searchParams.set('fingerprint', '0'.repeat(64))
  url.searchParams.delete('exportId')
  await page.goto(url.href)
  await expectCommandError(page, 409, conflictMessage)
  await expect(page.getByTestId('server-review-report')).toHaveCount(0)
  const before = await stats(request)
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  await expectCommandError(page, 409, conflictMessage)
  const rejected = await stats(request)
  expect(rejected.counts.receipts).toBe(before.counts.receipts)
  expect(rejected.counts.artifacts).toBe(before.counts.artifacts)
  expect(rejected.journal.at(-1).status).toBe(409)
  await evidence(page, request, '09-stale-fingerprint', {
    requestedFingerprint: '0'.repeat(64),
    fixed: file.receipt.fixed,
  })
})
