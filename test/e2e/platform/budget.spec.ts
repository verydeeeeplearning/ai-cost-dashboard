import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, signOut, stringField } from './platform-test-helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)
let organizationId: string, projectId: string, scenarioId: string, revisionId: string
test('예산 승인자가 키보드로 승인하고, 동시 승인 충돌을 재검토한 뒤 변경 전망으로 대체·철회한다', async ({
  page,
  browser,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const me = await platformRequest(page, 'GET', '/api/me')
  organizationId = randomUUID()
  const database = new Client({
    connectionString: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable',
  })
  await database.connect()
  try {
    // 조직 생성 API는 없으므로, 다른 E2E의 개인 조직과 분리한 로컬 시험 조직을 준비한다.
    await database.query(
      "insert into organizations (id, name, kind, created_by) values ($1, $2, 'team', $3)",
      [organizationId, '승인 예산 시험 조직', stringField(record(me.body).user, 'id')],
    )
    await database.query(
      "insert into memberships (organization_id, user_id, roles, status) values ($1, $2, $3, 'active')",
      [organizationId, stringField(record(me.body).user, 'id'), ['admin']],
    )
    await database.query(
      'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0)',
      [organizationId],
    )
  } finally {
    await database.end()
  }
  const invitations: Record<string, string> = {}
  for (const [email, roles] of [
    [process.env.PLATFORM_TEST_APPROVER_EMAIL!, ['budget_approver']],
    [process.env.PLATFORM_TEST_EDITOR_EMAIL!, ['editor']],
  ] as const) {
    const invitation = await platformRequest(
      page,
      'POST',
      `/api/organizations/${organizationId}/invitations`,
      { email, roles },
    )
    expect(invitation.status).toBe(201)
    invitations[email] = stringField(invitation.body, 'id')
  }
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '승인 예산 검토',
    defaultCurrency: 'USD',
  })
  expect(project.status).toBe(201)
  projectId = stringField(project.body, 'id')
  const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '승인 기본안',
    input: PARITY_SCENARIOS[0]![1],
  })
  expect(saved.status).toBe(201)
  scenarioId = stringField(record(saved.body).scenario, 'id')
  revisionId = stringField(record(saved.body).revision, 'id')
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  expect(
    (
      await platformRequest(
        page,
        'POST',
        `/api/invitations/${invitations[process.env.PLATFORM_TEST_APPROVER_EMAIL!]}/accept`,
        {},
      )
    ).status,
  ).toBe(200)
  await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
  await page.getByRole('tab', { name: '계산 기록' }).click()
  await page.getByRole('button', { name: '승인 예산으로 승인' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: '승인 예산으로 승인' })).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.type('최초 도입 승인')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(
    new RegExp(`/projects/${projectId}/budget\\?baselineId=[0-9a-f-]{36}$`),
  )
  await expect(page.getByRole('table', { name: '승인 예산과 전망' })).toBeVisible()
  const initial = await platformRequest(page, 'GET', `/api/projects/${projectId}/budget-baselines`)
  expect(stringField(record(initial.body).current, 'id')).toBeTruthy()
  expect(new URL(page.url()).searchParams.get('baselineId')).toBe(
    stringField(record(initial.body).current, 'id'),
  )
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  expect(
    (
      await platformRequest(
        page,
        'POST',
        `/api/invitations/${invitations[process.env.PLATFORM_TEST_EDITOR_EMAIL!]}/accept`,
        {},
      )
    ).status,
  ).toBe(200)
  const source = record(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)).body,
  ).input as { periods: Record<string, unknown>[] }
  expect(
    (
      await platformRequest(page, 'POST', `/api/scenarios/${scenarioId}/revisions`, {
        expectedRevisionId: revisionId,
        input: {
          ...source,
          periods: source.periods.map((period) => ({ ...period, employees: '12000' })),
        },
      })
    ).status,
  ).toBe(201)
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await page.goto(`/projects/${projectId}/budget`)
  await expect(page.getByText('사용량 가정 변경', { exact: true })).toBeVisible()
  await page.getByText('바뀐 입력 항목', { exact: true }).click()
  await expect(page.getByText(/직원 수/).first()).toBeVisible()
  await page.getByRole('button', { name: '전망을 승인 예산으로 승인' }).click()
  await page.getByRole('textbox', { name: '사유' }).fill('사용량 전망 반영')
  const adminContext = await browser.newContext({ locale: 'ko-KR' })
  const admin = await adminContext.newPage()
  await signIn(admin, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const external = await platformRequest(
    admin,
    'POST',
    `/api/projects/${projectId}/budget-baselines`,
    {
      runId: stringField(record(saved.body).run, 'id'),
      reason: '동시에 다른 검토자가 기존 실행을 승인했다',
      expectedCurrentBaselineId: stringField(record(initial.body).current, 'id'),
    },
  )
  expect(external.status).toBe(201)
  const externalBaselineId = stringField(record(external.body).baseline, 'id')
  await adminContext.close()
  const conflictResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/projects/${projectId}/budget-baselines`) &&
      response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: '승인하기', exact: true }).click()
  expect((await conflictResponse).status()).toBe(409)
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  expect(
    stringField(
      record(
        (await platformRequest(page, 'GET', `/api/projects/${projectId}/budget-baselines`)).body,
      ).current,
      'id',
    ),
  ).toBe(externalBaselineId)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '현재 승인 확인', exact: true })
    .click()
  await expect(page.getByText('사용량 가정 변경', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '전망을 승인 예산으로 승인' }).click()
  await page.getByRole('textbox', { name: '사유' }).fill('변경된 승인 예산을 다시 확인했다')
  await page.getByRole('button', { name: '승인하기', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByRole('table', { name: '승인 이력' }).getByText('대체', { exact: true }).first(),
  ).toBeVisible()
  await page.getByRole('button', { name: '승인 예산 철회', exact: true }).click()
  await page.getByRole('textbox', { name: '사유' }).fill('도입 일정 변경')
  await page.getByRole('button', { name: '철회하기', exact: true }).click()
  await expect(
    page.getByText('승인 예산이 없다. 개정 이력에서 완전한 실행을 승인한다.'),
  ).toBeVisible()
})
test('편집자의 승인 API는 403이고, 미산정 실행은 승인할 수 없다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
  await page.getByRole('tab', { name: '계산 기록' }).click()
  await expect(page.getByText('승인하려면, 예산 승인자 역할이 필요하다.')).toBeVisible()
  const source = record(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)).body,
  )
  const runs = source.runs as { id: string }[]
  expect(
    (
      await platformRequest(page, 'POST', `/api/projects/${projectId}/budget-baselines`, {
        runId: runs[0]!.id,
        reason: '권한 확인',
        expectedCurrentBaselineId: null,
      })
    ).status,
  ).toBe(403)
  const incomplete = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '미산정 승인 시험',
    input: PARITY_SCENARIOS.find(([name]) => name === '미산정 단가')![1],
  })
  expect(incomplete.status).toBe(201)
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await page.goto(
    `/projects/${projectId}/scenarios/${stringField(record(incomplete.body).scenario, 'id')}`,
  )
  await page.getByRole('tab', { name: '계산 기록' }).click()
  await expect(page.getByRole('button', { name: '승인 예산으로 승인' })).toBeDisabled()
  await expect(
    page.getByText('미산정 비용이 있어 승인할 수 없다. 대시보드에서 미산정 사유를 확인한다.'),
  ).toBeVisible()
})
test('승인 예산과 변경 화면을 해상도 5개에서 확인한다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  const source = record(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)).body,
  )
  expect(
    (
      await platformRequest(page, 'POST', `/api/projects/${projectId}/budget-baselines`, {
        runId: (source.runs as { id: string }[])[0]!.id,
        reason: '화면 확인',
        expectedCurrentBaselineId: null,
      })
    ).status,
  ).toBe(201)
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2b-6-4')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    for (const [name, path, ready] of [
      ['budget', `/projects/${projectId}/budget`, '승인 예산과 전망'],
      ['scenario', `/projects/${projectId}/scenarios/${scenarioId}`, '개정 이력'],
      ['project', `/projects/${projectId}`, '시나리오'],
    ]) {
      await page.goto(path!)
      await expect(page.getByRole('table', { name: ready!, exact: true })).toBeVisible()
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
      ).toBeLessThanOrEqual(0)
      await page.screenshot({ path: resolve(directory, `${name}-${width}x${height}.png`) })
    }
  }
})
