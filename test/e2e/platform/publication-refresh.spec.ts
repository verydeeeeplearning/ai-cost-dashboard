import { resolve } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  stringField,
} from './platform-test-helpers'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const BASE = '2026-06-workbook'
const IMMUTABLE = 'public, max-age=31536000, immutable'
/** 가격 발행 E2E와 다른 금액을 사용해, 이 시험의 발행이 새 내용의 버전이 되게 한다. */
const CSV = [
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref',
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.55,USD,2026-09-15,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,14.5,USD,2026-09-15,https://example.com/p',
].join('\n')

const bar = (page: Page) => page.getByRole('banner', { name: '시나리오 정보' })
const versionSelect = (page: Page) => bar(page).getByRole('combobox', { name: '기준정보' })
const versionStatus = (page: Page) => bar(page).locator('[data-version-status]')

async function ok(page: Page, method: 'GET' | 'POST', path: string, body?: object) {
  const response = await platformRequest(page, method, path, body)
  expect(response.status, `${path} ${JSON.stringify(response.body)}`).toBeLessThan(300)
  return record(response.body)
}

/** 로그인하지 않은 새 브라우저에서 새 견적을 연다. 앱 빌드는 그대로이고, 공개 현재 버전만 조회한다. */
async function newEstimate(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/?example=1')
  return { page, close: () => context.close() }
}

