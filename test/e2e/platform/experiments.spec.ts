import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  stringField,
} from './platform-test-helpers'

test('저장한 개정본의 실험을 복제하면, 원본 개정과 입력은 유지한다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '실험 저장 시험',
    defaultCurrency: 'USD',
  })
  const projectId = stringField(project.body, 'id')
  const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '실험 원본',
    input: PARITY_SCENARIOS[0]![1],
  })
  const revisionId = stringField(record(saved.body).revision, 'id'),
    scenarioId = stringField(record(saved.body).scenario, 'id')
  const original = (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`))
    .body
  await page.goto(`/experiments?rev=${revisionId}`)
  await page
    .getByRole('checkbox', { name: /컨텍스트/ })
    .first()
    .click()
  const directory = resolve('captures/phase2b-6-4')
  await mkdir(directory, { recursive: true })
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
    await page.screenshot({ path: resolve(directory, `experiments-${width}x${height}.png`) })
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.getByRole('button', { name: '실험 시나리오로 저장' }).click()
  await page.getByRole('textbox', { name: '실험 시나리오 이름' }).fill('컨텍스트 복제안')
  await page.getByRole('button', { name: '실험 저장' }).click()
  await expect(page.getByRole('heading', { name: '컨텍스트 복제안' })).toBeVisible()
  expect(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)).body,
  ).toEqual(original)
  expect((await platformRequest(page, 'GET', `/api/scenarios/${scenarioId}`)).body).toMatchObject({
    latestRevision: { id: revisionId },
  })
  expect(
    (await platformRequest(page, 'GET', `/api/projects/${projectId}/scenarios`)).body,
  ).toMatchObject({
    items: expect.arrayContaining([
      expect.objectContaining({
        name: '컨텍스트 복제안',
        forkedFrom: { purpose: 'experiment', scenarioId, revisionId },
      }),
    ]),
  })
})
