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
import { PARITY_SCENARIOS } from '../../support/scenarios'

test.setTimeout(180_000)
test('편집자가 발급한 링크를 익명으로 열고 프로젝트에 복사한 뒤, 관리자가 폐기한다', async ({
  page,
  browser,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '공개 링크 시험',
    defaultCurrency: 'USD',
  })
  const projectId = stringField(project.body, 'id')
  const members = record(
    (await platformRequest(page, 'GET', `/api/organizations/${organizationId}/members`)).body,
  ).items as { user: { email: string } }[]
  let invitationId: string | null = null
  if (!members.some((member) => member.user.email === process.env.PLATFORM_TEST_EDITOR_EMAIL)) {
    const invitation = await platformRequest(
      page,
      'POST',
      `/api/organizations/${organizationId}/invitations`,
      { email: process.env.PLATFORM_TEST_EDITOR_EMAIL, roles: ['editor'] },
    )
    invitationId = stringField(invitation.body, 'id')
  }
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  if (invitationId)
    expect(
      (await platformRequest(page, 'POST', `/api/invitations/${invitationId}/accept`, {})).status,
    ).toBe(200)
  const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '공개 검토안',
    input: PARITY_SCENARIOS[0]![1],
  })
  expect(saved.status).toBe(201)
  const scenarioId = stringField(record(saved.body).scenario, 'id')
  await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
  await page.getByRole('tab', { name: '공개 링크', exact: true }).click()
  await page.getByRole('button', { name: '공개 링크 발급' }).click()
  await page.getByRole('checkbox', { name: '공개 범위를 확인했다' }).check()
  await page.getByRole('button', { name: '발급하기' }).click()
  const address = await page.getByRole('textbox', { name: '공개 링크 주소' }).inputValue()
  const token = new URL(address).hash.slice('#link='.length)
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  const anonymous = await browser.newContext({ baseURL: new URL(address).origin }),
    publicPage = await anonymous.newPage(),
    requests: string[] = []
  publicPage.on('request', (request) => requests.push(request.url()))
  await publicPage.goto(address)
  await expect(publicPage.getByRole('heading', { name: '공개 검토안', exact: true })).toBeVisible()
  await expect(publicPage.getByRole('table', { name: '기간별 비용' })).toBeVisible()
  await publicPage.evaluate(() => {
    window.location.hash = '#link=malformed'
  })
  await expect(publicPage.getByRole('alert').filter({ hasText: '링크를 열 수 없다' })).toBeVisible()
  await expect(publicPage.getByRole('heading', { name: '공개 검토안', exact: true })).toHaveCount(0)
  await publicPage.evaluate((value) => {
    window.location.hash = `#link=${value}`
  }, token)
  await expect(publicPage.getByRole('heading', { name: '공개 검토안', exact: true })).toBeVisible()
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2b-7-3')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    await publicPage.setViewportSize({ width: width!, height: height! })
    expect(
      await publicPage.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      ),
    ).toBeLessThanOrEqual(0)
    await publicPage.screenshot({ path: resolve(directory, `shared-${width}x${height}.png`) })
  }
  expect(requests.some((url) => url.includes(token))).toBe(false)
  const shared = await publicPage.request.get('/api/shared-revision', {
    headers: { 'X-Share-Token': token },
  })
  expect(shared.status()).toBe(200)
  for (const key of ['organizationId', 'projectId', 'createdBy'])
    expect(await shared.json()).not.toHaveProperty(key)
  await page.goto(address)
  await page.getByRole('button', { name: '내 프로젝트로 복사' }).click()
  await page.getByRole('combobox', { name: '대상 프로젝트' }).selectOption(projectId)
  await page.getByRole('textbox', { name: '시나리오 이름' }).fill('공개 링크 복사안')
  await page.getByRole('button', { name: '복사하기' }).click()
  await expect(page.getByRole('heading', { name: '공개 링크 복사안' })).toBeVisible()
  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  await page.evaluate(
    (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
    organizationId,
  )
  await page.goto('/settings/organization')
  await page.getByRole('tab', { name: '공개 링크', exact: true }).click()
  await page.getByRole('button', { name: '폐기', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '공개 링크 폐기' })
    .getByRole('button', { name: '폐기', exact: true })
    .click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await publicPage.reload()
  await expect(publicPage.getByRole('alert').filter({ hasText: '링크를 열 수 없다' })).toHaveText(
    /링크를 열 수 없다/,
  )
  await anonymous.close()
})
