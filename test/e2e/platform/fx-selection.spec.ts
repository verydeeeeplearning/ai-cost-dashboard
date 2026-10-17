import { expect, test, type Locator, type Page } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

test.setTimeout(240_000)

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const RESOLUTIONS = [
  [2560, 1440],
  [1920, 1080],
  [1536, 864],
  [1440, 900],
  [390, 844],
] as const

/** 공개 ECB fx 개정을 수집 결과와 같은 형식으로 로컬 시험 DB에 추가한다. */
async function insertEcb(database: Client, rate: string, asOf: string): Promise<string> {
  const id = randomUUID()
  const payload = { from: 'USD', to: 'KRW', rate, asOf, provider: 'ECB' }
  await database.query(
    `insert into reference_revisions
       (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by_source)
     values ($1,'public',null,'public','fx','fx:USD:KRW',1,$2::jsonb,$3,'catalog_cron')`,
    [
      id,
      JSON.stringify(payload),
      createHash('sha256').update(`${rate}@${asOf}@${id}`).digest('hex'),
    ],
  )
  return id
}

/** 참조 선택(형식 5)에 환율 개정을 고정한 시나리오다. 표시 통화는 KRW다. */
function withFx(
  input: ScenarioInput,
  revisionId: string,
  selection: { rate: string; asOf: string; provider: 'ECB' | 'organization' },
): ScenarioInput {
  return {
    ...input,
    schemaVersion: 5,
    displayCurrency: 'KRW',
    references: {
      publicReleaseId: input.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-01',
      exchangeRateRevisionId: revisionId,
      exchangeRate: selection,
      throughputSelections: [],
    },
  }
}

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

/**
 * 2C-6단계 6-5의 환율 선택 흐름이다. 공개 ECB 개정과 조직 수동 기준을 선택해 저장하고, 새 환율 개정이 생겨도 저장한
 * 견적의 적용 환율이 바뀌지 않는지, 환율만 다른 두 실행을 가격 갱신 비교로 저장할 수 없는지, 공유 링크가 선택을 유지하는지
 * 확인한다. 또한 문맥 막대의 환율 기준과 조직 환율 탭을 해상도 5개에서 캡처한다.
 */
