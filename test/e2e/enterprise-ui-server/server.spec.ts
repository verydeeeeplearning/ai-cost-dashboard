import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' },
  syntheticOrigin = enterpriseUiOrigin(3188),
  root = '/enterprise/synthetic-server',
  org = '00000000-0000-4000-8000-000000000201',
  base = `/api/organizations/${org}/enterprise`
const control = async (request: APIRequestContext, body: unknown) => {
  const r = await request.post('/__ui-fixture/control', { headers, data: body })
  expect(r.status(), await r.text()).toBe(200)
}
const stats = async (request: APIRequestContext) => {
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  return r.json()
}
async function evidence(page: Page, request: APIRequestContext, name: string) {
  await mkdir(enterpriseUiArtifactPath('output/enterprise-ui-server/evidence'), { recursive: true })
  await page.screenshot({
    path: enterpriseUiArtifactPath(`output/enterprise-ui-server/evidence/${name}.png`),
    fullPage: true,
  })
  await writeFile(
    enterpriseUiArtifactPath(`output/enterprise-ui-server/evidence/${name}.json`),
    JSON.stringify(await stats(request), null, 2),
  )
}
async function ready(page: Page, url = root) {
  await page.goto(url)
  await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeEnabled()
}
async function selectReviewTab(page: Page, name: 'TC 고정' | '실적·경제성') {
  const tab = page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name, exact: true })
  await expect(tab).toBeVisible()
  await expect(
    page.getByRole('status').filter({ hasText: '서버에서 현재 권한·고정 입력을 확인 중입니다.' }),
  ).toHaveCount(0)
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}
async function upload(page: Page, request: APIRequestContext, name: string, status = 'accepted') {
  const s = await stats(request),
    rows = JSON.parse(s.bootstrap.measurement.sourceText)
  name += '-' + randomUUID()
  const cohortField = page.getByLabel('실적 코호트 ID')
  if (await cohortField.isEnabled()) await cohortField.fill('ui-cohort-' + randomUUID())
  rows[0].sourceRecordKey = name
  rows[0].outcomeId = name
  rows[0].status = status
  await page.getByLabel('실적 자료 파일', { exact: true }).setInputFiles({
    name: name + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rows)),
  })
  await expect(page.getByText('선택 파일: ' + name + '.json', { exact: false })).toBeVisible()
}
async function previewValidate(page: Page) {
  await page.getByRole('button', { name: '서버 실적 미리보기 저장', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 실적 검증', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 실적 검증', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 실적 확정 확인', exact: true })).toBeEnabled()
}
async function confirm(page: Page) {
  await page.getByRole('button', { name: '서버 실적 확정 확인', exact: true }).click()
  await page.getByRole('button', { name: '실적 확정 저장', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toBeVisible()
}
test.describe.configure({ mode: 'default' })
test.afterEach(async ({ request }) => {
  await control(request, {
    role: 'admin',
    memberStatus: 'active',
    permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
    failure: false,
    auditFailure: false,
  })
})
test('TC 실제 HTTP·DB 저장·취소·반복 클릭·재방문·CSV와 화면 고정 지문', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page)
  const before = (await stats(request)).counts
  await page.getByLabel('TC 검토 이름').fill('UI-TCA-fixed')
  await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 TC 고정 저장', exact: true })).toBeEnabled()
  expect((await stats(request)).counts).toEqual(before)
  await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  expect((await stats(request)).counts).toEqual(before)
  await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  await page
    .getByRole('button', { name: '고정 저장 확인', exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    'UI-TCA-fixed',
  )
  expect((await stats(request)).counts.tca).toBe(before.tca + 1)
  const fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
    url = page.url(),
    runId = new URL(url).searchParams.get('tcaRun')!
  const result = await request.get(`${base}/tca-evaluations/${runId}?dataMode=demo`, { headers }),
    document = (await result.json()).document
  expect(document.fingerprint).toBe(fingerprint)
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true }).click()
  const download = await downloading
  const csv = await readFile((await download.path())!, 'utf8')
  expect(csv).toContain(fingerprint)
  for (const row of document.result.rows) {
    expect(csv).toContain(row.lineRevisionId)
    if (row.cost.status === 'calculated') expect(csv).toContain(row.cost.value.amount)
  }
  expect(await page.getByLabel('서버 CSV 본문').inputValue()).toBe(csv.replaceAll('\r\n', '\n'))
  await page.reload()
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/enterprise/demo'),
    page.getByRole('link', { name: '11개 합성 시연 화면 열기' }).click(),
  ])
  await expect(page).toHaveURL(/\/enterprise\/demo$/)
  await page.waitForLoadState('networkidle')
  await page.goBack()
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  await evidence(page, request, 'tc-fixed-mobile')
})
test('TC 현재 역할·read 회수 금액 제거와 제한 메타 CSV', async ({ page, request }) => {
  const s = await stats(request),
    runId = s.initialRunId
  await ready(page, root + '?tcaRun=' + runId)
  const fp = await page.getByTestId('tca-fingerprint').innerText()
  await control(request, { role: 'viewer' })
  await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    '현재 접근 제한',
  )
  await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  const getting = page.waitForEvent('download')
  await page.getByRole('button', { name: '서버 제한 메타 CSV 받기', exact: true }).click()
  const restricted = await readFile((await (await getting).path())!, 'utf8')
  expect(restricted).toContain('ACCESS_RESTRICTED')
  expect(restricted).not.toContain('54500000')
  expect(restricted).not.toContain('synthetic-set')
  await evidence(page, request, 'tc-role-masked')
  await control(request, { role: 'admin', permissions: { read: 'denied', process: 'denied' } })
  await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    'EVIDENCE_ACCESS_REVOKED',
  )
  await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  await control(request, { permissions: { read: 'allowed', process: 'allowed' } })
  await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
})
test('TC cached 전체 CSV는 서버 current 역할을 다시 확인하고 지문 불일치는409', async ({
  page,
  request,
}) => {
  const s = await stats(request),
    runId = s.initialRunId
  await ready(page, root + '?tcaRun=' + runId)
  const mismatch = await request.post(`${base}/tca-evaluations/${runId}/export`, {
    headers: { ...headers, Origin: syntheticOrigin },
    data: { dataMode: 'demo', expectedFingerprint: 'f'.repeat(64), projection: 'full' },
  })
  expect(mismatch.status()).toBe(409)
  await control(request, { role: 'viewer' })
  await page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'HTTP 403' }),
  ).toContainText('HTTP 403')
  await expect(page.getByRole('region', { name: '서버 CSV 확인' })).not.toBeVisible()
  await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  await evidence(page, request, 'tc-cached-export-denied')
})
test('TC process 회수 성공 replay의 계약403 확인', async ({ request }) => {
  const s = await stats(request)
  const scenario = s.bootstrap.scenario,
    fresh = await request.post(`${base}/tca-evaluations/preview`, {
      headers: { ...headers, Origin: syntheticOrigin },
      data: { scenario },
    })
  expect(fresh.status()).toBe(200)
  const key = 'ui-tca-process-replay-' + Date.now(),
    body = { scenario, previewFingerprint: (await fresh.json()).fingerprint }
  const saved = await request.post(`${base}/tca-evaluations`, {
    headers: { ...headers, Origin: syntheticOrigin, 'Idempotency-Key': key },
    data: body,
  })
  expect(saved.status()).toBe(201)
  await control(request, { permissions: { process: 'denied' } })
  const replay = await request.post(`${base}/tca-evaluations`, {
    headers: { ...headers, Origin: syntheticOrigin, 'Idempotency-Key': key },
    data: body,
  })
  await mkdir(enterpriseUiArtifactPath('output/enterprise-ui-server/evidence'), { recursive: true })
  await writeFile(
    enterpriseUiArtifactPath('output/enterprise-ui-server/evidence/tc-process-contract.json'),
    JSON.stringify({ status: replay.status(), response: await replay.json(), key, body }, null, 2),
  )
  expect(replay.status()).toBe(403)
})
test('실적 실제 preview·validate·cancel·confirm·CAS 정정과 과거 개정 보존', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page)
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  await upload(page, request, 'ui-measurement-one')
  await previewValidate(page)
  const before = (await stats(request)).counts
  await page.getByRole('button', { name: '서버 실적 확정 확인', exact: true }).click()
  await page.getByRole('button', { name: '실적 확정 취소', exact: true }).click()
  expect((await stats(request)).counts).toEqual(before)
  await confirm(page)
  expect((await stats(request)).counts.datasets).toBe(before.datasets + 1)
  const firstId = new URL(page.url()).searchParams.get('datasetRevision')!,
    first = await (
      await request.get(`${base}/measurement-datasets/${firstId}?dataMode=demo`, { headers })
    ).json()
  await upload(page, request, 'ui-measurement-correction', 'rejected')
  await page.getByRole('button', { name: '서버 실적 미리보기 저장', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 실적 검증', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 실적 검증', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 실적 정정 확인', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 실적 정정 확인', exact: true }).click()
  await page
    .getByRole('button', { name: '실적 확정 저장', exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    'revision 2',
  )
  expect((await stats(request)).counts.datasets).toBe(before.datasets + 2)
  const correctedId = new URL(page.url()).searchParams.get('datasetRevision')!,
    corrected = await (
      await request.get(`${base}/measurement-datasets/${correctedId}?dataMode=demo`, { headers })
    ).json()
  expect(corrected.revision.entityId).toBe(first.revision.entityId)
  expect(corrected.revision.parentRevisionId).toBe(firstId)
  expect(
    (
      await (
        await request.get(`${base}/measurement-datasets/${firstId}?dataMode=demo`, { headers })
      ).json()
    ).revision,
  ).toEqual(first.revision)
  await page.reload()
  await selectReviewTab(page, 'TC 고정')
  await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeEnabled()
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    correctedId,
  )
  await evidence(page, request, 'measurement-correction-mobile')
})
test('Economic1 동일 명령 replay·process 회수403·복원 후 고정 동일 결과', async ({
  page,
  request,
}) => {
  await ready(page)
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  await upload(page, request, 'ui-economic-one')
  await previewValidate(page)
  await confirm(page)
  const before = (await stats(request)).counts
  await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(
    'investment_assumption',
  )
  expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  const fixedId = new URL(page.url()).searchParams.get('economicRun')!,
    fixed = await (
      await request.get(`${base}/economic-evaluations/${fixedId}?dataMode=demo`, { headers })
    ).json()
  expect(fixed.revision.document.roi.basis).toBe('investment_assumption')
  await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(fixedId)
  expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  await control(request, { permissions: { process: 'denied' } })
  await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'EVIDENCE_ACCESS_REVOKED' }),
  ).toContainText('EVIDENCE_ACCESS_REVOKED')
  await expect(page.getByRole('region', { name: '서버 고정 경제성' })).not.toBeVisible()
  expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  await control(request, { permissions: { process: 'allowed' } })
  await page.getByRole('button', { name: '같은 서버 요청 재시도', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(fixedId)
  expect(
    (
      await (
        await request.get(`${base}/economic-evaluations/${fixedId}?dataMode=demo`, { headers })
      ).json()
    ).revision,
  ).toEqual(fixed.revision)
  const events = (await stats(request)).journal.filter(
    (e: { path: string; method: string }) =>
      e.path.endsWith('/economic-evaluations') && e.method === 'POST',
  )
  expect(events.slice(-4).map((e: { status: number }) => e.status)).toEqual([201, 201, 403, 201])
  expect(new Set(events.slice(-4).map((e: { key: string }) => e.key)).size).toBe(1)
  await evidence(page, request, 'economic-replay-repair')
})
test('서버503·감사실패 rollback 뒤 같은 키 재시도와 입력 보존', async ({ page, request }) => {
  await ready(page)
  await page.getByLabel('TC 검토 이름').fill('UI-failure-retry')
  await control(request, { failure: true })
  await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'HTTP 503' }),
  ).toContainText('503')
  await expect(page.getByLabel('TC 검토 이름')).toHaveValue('UI-failure-retry')
  await control(request, { failure: false })
  await page.getByRole('button', { name: '같은 서버 요청 재시도', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 TC 고정 저장', exact: true })).toBeEnabled()
  const before = (await stats(request)).counts
  await control(request, { auditFailure: true })
  await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  await page.getByRole('button', { name: '고정 저장 확인', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'INTEGRITY_VIOLATION' }),
  ).toContainText('INTEGRITY_VIOLATION')
  expect((await stats(request)).counts).toEqual(before)
  await control(request, { auditFailure: false })
  await page.getByRole('button', { name: '같은 서버 요청 재시도', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    'UI-failure-retry',
  )
  expect((await stats(request)).counts.tca).toBe(before.tca + 1)
  const entries = (await stats(request)).journal.filter(
    (e: { path: string; method: string }) =>
      e.path.endsWith('/tca-evaluations') && e.method === 'POST',
  )
  expect(entries.at(-1).key).toBe(entries.at(-2).key)
  expect(entries.at(-1).bodyHash).toBe(entries.at(-2).bodyHash)
  await evidence(page, request, 'audit-rollback-retry')
})

