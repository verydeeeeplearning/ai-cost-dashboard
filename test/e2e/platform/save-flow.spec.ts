import { expect, test, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  stringField,
} from './platform-test-helpers'
import { PARITY_SCENARIOS } from '../../support/scenarios'

test.describe.configure({ mode: 'serial' })
test.setTimeout(90_000)
const bar = (page: Page) => page.getByRole('banner', { name: '시나리오 정보' })
let projectId: string, scenarioId: string, revisionId: string, organizationId: string
async function seed(page: Page) {
  organizationId = await firstOrganizationId(page)
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '저장 흐름 시험',
    defaultCurrency: 'USD',
  })
  projectId = stringField(project.body, 'id')
  const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '저장 흐름 기본안',
    input: PARITY_SCENARIOS[0]![1],
  })
  scenarioId = stringField(record(saved.body).scenario, 'id')
  revisionId = stringField(record(saved.body).revision, 'id')
}
test('방문자의 입력은 로그인 뒤 저장 창에 유지된다', async ({ page }) => {
  await page.goto('/mix?example=1')
  await page.getByLabel('1년차 직원 수', { exact: true }).fill('3210')
  await bar(page).getByRole('button', { name: '프로젝트에 저장' }).click()
  await expect(page).toHaveURL(/sign-in/)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await page.goto('/mix?save=1')
  await expect(page.getByRole('dialog', { name: '프로젝트에 저장' })).toBeVisible()
  await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue('3210')
  await page.getByRole('button', { name: '새 프로젝트 만들기' }).click()
  await page.getByRole('textbox', { name: '프로젝트 이름' }).fill('로그인 이어서 저장')
  await page.getByRole('button', { name: '프로젝트 만들기' }).click()
  await page.getByRole('textbox', { name: '시나리오 이름' }).fill('로그인 이전 입력')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(bar(page).getByText('저장됨', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/rev=/)
})
test('개정본을 수정하고 새로 고친 뒤 저장하면, 개정 2가 된다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await seed(page)
  await page.goto(`/mix?rev=${revisionId}`)
  await expect(bar(page).getByText('저장됨', { exact: true })).toBeVisible()
  await page.getByLabel('1년차 직원 수', { exact: true }).fill('4567')
  await expect(bar(page).getByText('저장하지 않은 변경 있음')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue('4567')
  await expect(bar(page).getByText('저장하지 않은 변경을 복원했다.')).toBeVisible()
  await bar(page).getByRole('button', { name: '새 개정본 저장' }).click()
  await page.getByRole('textbox', { name: '개정 메모' }).fill('저장 흐름의 수요 변경')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(bar(page).getByText('· 개정 2', { exact: true })).toBeVisible()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page
    .getByRole('navigation', { name: '화면' })
    .getByText('상세 화면', { exact: true })
    .click()
  await expect(page.getByRole('link', { name: '전환 지점', exact: true })).toHaveAttribute(
    'href',
    /rev=/,
  )
})
test('편집자 2명이 같은 개정을 저장하면, 충돌 창에서 새 시나리오로 저장한다', async ({
  page,
  browser,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await seed(page)
  await page.goto(`/mix?rev=${revisionId}`)
  await expect(bar(page).getByText('저장됨', { exact: true })).toBeVisible()
  const invitation = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    { email: process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL, roles: ['editor'] },
  )
  const editorContext = await browser.newContext({ locale: 'ko-KR' })
  const editor = await editorContext.newPage()
  await signIn(editor, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  expect(
    (
      await platformRequest(
        editor,
        'POST',
        `/api/invitations/${stringField(invitation.body, 'id')}/accept`,
        {},
      )
    ).status,
  ).toBe(200)
  await editor.goto(`/mix?rev=${revisionId}`)
  await expect(bar(editor).getByText('저장됨', { exact: true })).toBeVisible()
  await editor.getByLabel('1년차 직원 수', { exact: true }).fill('9876')
  await page.getByLabel('1년차 직원 수', { exact: true }).fill('7654')
  await bar(page).getByRole('button', { name: '새 개정본 저장' }).click()
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(bar(page).getByText('· 개정 2', { exact: true })).toBeVisible()
  await bar(editor).getByRole('button', { name: '새 개정본 저장' }).click()
  await editor.getByRole('button', { name: '저장', exact: true }).click()
  await expect(editor.getByRole('dialog', { name: '저장 충돌' })).toBeVisible()
  await editor.getByRole('button', { name: '내 변경을 새 시나리오로 저장' }).click()
  await editor.getByRole('textbox', { name: '시나리오 이름' }).fill('충돌 후 내 변경')
  await editor.getByRole('button', { name: '저장', exact: true }).click()
  await expect(bar(editor).getByText('· 개정 1', { exact: true })).toBeVisible()
  const original = await platformRequest(page, 'GET', `/api/scenarios/${scenarioId}`)
  expect(record(record(original.body).latestRevision).number).toBe(2)
  await editorContext.close()
})
test('충돌 뒤 최신 개정을 열고 새로 고쳐도 내 변경을 다시 열 수 있다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await seed(page)
  await page.goto(`/mix?rev=${revisionId}`)
  await expect(bar(page).getByText('저장됨', { exact: true })).toBeVisible()
  await page.getByLabel('1년차 직원 수', { exact: true }).fill('9999')
  const input = PARITY_SCENARIOS[0]![1]
  const latest = await platformRequest(page, 'POST', `/api/scenarios/${scenarioId}/revisions`, {
    expectedRevisionId: revisionId,
    input: { ...input, periods: input.periods.map((row) => ({ ...row, employees: '6666' })) },
  })
  expect(latest.status).toBe(201)
  await bar(page).getByRole('button', { name: '새 개정본 저장' }).click()
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await page.getByRole('button', { name: '최신 개정본 열기' }).click()
  await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue('6666')
  await page.reload()
  await expect(page.getByRole('button', { name: '보관한 변경 다시 열기' })).toBeVisible()
  await page.getByRole('button', { name: '보관한 변경 다시 열기' }).click()
  await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue('9999')
  await expect(bar(page).getByText('저장하지 않은 변경 있음')).toBeVisible()
})
test('첫 저장 응답을 버린 뒤 재시도해도 시나리오는 1개만 생긴다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  const created = await platformRequest(page, 'POST', '/api/projects', {
    organizationId: await firstOrganizationId(page),
    name: '응답 손실 시험',
    defaultCurrency: 'USD',
  })
  const id = stringField(created.body, 'id')
  await page.goto('/mix?example=1')
  await bar(page).getByRole('button', { name: '프로젝트에 저장' }).click()
  await page.getByRole('combobox', { name: '대상 프로젝트' }).selectOption(id)
  let lost = false
  await page.route(`**/api/projects/${id}/scenarios`, async (route) => {
    if (!lost && route.request().method() === 'POST') {
      lost = true
      await route.fetch()
      await route.abort('failed')
    } else await route.continue()
  })
  await page.getByRole('textbox', { name: '시나리오 이름' }).fill('응답 손실 시나리오')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(bar(page).getByText('저장됨', { exact: true })).toBeVisible()
  const rows = await platformRequest(page, 'GET', `/api/projects/${id}/scenarios`)
  expect(record(rows.body).items).toHaveLength(1)
})

