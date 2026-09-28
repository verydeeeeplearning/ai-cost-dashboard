import { expect, test } from '@playwright/test'
import { firstOrganizationId, platformRequest, signIn, stringField } from './platform-test-helpers'
import { PARITY_SCENARIOS } from '../../support/scenarios'

test('브라우저의 옛 입력과 현재 입력을 가져오고, 가져온 항목만 삭제한다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '브라우저 가져오기 시험',
    defaultCurrency: 'USD',
  })
  const projectId = stringField(project.body, 'id'),
    input = PARITY_SCENARIOS[0]![1],
    { workloadSetId, ...legacy } = input
  void workloadSetId
  await page.evaluate(
    ({ old, current }) => {
      for (const [id, name, scenario] of [
        ['old', '브라우저 옛 입력', old],
        ['new', '브라우저 현재 입력', current],
        ['bad', '손상', {}],
      ])
        localStorage.setItem(
          `ai-cost-dashboard:scenario:${id}`,
          JSON.stringify({ id, name, savedAt: '2026-09-28T00:00:00Z', scenario }),
        )
    },
    {
      old: { ...legacy, schemaVersion: 1 },
      current: { ...input, periods: input.periods.map((p) => ({ ...p, employees: '11000' })) },
    },
  )
  await page.goto(`/projects/${projectId}`)
  await page.getByRole('button', { name: '브라우저 시나리오 가져오기' }).click()
  await expect(page.getByText('읽을 수 없는 브라우저 항목 1개는 제외한다.')).toBeVisible()
  await page.getByRole('checkbox', { name: '가져온 항목을 브라우저 목록에서 삭제' }).check()
  await page.getByRole('button', { name: '선택 항목 가져오기' }).click()
  await expect(page.getByText('만듦 2개 · 중복 0개 · 잘못된 항목 0개')).toBeVisible()
  expect(
    await page.evaluate(() =>
      ['old', 'new'].every(
        (id) => localStorage.getItem(`ai-cost-dashboard:scenario:${id}`) === null,
      ),
    ),
  ).toBe(true)
  expect(
    await page.evaluate(() => localStorage.getItem('ai-cost-dashboard:scenario:bad') !== null),
  ).toBe(true)
})