test('실적 current read403은 화면 결과를 제거하고 복원 후 같은 개정을 다시 읽는다', async ({
  page,
  request,
}) => {
  const s = await stats(request),
    datasetId = s.journal
      .filter(
        (e: { path: string; status: number }) =>
          e.path.includes('/measurement-datasets/') && e.status === 200,
      )
      .at(-1)
      .path.split('/')
      .at(-1)
  await ready(page, root + '?datasetRevision=' + datasetId)
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    datasetId,
  )
  await control(request, { permissions: { read: 'denied' } })
  await page.getByRole('button', { name: '현재 권한으로 실적 다시 조회', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'HTTP 403' }),
  ).toContainText('HTTP 403')
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).not.toBeVisible()
  await evidence(page, request, 'measurement-read-denied')
  await control(request, { permissions: { read: 'allowed' } })
  await page.getByRole('button', { name: '같은 서버 요청 재시도', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    datasetId,
  )
  await evidence(page, request, 'measurement-read-restored')
})
test('TC withdrawn 과거 고정 조회와 비회원404', async ({ page, request }) => {
  const s = await stats(request),
    runId = s.initialRunId
  const datasetId = s.journal
      .filter(
        (e: { path: string; status: number }) =>
          e.path.includes('/measurement-datasets/') && e.status === 200,
      )
      .at(-1)
      .path.split('/')
      .at(-1),
    economicId = s.journal
      .filter(
        (e: { path: string; status: number }) =>
          e.path.includes('/economic-evaluations/') && e.status === 200,
      )
      .at(-1)
      .path.split('/')
      .at(-1)
  await ready(
    page,
    root + '?tcaRun=' + runId + '&datasetRevision=' + datasetId + '&economicRun=' + economicId,
  )
  const fp = await page.getByTestId('tca-fingerprint').innerText()
  await control(request, { state: 'withdrawn' })
  await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    '원천 상태 withdrawn',
  )
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  const file = await request.post(`${base}/tca-evaluations/${runId}/export`, {
    headers: { ...headers, Origin: syntheticOrigin },
    data: { dataMode: 'demo', expectedFingerprint: fp, projection: 'full' },
  })
  expect(file.status()).toBe(200)
  await evidence(page, request, 'tc-withdraw-read')
  await page.reload()
  await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeEnabled()
  await page
    .getByRole('tablist', { name: '서버 검토', exact: true })
    .getByRole('tab', { name: '실적·경제성', exact: true })
    .click()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    datasetId,
  )
  await expect(page.getByRole('region', { name: '서버 고정 경제성', exact: true })).toContainText(
    economicId,
  )
  await evidence(page, request, 'observation-withdraw-past-read')
  await selectReviewTab(page, 'TC 고정')
  await control(request, { memberStatus: 'removed' })
  await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(
    page.locator('main').getByRole('alert').filter({ hasText: 'NOT_FOUND' }),
  ).toContainText('NOT_FOUND')
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).not.toBeVisible()
})
