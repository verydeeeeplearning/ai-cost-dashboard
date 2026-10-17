import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { platformRequest, record, signIn, signOut, stringField } from './platform-test-helpers'

test.setTimeout(180_000)

/**
 * 2C-3단계 3-6의 저장 비교 흐름이다. 로컬 시험 DB의 공개 현재 버전은 시나리오가 사용하는 버전과 같으므로, 가격 변경
 * 알림은 알림 없음 상태를 확인하고, 비교 저장은 사용량 가정만 다른 두 실행으로 확인한다. 가격 발행 뒤의 복제·비교는
 * 3-7의 발행 반영 시험과 운영 확인(Task 3.21)에서 다룬다.
 */
test('저장 비교를 만들고 다시 조회하며, 종류 위반과 다른 조직의 조회를 거부한다', async ({
  page,
}) => {
  // Arrange: 사용량 가정만 다른 두 시나리오를 저장한다.
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const me = await platformRequest(page, 'GET', '/api/me')
  const organizationId = randomUUID()
  const database = new Client({
    connectionString: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable',
  })
  await database.connect()
  try {
    // 조직 생성 API는 없으므로, 다른 E2E의 초대와 분리한 로컬 시험 조직을 준비한다.
    await database.query(
      "insert into organizations (id, name, kind, created_by) values ($1, $2, 'team', $3)",
      [organizationId, '저장 비교 시험 조직', stringField(record(me.body).user, 'id')],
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
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '저장 비교 시험',
    defaultCurrency: 'USD',
  })
  expect(project.status).toBe(201)
  const projectId = stringField(project.body, 'id')
  const input = PARITY_SCENARIOS[0]![1]
  let baseline: { scenarioId: string; revisionId: string; runId: string } | undefined
  for (const [name, scenarioInput] of [
    ['기준 가정', input],
    [
      '확대 가정',
      { ...input, periods: input.periods.map((period) => ({ ...period, employees: '12000' })) },
    ],
  ] as const) {
    const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name,
      input: scenarioInput,
    })
    expect(saved.status).toBe(201)
    expect(stringField(record(saved.body).run, 'completeness')).toBe('complete')
    if (name === '기준 가정')
      baseline = {
        scenarioId: stringField(record(saved.body).scenario, 'id'),
        revisionId: stringField(record(saved.body).revision, 'id'),
        runId: stringField(record(saved.body).run, 'id'),
      }
  }

  // Act and Assert: 프로젝트 상세의 가격 변경 알림과 저장 비교 링크
  await page.goto(`/projects/${projectId}`)
  await expect(page.getByRole('heading', { name: '가격 변경 알림' })).toBeVisible()
  await expect(page.getByText(/가격이 바뀐 시나리오가 없다/)).toBeVisible()
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-3-6')
  await mkdir(directory, { recursive: true })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({
    path: resolve(directory, 'project-notice-1920x1080.png'),
    fullPage: true,
  })
  await page.getByRole('link', { name: '저장 비교 보기' }).click()
  await expect(page).toHaveURL(`/projects/${projectId}/comparisons`)
  await expect(page.getByText('저장한 비교가 없다.')).toBeVisible()

  // Act and Assert: 실제 변경과 다른 종류는 실행별 사유로 거부한다.
  await page.getByLabel('비교 종류').selectOption({ label: '가격 갱신' })
  await page.getByLabel('기준 실행').selectOption({ label: '기준 가정 · 개정 1' })
  await page.getByRole('checkbox', { name: '확대 가정 · 개정 1' }).check()
  await page.getByRole('button', { name: '비교 만들기' }).click()
  await expect(
    page.getByText('확대 가정 · 개정 1: 선택한 비교 종류와 실제 변경이 다르다.'),
  ).toBeVisible()

  // Act: 사용량 가정 변경으로 비교를 저장한다.
  await page.getByLabel('비교 이름').fill('가정 확대 비교')
  await page.getByLabel('비교 종류').selectOption({ label: '사용량 가정 변경' })
  await page.getByRole('button', { name: '비교 만들기' }).click()

  // Assert: 상세와 새로 고침 뒤의 재조회
  await expect(page).toHaveURL(/\/comparisons\/[0-9a-f-]{36}$/)
  const comparisonPath = new URL(page.url()).pathname
  await expect(page.getByRole('heading', { name: '가정 확대 비교' })).toBeVisible()
  await expect(page.getByText('다른 조건: 사용량 가정')).toBeVisible()
  await expect(page.getByText('전체 전망 차이')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '가정 확대 비교' })).toBeVisible()
  const periods = page.getByRole('table', { name: '확대 가정 개정 1의 기간별 차이' })
  await expect(periods.getByRole('row', { name: /누적/ })).toBeVisible()
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      ),
    ).toBeLessThanOrEqual(0)
    await page.screenshot({
      path: resolve(directory, `comparison-${width}x${height}.png`),
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
  if (baseline === undefined) throw new Error('기준 실행이 없다')
  const fixed = await platformRequest(
    page,
    'GET',
    `/api/calculations/${baseline.runId}/export?format=json`,
  )
  const next = await platformRequest(
    page,
    'POST',
    `/api/scenarios/${baseline.scenarioId}/revisions`,
    {
      expectedRevisionId: baseline.revisionId,
      input: {
        ...input,
        periods: input.periods.map((period) => ({ ...period, employees: '7000' })),
      },
    },
  )
  expect(next.status).toBe(201)
  await page
    .getByRole('table', { name: '비교 실행' })
    .getByRole('link', { name: '기준 가정 개정 1', exact: true })
    .click()
  await expect(page).toHaveURL(`/calculations/${baseline.runId}/report`)
  await expect(page.getByRole('heading', { name: '임원 요약', exact: true })).toBeVisible()
  await expect(page.getByText(/저장한 실행의 결과다/)).toContainText(baseline.runId)
  expect(
    (await platformRequest(page, 'GET', `/api/calculations/${baseline.runId}/export?format=json`))
      .body,
  ).toEqual(fixed.body)
  await page.reload()
  await expect(page).toHaveURL(`/calculations/${baseline.runId}/report`)
  await expect(page.getByRole('heading', { name: '임원 요약', exact: true })).toBeVisible()
  await page.goto(`/projects/${projectId}/comparisons`)
  await expect(page.getByRole('link', { name: '가정 확대 비교' })).toBeVisible()
  await page.screenshot({ path: resolve(directory, 'comparison-list-1920x1080.png') })

  // Assert: 다른 조직의 사용자는 비교를 조회하지 못한다.
  await signOut(page)
  // 이 시험의 전용 조직에는 편집자만 참여하므로, 조회 계정은 조직 밖의 사용자다.
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  const comparisonId = comparisonPath.split('/').at(-1)!
  expect((await platformRequest(page, 'GET', `/api/comparisons/${comparisonId}`)).status).toBe(404)
  await page.goto(comparisonPath)
  await expect(page.getByRole('heading', { name: '가정 확대 비교' })).toHaveCount(0)
})
