import { test, expect, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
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
const HEADER =
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref'
/** 세 번째 행은 알 수 없는 과금 항목이므로 발행을 막는 후보가 된다. */
const INVALID_CSV = [
  HEADER,
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.40,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,14,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,per_image,1,1,USD,2026-09-01,https://example.com/p',
].join('\n')
/** 보정한 파일은 알 수 없는 과금 항목 행을 뺀다. */
const CORRECTED_CSV = INVALID_CSV.split('\n').slice(0, 3).join('\n')

type ChangeSet = {
  readonly id: string
  readonly revision: {
    readonly id: string
    readonly contentHash: string
    readonly validation: {
      readonly validationHash: string
      readonly issues: readonly {
        readonly code: string
        readonly severity: string
        readonly logicalKey: string | null
      }[]
    } | null
  }
}

async function post(page: Page, path: string, body: object): Promise<ChangeSet> {
  const response = await platformRequest(page, 'POST', path, body)
  expect(response.status, `${path} ${JSON.stringify(response.body)}`).toBeLessThan(300)
  return response.body as ChangeSet
}

/** API로 변경 세트를 만들고, 검증·검토 요청·승인까지 마친다. */
async function approvedViaApi(
  author: Page,
  approver: Page,
  candidateIds: readonly string[],
  note: string,
): Promise<ChangeSet> {
  const created = await post(author, '/api/catalog/change-sets', {
    scope: 'public',
    baseReleaseId: BASE,
    note,
    changes: candidateIds.map((candidateId) => ({ kind: 'candidate', candidateId })),
  })
  const path = `/api/catalog/change-sets/${created.id}`
  const validated = await post(author, `${path}/validate`, {
    expectedRevisionId: created.revision.id,
  })
  const submitted = await post(author, `${path}/submit`, {
    expectedRevisionId: validated.revision.id,
  })
  return post(approver, `${path}/approve`, {
    expectedRevisionId: submitted.revision.id,
    contentHash: submitted.revision.contentHash,
    validationHash: submitted.revision.validation!.validationHash,
    acknowledgedWarnings: submitted.revision
      .validation!.issues.filter((issue) => issue.severity === 'warning')
      .map((issue) => `${issue.code}:${issue.logicalKey ?? '*'}`),
  })
}

async function importFile(page: Page, csv: string): Promise<string> {
  await page.getByRole('tab', { name: '변경 후보' }).click()
  await page.getByLabel('가격 파일(CSV 또는 JSON, 2MiB·5,000행 이하)').setInputFiles({
    name: `prices-${randomUUID()}.csv`,
    mimeType: 'text/csv',
    buffer: Buffer.from(`${csv}\n`),
  })
  const response = page.waitForResponse(
    (value) =>
      value.request().method() === 'POST' &&
      new URL(value.url()).pathname === '/api/ingestion/imports',
  )
  await page.getByRole('button', { name: '파일 입력' }).click()
  const body = await (await response).json()
  await expect(page.getByRole('table', { name: '가격 후보' })).toBeVisible()
  return stringField(body, 'runId')
}

test.setTimeout(420_000)
test('가격 파일의 입력·오류·보정부터 검증·승인·발행·철회까지 실제 로그인으로 수행하고, 동시 발행·역할 회수·과거 결과를 확인한다', async ({
  page,
  browser,
  baseURL,
}) => {
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-2-9')
  await mkdir(directory, { recursive: true })
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const secondContext = await browser.newContext({ baseURL, locale: 'ko-KR' })
  const second = await secondContext.newPage()
  await signIn(second, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  const userIdOf = async (target: Page) =>
    stringField(record((await platformRequest(target, 'GET', '/api/me')).body).user, 'id')
  const [firstUser, secondUser] = [await userIdOf(page), await userIdOf(second)]
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  const grant = (userId: string) =>
    database.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
      [userId],
    )
  const revoke = (userId: string) =>
    database.query(
      "delete from platform_roles where user_id=$1 and role='price_publisher' and source='environment'",
      [userId],
    )
  try {
    await grant(firstUser)
    await grant(secondUser)
    await database.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [randomUUID()],
    )

    // 발행 전에 저장한 계산 결과는 발행·철회 뒤에도 같아야 한다.
    const organizationId = await firstOrganizationId(page)
    const project = await platformRequest(page, 'POST', '/api/projects', {
      organizationId,
      name: '가격 발행 전 저장 결과',
      defaultCurrency: 'USD',
    })
    expect(project.status).toBe(201)
    const saved = await platformRequest(
      page,
      'POST',
      `/api/projects/${stringField(project.body, 'id')}/scenarios`,
      { name: '발행 전 시나리오', input: PARITY_SCENARIOS[0]![1] },
    )
    expect(saved.status).toBe(201)
    const runPath = `/api/calculations/${stringField(record(saved.body).run, 'id')}`
    const before = await platformRequest(page, 'GET', runPath)
    expect(before.status).toBe(200)

    // 1. 오류가 있는 파일을 입력하면, 발행을 막는 후보는 보류로 표시하고 선택할 수 없다.
    await page.goto('/settings/data')
    await importFile(page, INVALID_CSV)
    const invalid = page.getByRole('table', { name: '가격 후보' })
    await expect(invalid.getByText('보류: 가격 단위를 알 수 없다')).toBeVisible()
    await expect(
      invalid.getByRole('checkbox', { name: 'native_api:gpt-5-4:per_image 선택' }),
    ).toBeDisabled()

    // 2. 보정한 파일을 다시 입력하고, 정상 후보로 변경 세트를 만든다.
    const correctedRunId = await importFile(page, CORRECTED_CSV)
    const corrected = page.getByRole('table', { name: '가격 후보' })
    await expect(corrected.getByText('보류:', { exact: false })).toHaveCount(0)
    await page.getByRole('textbox', { name: '변경 세트 메모(선택)' }).fill('9월 공식 가격 반영')
    await page.getByRole('button', { name: '선택한 후보 2개로 변경 세트 만들기' }).click()
    await page.waitForURL(/\/settings\/data\/change-sets\//)
    const changeSetPath = new URL(page.url()).pathname

    // 3. 검증·검토 요청·승인을 화면에서 수행한다.
    await page.getByRole('button', { name: '검증 실행' }).click()
    await expect(page.getByText('검증을 완료했다.')).toBeVisible()
    await page.getByRole('button', { name: '검토 요청' }).click()
    await expect(page.getByText('검토를 요청했다.')).toBeVisible()
    await page.getByRole('button', { name: '승인', exact: true }).click()
    const approve = page.getByRole('dialog', { name: '변경 세트 승인' })
    for (const box of await approve.getByRole('checkbox').all()) await box.check()
    await approve.getByRole('textbox', { name: '승인 의견(선택)' }).fill('공식 가격표와 대조함')
    await approve.getByRole('button', { name: '승인하기' }).click()
    await expect(page.getByText('변경 세트를 승인했다.')).toBeVisible()
    await page.screenshot({ path: resolve(directory, 'approved-1920x1080.png'), fullPage: true })

    // 4. 같은 후보로 다른 변경 세트 2개를 승인해 둔다. 하나는 동시 발행, 하나는 역할 회수를 확인한다.
    const run = record(
      (await platformRequest(page, 'GET', `/api/ingestion/runs/${correctedRunId}`)).body,
    )
    const candidateIds = (run.candidates as { id: string }[]).map((candidate) => candidate.id)
    const competing = await approvedViaApi(page, second, candidateIds, '동시 발행 확인')
    const revoked = await approvedViaApi(page, second, candidateIds.slice(0, 1), '역할 회수 확인')

    // 5. 승인자의 역할을 회수하면, 그 승인으로 발행할 수 없다.
    await revoke(secondUser)
    const refused = await platformRequest(
      page,
      'POST',
      `/api/catalog/change-sets/${revoked.id}/publish`,
      { expectedRevisionId: revoked.revision.id, expectedCurrentReleaseId: BASE },
    )
    expect(refused).toMatchObject({ status: 409, body: { code: 'APPROVAL_REVOKED' } })
    await grant(secondUser)

    // 6. 화면에서 발행하면, 공개 현재 버전이 새 버전으로 바뀐다.
    await page.goto(changeSetPath)
    await page.getByRole('button', { name: '발행', exact: true }).click()
    const confirm = page.getByRole('alertdialog', { name: '가격 버전 발행' })
    await expect(confirm).toContainText(`현재 버전은 ${BASE}이다`)
    await confirm.getByRole('button', { name: '발행' }).click()
    await expect(page.getByText(/새 가격 버전 pub-\d{8}-[0-9a-f]{12}을 발행했다\./)).toBeVisible()
    const current = record((await platformRequest(page, 'GET', '/api/catalog/current')).body)
    const releaseId = stringField(current, 'releaseId')
    expect(releaseId).toMatch(/^pub-/)
    await page.screenshot({ path: resolve(directory, 'published-1920x1080.png'), fullPage: true })

    // 7. 원문 근거 파일은 익명에게 거부하고, 발행한 공개 근거의 요약은 공개한다.
    const detail = record(
      (await platformRequest(page, 'GET', changeSetPath.replace('/settings/data', '/api/catalog')))
        .body,
    )
    const evidenceId = (detail.changes as { price: { evidenceIds: string[] } }[])[0]!.price
      .evidenceIds[0]!
    const anonymous = await browser.newContext({ baseURL })
    const file = await anonymous.request.get(`/api/catalog/evidence/${evidenceId}/file`)
    const summary = await anonymous.request.get(`/api/catalog/evidence/${evidenceId}/summary`)
    expect(file.status()).toBe(401)
    expect(summary.status()).toBe(200)
    await anonymous.close()

    // 8. 다른 사용자가 이전 기반으로 발행하면, 현재 버전 충돌을 화면에 알린다.
    await second.goto(`/settings/data/change-sets/${competing.id}`)
    await second.getByRole('button', { name: '발행', exact: true }).click()
    await expect(second.getByRole('alertdialog', { name: '가격 버전 발행' })).toContainText(
      '두 버전이 달라 발행이 거부될 수 있다.',
    )
    await second
      .getByRole('alertdialog', { name: '가격 버전 발행' })
      .getByRole('button', { name: '발행' })
      .click()
    await expect(
      second.getByText(
        '다른 가격 버전이 먼저 발행되었다. 현재 버전을 기반으로 변경 세트를 다시 만들어야 발행할 수 있다.',
      ),
    ).toBeVisible()

    // 9. 버전 탭에서 새 버전을 철회하면, 현재 버전이 기존 버전으로 돌아간다.
    await page.goto('/settings/data')
    await page.getByRole('tab', { name: '버전' }).click()
    const versions = page.getByRole('table', { name: '발행한 가격 버전' })
    await versions
      .getByRole('row', { name: new RegExp(releaseId) })
      .getByRole('button', { name: '철회' })
      .click()
    const withdraw = page.getByRole('dialog', { name: '가격 버전 철회' })
    await withdraw.getByRole('combobox', { name: '대체 버전' }).selectOption(BASE)
    await withdraw
      .getByRole('textbox', { name: '철회 사유' })
      .fill('E2E 확인 뒤 기존 버전으로 되돌림')
    await withdraw.getByRole('button', { name: '철회하기' }).click()
    await expect(page.getByText(/버전을 철회했다\./)).toBeVisible()
    expect(
      stringField(
        record((await platformRequest(page, 'GET', '/api/catalog/current')).body),
        'releaseId',
      ),
    ).toBe(BASE)

    // 10. 저장한 과거 결과는 발행·철회 뒤에도 같고, 감사 기록에 발행과 철회가 남는다.
    expect(await platformRequest(page, 'GET', runPath)).toEqual(before)
    const audit = record(
      (await platformRequest(page, 'GET', '/api/catalog/audit?scope=public')).body,
    )
    const actions = (audit.items as { action: string }[]).map((item) => item.action)
    expect(actions).toEqual(expect.arrayContaining(['catalog.published', 'catalog.withdrawn']))
  } finally {
    await revoke(firstUser)
    await revoke(secondUser)
    await database.end()
    await secondContext.close()
  }
})
