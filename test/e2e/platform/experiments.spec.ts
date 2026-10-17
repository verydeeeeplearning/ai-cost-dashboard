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
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import { readFile } from 'node:fs/promises'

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

test('수요 편집을 먼저 저장한 뒤 개선안을 채택하고 같은 실행의 보고·파일·승인 금액을 확인한다', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const project = await platformRequest(page, 'POST', '/api/projects', {
    organizationId,
    name: '개선 채택 시험',
    defaultCurrency: 'USD',
  })
  const projectId = stringField(project.body, 'id')
  const seeded = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
    name: '개선 원본',
    input: PARITY_SCENARIOS[0]![1],
  })
  const revisionId = stringField(record(seeded.body).revision, 'id')
  const scenarioId = stringField(record(seeded.body).scenario, 'id')
  const original = (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`))
    .body
  await page.goto(`/mix?rev=${revisionId}`)
  await page.getByLabel('1년차 직원 수', { exact: true }).fill('7000')
  const navigation = page.getByRole('navigation', { name: '화면' })
  await navigation.getByText('분석 도구', { exact: true }).click()
  await navigation.getByRole('link', { name: '비용 절감 실험', exact: true }).click()
  const card = page.getByRole('region', { name: '컨텍스트 조정', exact: true })
  await card.getByRole('checkbox', { name: '컨텍스트 조정 실험 켜기' }).check()
  await card.getByRole('textbox', { name: '입력 토큰 감소율(%)' }).fill('20')
  const adopt = page.getByRole('button', { name: '수정 내용 저장 후 개선안 채택', exact: true })
  await expect(adopt).toBeEnabled()
  await adopt.click()
  const dialog = page.getByRole('dialog', { name: '개선안 채택' })
  await dialog.getByRole('textbox', { name: '비교안 이름', exact: true }).fill('채택한 문맥안')
  const response = page.waitForResponse(
    (value) =>
      value.url().endsWith('/api/optimization-experiments') && value.request().method() === 'POST',
  )
  await dialog.getByRole('button', { name: '개선안 채택', exact: true }).click()
  const saved = record(await (await response).json())
  const runId = stringField(saved.run, 'id')
  const adoptedRevisionId = stringField(saved.revision, 'id')
  await expect(page.getByRole('heading', { name: '채택한 문맥안', exact: true })).toBeVisible()
  expect(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${revisionId}`)).body,
  ).toEqual(original)
  const originalScenario = record(
    (await platformRequest(page, 'GET', `/api/scenarios/${scenarioId}`)).body,
  )
  expect(record(originalScenario.latestRevision).number).toBe(2)
  const edited = record(
    (
      await platformRequest(
        page,
        'GET',
        `/api/scenario-revisions/${stringField(originalScenario.latestRevision, 'id')}`,
      )
    ).body,
  )
  const adopted = record(
    (await platformRequest(page, 'GET', `/api/scenario-revisions/${adoptedRevisionId}`)).body,
  )
  expect(record(adopted.input).periods).toEqual(record(edited.input).periods)
  expect(record(adopted.input).baselineSelection).toEqual(record(edited.input).baselineSelection)
  const report = record(
    (await platformRequest(page, 'GET', `/api/calculations/${runId}/report`)).body,
  )
  const document = report.resultDocument as ResultDocumentDto
  expect(document.version).toBe(2)
  expect(document.scenario.adoptedImprovements?.contextReduction?.reduction).toBe('0.2')
  expect(
    (await platformRequest(page, 'GET', `/api/calculations/${runId}/export?format=json`)).body,
  ).toEqual(document)
  await page.goto(`/calculations/${runId}/report`)
  await page.getByRole('button', { name: '이 실행으로 예산 승인', exact: true }).click()
  const approvalDialog = page.getByRole('dialog', { name: '승인 예산으로 승인' })
  await expect(approvalDialog).toContainText(runId)
  await approvalDialog.getByRole('textbox', { name: '사유' }).fill('같은 채택 실행 검토')
  const approved = page.waitForResponse(
    (value) =>
      value.url().endsWith(`/api/projects/${projectId}/budget-baselines`) &&
      value.request().method() === 'POST',
  )
  await approvalDialog.getByRole('button', { name: '승인하기', exact: true }).click()
  const approvedResponse = await approved
  expect(approvedResponse.status()).toBe(201)
  const baseline = record(record(await approvedResponse.json()).baseline)
  expect(record(baseline.snapshot).cumulative).toEqual(document.selected.cumulative.amount)
  await expect(
    page.getByRole('link', { name: '이 예산의 실적 확인', exact: true }),
  ).toHaveAttribute(
    'href',
    `/projects/${projectId}/actuals?baselineId=${stringField(baseline, 'id')}`,
  )
  await page.getByRole('button', { name: '전체 보고서 보기', exact: true }).click()
  await expect(page.getByRole('heading', { name: '채택한 개선 규칙' })).toBeVisible()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('link', { name: 'CSV 내려받기', exact: true }).click()
  const csv = await downloaded
  const content = await readFile((await csv.path())!, 'utf8')
  expect(content).toContain(
    `,${document.selected.cumulative.amount},${document.selected.cumulative.currency},`,
  )
  await page.getByRole('link', { name: '이 예산의 실적 확인', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '승인 예산', exact: true })).toHaveValue(
    stringField(baseline, 'id'),
  )
  await expect(page.getByRole('combobox', { name: '기간 날짜', exact: true })).toBeDisabled()
  await expect(
    page.getByText(
      '1년차·2년차 같은 예산 기간은 실제 날짜가 아니다. 기간마다 실적과 비교할 시작일과 종료일을 지정한다. 종료일은 포함하지 않는다.',
    ),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: '실적 요약' })).toHaveCount(0)
  expect(new URL(page.url()).searchParams.get('baselineId')).toBe(stringField(baseline, 'id'))
})