test('환율을 선택해 저장한 견적은 새 개정 뒤에도 적용 환율을 유지하고, 환율만 다른 실행은 가격 비교를 거부한다', async ({
  page,
}) => {
  // Arrange: 전용 조직과 공개 ECB 개정 2개를 준비한다.
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const me = await platformRequest(page, 'GET', '/api/me')
  const userId = stringField(record(me.body).user, 'id')
  const organizationId = randomUUID()
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  let older = ''
  let latest = ''
  try {
    await database.query(
      "insert into organizations (id, name, kind, created_by) values ($1, $2, 'team', $3)",
      [organizationId, '환율 선택 시험 조직', userId],
    )
    await database.query(
      "insert into memberships (organization_id, user_id, roles, status) values ($1, $2, $3, 'active')",
      [organizationId, userId, ['admin']],
    )
    await database.query(
      'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0)',
      [organizationId],
    )
    older = await insertEcb(database, '1388.1', '2026-09-18')
    latest = await insertEcb(database, '1355.4', '2026-09-30')
  } finally {
    await database.end()
  }

  // Act and Assert: L1은 최신 기준일부터 반환하고, 오래된 개정을 표시한다.
  const listed = await platformRequest(page, 'GET', '/api/exchange-rates?from=USD&to=KRW')
  expect(listed.status).toBe(200)
  const items = record(listed.body).items as { revisionId: string; stale: boolean }[]
  expect(items.map(({ revisionId }) => revisionId).slice(0, 2)).toEqual([latest, older])
  expect(items.find(({ revisionId }) => revisionId === older)?.stale).toBe(true)

  // Act: 조직 수동 기준을 만들고 기본 환율로 정한다.
  const manual = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/exchange-rates`,
    { from: 'USD', to: 'KRW', rate: '1400', asOf: '2026-09-27', reason: '재무팀 월말 기준' },
  )
  expect(manual.status).toBe(201)
  const manualId = stringField(record(manual.body).revision, 'revisionId')
  const policy = await platformRequest(
    page,
    'PATCH',
    `/api/organizations/${organizationId}/exchange-rate-policy`,
    { expectedRevisionId: null, revisionId: manualId },
  )
  expect(policy).toMatchObject({ status: 200, body: { revisionId: manualId, generation: 1 } })

  // Act: ECB 개정과 조직 수동 기준으로 두 견적을 저장한다.
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '환율 선택 시험',
    defaultCurrency: 'USD',
  })
  expect(project.status).toBe(201)
  const projectId = stringField(project.body, 'id')
  const base = PARITY_SCENARIOS[0]![1]
  const ecbInput = withFx(base, latest, { rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' })
  const saved = []
  for (const [name, input] of [
    ['ECB 환율', ecbInput],
    [
      '조직 수동 기준',
      withFx(base, manualId, { rate: '1400', asOf: '2026-09-27', provider: 'organization' }),
    ],
  ] as const) {
    const response = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name,
      input,
    })
    expect(response.status).toBe(201)
    saved.push(stringField(record(response.body).run, 'id'))
  }
  const [ecbRun, manualRun] = saved as [string, string]

  // Assert: manifest와 보고서가 선택한 개정·값·기준일을 고정한다.
  const run = await platformRequest(page, 'GET', `/api/calculations/${ecbRun}`)
  expect(record(record(run.body).manifest).exchangeRateRevisionId).toBe(latest)
  const reportOf = async (runId: string) => {
    const report = await platformRequest(page, 'GET', `/api/calculations/${runId}/report`)
    return record(record(record(report.body).resultDocument).currency).exchangeRate
  }
  expect(await reportOf(ecbRun)).toMatchObject({
    value: '1355.4',
    selected: { revisionId: latest, asOf: '2026-09-30', provider: 'ECB' },
  })

  // Assert: 저장한 실행의 CSV 파일도 선택한 개정의 값·기준일·출처·개정 ID를 기록한다.
  const csv = await page.evaluate(async (runId) => {
    const clerk = (
      window as unknown as { Clerk?: { session?: { getToken: () => Promise<string | null> } } }
    ).Clerk
    const token = await clerk?.session?.getToken()
    const response = await fetch(`/api/calculations/${runId}/export?format=csv`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    return response.text()
  }, ecbRun)
  const [header, firstRow] = csv.replace(/^\uFEFF/, '').split(/\r?\n/)
  expect(header).toContain('적용 환율,환율 기준일,환율 출처,환율 개정')
  expect(firstRow).toContain(`1355.4,2026-09-30,ECB,${latest}`)

  // Act and Assert: 새 ECB 개정이 생겨도 저장한 견적을 다시 조회하면 같은 적용 환율이다.
  const refresh = new Client({ connectionString: DATABASE_URL })
  await refresh.connect()
  try {
    await insertEcb(refresh, '1360.2', '2026-10-01')
  } finally {
    await refresh.end()
  }
  expect(await reportOf(ecbRun)).toMatchObject({
    value: '1355.4',
    selected: { revisionId: latest },
  })

  // Act and Assert: 환율만 다른 두 실행은 가격 갱신 비교로 저장할 수 없다.
  const comparison = await platformRequest(page, 'POST', '/api/comparisons', {
    projectId,
    kind: 'price_refresh',
    baselineRunId: ecbRun,
    runIds: [ecbRun, manualRun],
  })
  expect(comparison.status).toBe(422)
  expect(JSON.stringify(comparison.body)).toContain('KIND_MISMATCH')

  // Act and Assert: 공유 링크는 선택한 환율을 유지하고, 문맥 막대가 이 견적의 적용 환율과 현재 ECB 환율을 구분한다. 또한
  // 현재 조직의 기본 환율을 첫 개정 선택지로 표시한다.
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )
  const encoded = new UrlShareStateCodec().encode({ version: 1, scenario: ecbInput })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto(`/?s=${encoded}`)
  const bar = page.getByRole('banner', { name: '시나리오 정보' })
  const fx = bar.getByRole('combobox', { name: '환율 기준' })
  await expect(fx).toHaveValue(`fx:${latest}`)
  // 기준일은 고정 값이므로, 실행일이 기준일에서 7일을 넘으면 화면은 '(7일 초과)'를 함께 표시한다.
  await expect(fx.locator('option').nth(1)).toHaveText(
    /^조직 기본 환율 · 조직 수동 기준 · 1 USD = 1,400 KRW · 기준일 2026-09-27(\(7일 초과\))?$/,
  )
  await expect(
    bar.getByText(/이 견적의 적용 환율은 1 USD = 1,355.4 KRW\(2026-09-30\)/),
  ).toBeVisible()
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-6-4')
  await mkdir(directory, { recursive: true })
  await captureAll(page, directory, 'context-bar-fx')

  // Act and Assert: 조직 설정의 환율 탭은 기본 환율과 수동 기준을 표시한다.
  await page.goto('/settings/organization')
  await page.getByRole('tab', { name: '환율' }).click()
  await expect(page.getByText(/현재 기본 환율은 조직 수동 기준/)).toBeVisible()
  await expect(page.getByRole('table', { name: '조직 수동 기준' })).toContainText('2026-09-27')
  await captureAll(page, directory, 'organization-fx', page.getByRole('tabpanel'))
})