test.setTimeout(300_000)
test('앱을 다시 빌드하지 않고 새 발행을 새 견적에 반영하고, 저장한 입력은 버전을 유지하며, 철회 뒤에도 원문을 장기 캐시로 제공한다', async ({
  page,
  browser,
  baseURL,
}) => {
  // Arrange: 발행 담당자 2명과 수동 입력 출처, 발행 전에 저장한 시나리오를 준비한다.
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const secondContext = await browser.newContext({ baseURL, locale: 'ko-KR' })
  const second = await secondContext.newPage()
  await signIn(second, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  const userIdOf = async (target: Page) =>
    stringField(record((await platformRequest(target, 'GET', '/api/me')).body).user, 'id')
  const users = [await userIdOf(page), await userIdOf(second)]
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  const sourceId = randomUUID()
  try {
    for (const userId of users)
      await database.query(
        "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
        [userId],
      )
    await database.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [sourceId],
    )
    expect(stringField(await ok(page, 'GET', '/api/catalog/current'), 'releaseId')).toBe(BASE)
    const project = await ok(page, 'POST', '/api/projects', {
      organizationId: await firstOrganizationId(page),
      name: '발행 반영 시험',
      defaultCurrency: 'USD',
    })
    const projectId = stringField(project, 'id')
    const before = await ok(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: '발행 전 입력',
      input: PARITY_SCENARIOS[0]![1],
    })
    const beforeRevision = stringField(before.revision, 'id')
    // 발행 전에 연 화면은 발행 뒤에도 열어 둔다(2D 6-2).
    const initial = await newEstimate(browser, baseURL)
    await expect(versionSelect(initial.page)).toHaveValue(BASE)

    // Act: 가격 파일을 입력하고, 검증·검토 요청·승인 뒤 발행한다.
    const imported = await ok(page, 'POST', '/api/ingestion/imports', {
      sourceId,
      format: 'csv',
      fileName: `refresh-${randomUUID()}.csv`,
      content: `${CSV}\n`,
    })
    const run = await ok(page, 'GET', `/api/ingestion/runs/${stringField(imported, 'runId')}`)
    const candidateIds = (run.candidates as { id: string }[]).map((candidate) => candidate.id)
    expect(candidateIds.length).toBeGreaterThan(0)
    const created = await ok(page, 'POST', '/api/catalog/change-sets', {
      scope: 'public',
      baseReleaseId: BASE,
      note: '발행 반영 확인',
      changes: candidateIds.map((candidateId) => ({ kind: 'candidate', candidateId })),
    })
    const path = `/api/catalog/change-sets/${stringField(created, 'id')}`
    const validated = await ok(page, 'POST', `${path}/validate`, {
      expectedRevisionId: stringField(created.revision, 'id'),
    })
    const submitted = await ok(page, 'POST', `${path}/submit`, {
      expectedRevisionId: stringField(validated.revision, 'id'),
    })
    const revision = record(submitted.revision)
    const validation = record(revision.validation)
    const approved = await ok(second, 'POST', `${path}/approve`, {
      expectedRevisionId: stringField(revision, 'id'),
      contentHash: stringField(revision, 'contentHash'),
      validationHash: stringField(validation, 'validationHash'),
      acknowledgedWarnings: (
        validation.issues as { code: string; severity: string; logicalKey: string | null }[]
      )
        .filter((issue) => issue.severity === 'warning')
        .map((issue) => `${issue.code}:${issue.logicalKey ?? '*'}`),
    })
    await ok(page, 'POST', `${path}/publish`, {
      expectedRevisionId: stringField(approved.revision, 'id'),
      expectedCurrentReleaseId: BASE,
    })
    const releaseId = stringField(await ok(page, 'GET', '/api/catalog/current'), 'releaseId')
    expect(releaseId).toMatch(/^pub-/)

    // Assert: 열린 화면은 창 포커스가 돌아올 때 새 버전 표지를 표시하고, 사용자가 선택할 때만 전환한다(2D 6-2).
    await initial.page.evaluate(() => window.dispatchEvent(new Event('focus')))
    const marker = bar(initial.page).getByRole('button', { name: /^새 버전으로 전환: / })
    await expect(marker).toBeVisible()
    await expect(versionSelect(initial.page)).toHaveValue(BASE)
    await initial.page.screenshot({
      path: resolve(
        process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures',
        'phase2d-6-2/new-version-marker-1920x1080.png',
      ),
    })
    await marker.click()
    await expect(versionSelect(initial.page)).toHaveValue(releaseId)
    await expect(marker).toHaveCount(0)
    await initial.close()

    // Assert: 같은 빌드의 새 견적은 새 현재 버전을 사용한다.
    const fresh = await newEstimate(browser, baseURL)
    await expect(versionSelect(fresh.page)).toHaveValue(releaseId)
    await expect(versionStatus(fresh.page)).toHaveAttribute('data-version-status', 'current')
    await fresh.close()

    // Assert: 발행 전에 저장한 입력은 이전 버전으로 계속 계산하고, 새 버전이 있음을 알린다.
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(`/?rev=${beforeRevision}`)
    await expect(versionSelect(page)).toHaveValue(BASE)
    await expect(versionStatus(page)).toHaveAttribute('data-version-status', 'newer')

    // Arrange: 새 버전으로 저장한 입력을 만든 뒤, 새 버전을 철회한다.
    const after = await ok(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: '발행 후 입력',
      input: { ...PARITY_SCENARIOS[0]![1], releaseId },
    })
    const afterRevision = stringField(after.revision, 'id')
    const anonymous = await browser.newContext({ baseURL })
    const published = await anonymous.request.get(`/api/catalog/releases/${releaseId}/data`)
    expect(published.status()).toBe(200)
    expect(published.headers()['cache-control']).toBe(IMMUTABLE)
    const publishedBody = await published.text()
    await ok(page, 'POST', `/api/catalog/releases/${releaseId}/withdraw`, {
      scope: 'public',
      replacementReleaseId: BASE,
      reason: '발행 반영 시험 뒤 기존 버전으로 되돌림',
    })

    // Assert: 철회 뒤 새 견적은 대체 버전을 사용하고, 철회 버전의 원문은 같은 내용과 장기 캐시로 남는다.
    expect(stringField(await ok(page, 'GET', '/api/catalog/current'), 'releaseId')).toBe(BASE)
    const replaced = await newEstimate(browser, baseURL)
    await expect(versionSelect(replaced.page)).toHaveValue(BASE)
    await replaced.close()
    const withdrawn = await anonymous.request.get(`/api/catalog/releases/${releaseId}/data`)
    expect(withdrawn.status()).toBe(200)
    expect(withdrawn.headers()['cache-control']).toBe(IMMUTABLE)
    expect(await withdrawn.text()).toBe(publishedBody)
    await anonymous.close()

    // Assert: 철회한 버전으로 저장한 입력은 버전을 유지하고, 철회 상태를 알린다.
    await page.goto(`/?rev=${afterRevision}`)
    await expect(versionSelect(page)).toHaveValue(releaseId)
    await expect(versionStatus(page)).toHaveAttribute('data-version-status', 'withdrawn')
  } finally {
    for (const userId of users)
      await database.query(
        "delete from platform_roles where user_id=$1 and role='price_publisher' and source='environment'",
        [userId],
      )
    await database.end()
    await secondContext.close()
  }
})
