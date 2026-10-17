import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  signOut,
  stringField,
} from './platform-test-helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(90_000)
let organizationId: string, projectId: string, scenarioId: string, revisionId: string

test('편집자가 프로젝트와 기본 시나리오를 만들고, 개정 이력과 저장 보고서를 연다', async ({
  page,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  organizationId = await firstOrganizationId(page)
  const invite = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    { email: process.env.PLATFORM_TEST_EDITOR_EMAIL, roles: ['editor'] },
  )
  expect(invite.status).toBe(201)
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  const accepted = await platformRequest(
    page,
    'POST',
    `/api/invitations/${stringField(invite.body, 'id')}/accept`,
    {},
  )
  expect(accepted.status).toBe(200)
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )
  await page.goto('/projects')
  await page.getByRole('button', { name: '새 프로젝트' }).click()
  await page.getByRole('textbox', { name: '프로젝트 이름' }).fill('플랫폼 시험 프로젝트')
  await page.getByRole('button', { name: '프로젝트 만들기' }).click()
  await expect(page.getByRole('heading', { name: '플랫폼 시험 프로젝트' })).toBeVisible()
  projectId = new URL(page.url()).pathname.split('/')[2]!
  await page.getByRole('button', { name: '새 시나리오' }).click()
  await page.getByRole('textbox', { name: '시나리오 이름' }).fill('플랫폼 기본안')
  await page.getByRole('button', { name: '시나리오 만들기' }).click()
  await expect(page).toHaveURL(/\?rev=/)
  revisionId = new URL(page.url()).searchParams.get('rev')!
  const revision = await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)
  scenarioId = stringField(revision.body, 'scenarioId')
  await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
  await expect(page.getByRole('table', { name: '개정 이력' })).toBeVisible()
  await page.getByRole('tab', { name: '계산 기록' }).click()
  await page.getByRole('link', { name: '저장한 보고서 보기' }).click()
  await expect(page.getByText(/저장한 결과로 만든 보고서다/)).toBeVisible()
  await expect(page.getByRole('button', { name: /근거/ })).toHaveCount(0)
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '프로젝트', exact: true })
    .click()
  await expect(page).toHaveURL((url) => url.pathname === '/projects' && url.search === '')
  await expect(page.getByRole('heading', { name: '프로젝트', exact: true })).toBeVisible()
})

test('조회자는 새 프로젝트 버튼 대신 권한 안내를 본다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const invite = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    { email: process.env.PLATFORM_TEST_VIEWER_EMAIL, roles: ['viewer'] },
  )
  expect(invite.status).toBe(201)
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  expect(
    (
      await platformRequest(
        page,
        'POST',
        `/api/invitations/${stringField(invite.body, 'id')}/accept`,
        {},
      )
    ).status,
  ).toBe(200)
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )
  await page.goto('/projects')
  await expect(page.getByText('새 프로젝트를 만들려면, 편집자 역할이 필요하다.')).toBeVisible()
  await expect(page.getByRole('button', { name: '새 프로젝트' })).toHaveCount(0)
})

test('편집자의 복제는 원본 개정 이력을 유지하고, 복제안의 개정 1을 만든다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
  await page.getByRole('button', { name: '복제', exact: true }).click()
  await page.getByRole('textbox', { name: '복제 시나리오 이름' }).fill('플랫폼 복제안')
  await page.getByRole('button', { name: '복제하기' }).click()
  await expect(page.getByRole('heading', { name: '플랫폼 복제안' })).toBeVisible()
  await expect(page.getByRole('button', { name: '개정 1 선택' })).toBeVisible()
  const original = await platformRequest(page, 'GET', `/api/scenarios/${scenarioId}/revisions`)
  expect(record(original.body).items).toEqual([
    expect.objectContaining({ id: revisionId, number: 1 }),
  ])
})

test('프로젝트·시나리오·메모의 script 문자열은 실행하지 않고, 텍스트로 표시한다', async ({
  page,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  const script = '<script>window.platformXss=1</script>'
  const p = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: script,
    defaultCurrency: 'USD',
  })
  const id = stringField(p.body, 'id')
  const source = await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)
  const s = await platformRequest(page, 'POST', `/api/projects/${id}/scenarios`, {
    name: script,
    input: record(source.body).input,
    note: script,
  })
  const savedScenarioId = stringField(record(s.body).scenario, 'id')
  await page.goto(`/projects/${id}/scenarios/${savedScenarioId}`)
  await expect(page.getByRole('heading', { name: script, exact: true })).toBeVisible()
  await expect(
    page.getByRole('table', { name: '개정 이력' }).getByText(script, { exact: true }),
  ).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { platformXss?: number }).platformXss),
  ).toBeUndefined()
})

test('새 화면 4개는 해상도 5개에서 문서 가로 넘침 없이 표시된다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )
  const source = await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)
  const runs = record(source.body).runs as { id: string }[]
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2b-5-7')
  await mkdir(directory, { recursive: true })
  const routes = [
    { name: 'projects', path: '/projects', ready: '프로젝트' },
    { name: 'project', path: `/projects/${projectId}`, ready: '시나리오' },
    {
      name: 'scenario',
      path: `/projects/${projectId}/scenarios/${scenarioId}`,
      ready: '개정 이력',
    },
    { name: 'stored-report', path: `/calculations/${runs[0]!.id}/report`, ready: '기간별 비용' },
  ]
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    for (const route of routes) {
      await page.goto(route.path)
      if (route.path.includes('/calculations/'))
        await page.getByRole('button', { name: '전체 보고서 보기', exact: true }).click()
      await expect(page.getByRole('table', { name: route.ready, exact: true })).toBeVisible()
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await page.screenshot({ path: resolve(directory, `${route.name}-${width}x${height}.png`) })
    }
  }
})