test('문맥 막대 상태 3개의 캡처와 높이에 따른 실험 효과 고정을 확인한다', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await seed(page)
  const visitorContext = await browser.newContext({ locale: 'ko-KR' })
  const visitor = await visitorContext.newPage()
  const directory = resolve('captures/phase2b-5-8')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    for (const kind of ['visitor', 'signed-in', 'saved']) {
      const target = kind === 'visitor' ? visitor : page
      await target.setViewportSize({ width: width!, height: height! })
      if (kind === 'saved')
        await target.evaluate(
          (id) => sessionStorage.removeItem(`ai-cost-dashboard:draft:${id}`),
          revisionId,
        )
      await target.goto(
        kind === 'saved' ? `/experiments?rev=${revisionId}` : '/experiments?example=1',
      )
      await expect(target.getByRole('region', { name: '실험 설정' })).toBeVisible()
      await expect(
        bar(target).getByRole('button', {
          name: kind === 'saved' ? '새 개정본 저장' : '프로젝트에 저장',
        }),
      ).toBeVisible()
      if (kind !== 'saved')
        await expect(bar(target).getByRole('button', { name: '프로젝트에 저장' })).toBeEnabled()
      if (kind !== 'visitor')
        await expect(target.getByRole('link', { name: '내 계정', exact: true })).toBeVisible()
      expect(
        await target.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
      ).toBe(0)
      await target.screenshot({ path: resolve(directory, `${kind}-${width}x${height}.png`) })
      if (width! >= 1024 && width! < 2560) {
        const settings = target.getByRole('region', { name: '실험 설정' })
        for (const name of ['모델 구성', '컨텍스트 조정', '캐시 사용', '배치 처리', '약정 조건'])
          await settings.getByRole('checkbox', { name: `${name} 실험 켜기` }).check()
        const effects = target.locator('[data-area="effects"]')
        await expect(effects).toHaveCSS('position', 'sticky')
        await target.evaluate(() => window.scrollTo(0, 900))
        await expect.poll(() => target.evaluate(() => window.scrollY)).toBeGreaterThan(0)
        const [header, area] = await Promise.all([bar(target).boundingBox(), effects.boundingBox()])
        const gap = area!.y - (header!.y + header!.height)
        expect(gap).toBeGreaterThanOrEqual(23)
        expect(gap).toBeLessThanOrEqual(25)
      }
    }
  }
  await visitorContext.close()
})
