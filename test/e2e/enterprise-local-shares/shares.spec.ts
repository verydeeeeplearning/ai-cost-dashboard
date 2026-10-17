import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'
const origin = enterpriseUiOrigin(3196)
const headers = { Authorization: 'Bearer synthetic-session', Origin: origin }
const output = enterpriseUiArtifactPath('output/enterprise-local-shares/evidence')
const permissionMessage =
  '현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요.'
const serverFailureMessage =
  '서버 오류로 처리 결과를 확인하지 못했습니다. 표시 결과를 초기화했습니다. 현재 기록을 조회하고 필요한 경우 같은 요청으로 다시 확인하세요.'
async function expectCommandError(page: Page, status: number, message: string) {
  const alert = page.locator('p[role=alert]').filter({ hasText: message })
  await expect(alert).toHaveText(message)
  const details = alert.locator('..').locator('details')
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await expect(details).toContainText(new RegExp(`\\bHTTP ${status}\\b`))
  await details.locator('summary').click()
}
async function stats(request: APIRequestContext) {
  return (await request.get('/__ui-fixture/stats', { headers })).json()
}
async function control(request: APIRequestContext, data: unknown) {
  expect((await request.post('/__ui-fixture/control', { headers, data })).status()).toBe(200)
}
async function save(page: Page, request: APIRequestContext) {
  await page.goto('/enterprise/synthetic-server/review-output')
  await expect(page.getByTestId('server-review-report')).toBeVisible()
  await page.getByLabel('파일 형식').selectOption('csv')
  await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  await expect(page.getByTestId('export-receipt')).toBeVisible()
  const s = await stats(request),
    id = new URL(page.url()).searchParams.get('exportId')!
  const response = await request.get(
    `/api/organizations/${s.reviewTarget.scope.organizationId}/enterprise/review-exports/${id}?dataMode=demo`,
    { headers },
  )
  expect(response.status()).toBe(200)
  return response.json() as Promise<EnterpriseReviewExportReceipt>
}
async function create(page: Page, twice = false) {
  await page.getByRole('button', { name: '공유 참조 만들기', exact: true }).click()
  const confirm = page.getByRole('button', { name: '공유 생성 확인', exact: true })
  if (twice)
    await confirm.evaluate((el) => {
      ;(el as HTMLButtonElement).click()
      ;(el as HTMLButtonElement).click()
    })
  else await confirm.click()
  await expect(page.getByTestId('review-share-state')).toContainText('조회할 수 있는 공유 참조')
  return (await page
    .getByRole('link', { name: '공유 조회 링크', exact: true })
    .getAttribute('href'))!
}
async function snapshot(page: Page, request: APIRequestContext, name: string, extra: unknown = {}) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify({ extra, stats: await stats(request) }, null, 2),
  )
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
test('공유 생성·취소·반복 클릭과 원본 파일 보존을 실제 브라우저에서 대사한다', async ({
  page,
  request,
}) => {
  const receipt = await save(page, request),
    before = await stats(request)
  await page.getByRole('button', { name: '공유 참조 만들기', exact: true }).click()
  await page.keyboard.press('Escape')
  expect((await stats(request)).counts).toEqual(before.counts)
  const href = await create(page, true),
    created = await stats(request)
  expect(created.counts.shares - before.counts.shares).toBe(1)
  expect(created.counts.share_events - before.counts.share_events).toBe(1)
  expect(created.counts.audit - before.counts.audit).toBe(1)
  await page.getByRole('link', { name: '공유 조회 링크', exact: true }).click()
  await expect(page.getByTestId('share-file-metadata')).toContainText(receipt.contentHash)
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: '공유 원본 다운로드', exact: true }).click()
  const downloaded = await event
  await mkdir(output, { recursive: true })
  await downloaded.saveAs(`${output}/shared-original.csv`)
  expect(
    createHash('sha256')
      .update(await readFile(`${output}/shared-original.csv`))
      .digest('hex'),
  ).toBe(receipt.contentHash)
  await page.reload()
  await expect(page.getByTestId('share-file-metadata')).toContainText(receipt.contentHash)
  expect((await stats(request)).counts).toEqual(created.counts)
  await snapshot(page, request, '01-active', {
    receipt,
    href,
    before: before.counts,
    created: created.counts,
  })
  await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  await page.getByRole('button', { name: '공유 변경 돌아가기', exact: true }).click()
  expect((await stats(request)).counts).toEqual(created.counts)
  await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  await page.getByRole('button', { name: '공유 취소 확인', exact: true }).evaluate((el) => {
    ;(el as HTMLButtonElement).click()
    ;(el as HTMLButtonElement).click()
  })
  await expect(page.getByTestId('review-share-state')).toContainText('취소되었습니다')
  await expect(page.getByRole('button', { name: '공유 원본 다운로드', exact: true })).toBeDisabled()
  const after = await stats(request),
    shareId = new URL(href, origin).searchParams.get('shareId')!,
    base = `/api/organizations/${receipt.organizationId}/enterprise/review-shares/${shareId}`
  expect(after.counts.share_events - created.counts.share_events).toBe(1)
  expect(after.counts.audit - created.counts.audit).toBe(1)
  for (const key of ['receipts', 'artifacts', 'tca', 'economic'])
    expect(after.counts[key]).toBe(created.counts[key])
  const read = await request.get(`${base}?dataMode=demo`, { headers })
  expect((await read.json()).receipt).toBeNull()
  expect((await request.get(`${base}/download?dataMode=demo`, { headers })).status()).toBe(404)
  expect(
    (
      await request.post(`${base}/revoke`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { dataMode: 'demo', logicalCommandId: randomUUID() },
      })
    ).status(),
  ).toBe(200)
  expect((await stats(request)).counts.share_events).toBe(after.counts.share_events)
  const original = await request.get(
    `/api/organizations/${receipt.organizationId}/enterprise/review-exports/${receipt.id}/download?dataMode=demo`,
    { headers },
  )
  expect(original.status()).toBe(200)
  const originalBytes = await original.body()
  expect(createHash('sha256').update(originalBytes).digest('hex')).toBe(receipt.contentHash)
  await writeFile(`${output}/original-after-revoke.csv`, originalBytes)
  await page.reload()
  await expect(page.getByTestId('review-share-state')).toContainText('취소되었습니다')
  await snapshot(page, request, '02-revoked', {
    receipt,
    created: created.counts,
    after: after.counts,
  })
})
test('링크는 인증을 부여하지 않으며 현재 권리 회수 뒤 작성자가 취소할 수 있다', async ({
  page,
  request,
}) => {
  const receipt = await save(page, request),
    href = await create(page)
  await page.goto(href)
  await expect(page.getByTestId('share-file-metadata')).toBeVisible()
  const id = new URL(href, origin).searchParams.get('shareId')!,
    base = `/api/organizations/${receipt.organizationId}/enterprise/review-shares/${id}`
  expect((await request.get(`${base}?dataMode=demo`)).status()).toBe(401)
  const before = await stats(request)
  await control(request, { permissions: { internal_report: 'denied' } })
  await page.getByRole('button', { name: '공유 상태 다시 조회', exact: true }).click()
  await expectCommandError(page, 403, permissionMessage)
  await expect(page.getByTestId('share-file-metadata')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '공유 원본 다운로드', exact: true })).toBeDisabled()
  expect((await request.get(`${base}/download?dataMode=demo`, { headers })).status()).toBe(403)
  expect((await stats(request)).counts).toEqual(before.counts)
  await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  await page.getByRole('button', { name: '공유 취소 확인', exact: true }).click()
  await expect(page.getByTestId('review-share-state')).toContainText('취소되었습니다')
  await snapshot(page, request, '03-rights-revoked', { receipt, before: before.counts })
})
test('공유 감사 실패는 전체 rollback하며 같은 명령 재시도가 하나의 참조와 취소 사건을 만든다', async ({
  page,
  request,
}) => {
  await save(page, request)
  const before = await stats(request)
  await control(request, { auditFailure: true })
  await page.getByRole('button', { name: '공유 참조 만들기', exact: true }).click()
  await page.getByRole('button', { name: '공유 생성 확인', exact: true }).click()
  await expectCommandError(page, 500, serverFailureMessage)
  expect((await stats(request)).counts).toEqual(before.counts)
  await control(request, { auditFailure: false })
  await page.getByRole('button', { name: '같은 공유 요청 다시 시도', exact: true }).click()
  await expect(page.getByTestId('review-share-state')).toContainText('조회할 수 있는 공유 참조')
  const created = await stats(request),
    posts = created.journal.filter(
      (x: { path: string; method: string }) =>
        x.path.endsWith('/review-shares') && x.method === 'POST',
    )
  expect(posts.at(-1).key).toBe(posts.at(-2).key)
  expect(posts.at(-1).bodyHash).toBe(posts.at(-2).bodyHash)
  await control(request, { auditFailure: true })
  await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  await page.getByRole('button', { name: '공유 취소 확인', exact: true }).click()
  await expectCommandError(page, 500, serverFailureMessage)
  expect((await stats(request)).counts).toEqual(created.counts)
  await control(request, { auditFailure: false })
  await page.getByRole('button', { name: '같은 공유 요청 다시 시도', exact: true }).click()
  await expect(page.getByTestId('review-share-state')).toContainText('취소되었습니다')
  const after = await stats(request)
  expect(after.counts.shares - before.counts.shares).toBe(1)
  expect(after.counts.share_events - before.counts.share_events).toBe(2)
  expect(after.counts.audit - before.counts.audit).toBe(2)
  await snapshot(page, request, '04-retry', {
    before: before.counts,
    created: created.counts,
    after: after.counts,
  })
})
test('320px에서 대화상자 취소·재방문과 현재 조직 자격 회수를 처리한다', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await save(page, request)
  const href = await create(page)
  await page.goto(href)
  await expect(page.getByTestId('share-file-metadata')).toBeVisible()
  await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  const before = await stats(request)
  await control(request, { memberStatus: 'removed' })
  await page.getByRole('button', { name: '공유 상태 다시 조회', exact: true }).click()
  await expectCommandError(
    page,
    404,
    '요청을 처리하지 못했습니다. 표시 결과를 초기화했습니다. 현재 권한과 기록을 다시 확인하세요.',
  )
  await expect(page.getByTestId('share-file-metadata')).toHaveCount(0)
  expect((await stats(request)).counts).toEqual(before.counts)
  await snapshot(page, request, '05-mobile-membership', { overflow, before: before.counts })
  await control(request, { memberStatus: 'active' })
  await page.reload()
  await expect(page.getByTestId('share-file-metadata')).toBeVisible()
})
