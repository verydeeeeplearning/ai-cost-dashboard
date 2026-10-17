import { expect, type APIRequestContext, type Page } from '@playwright/test'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { DecisionCaseListDto } from '@/application/enterprise/dtos/decision-commands'
import type { DecisionEvaluationOptionsDto } from '@/application/enterprise/dtos/decision-evaluation-options'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'

const headers = { Authorization: 'Bearer synthetic-session' }
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
export const fixedTcaRegion = (page: Page) =>
  page.getByRole('region', { name: '저장 TC 고정 근거 추적', exact: true })
export const fixedTcaReference = (page: Page) =>
  fixedTcaRegion(page)
    .locator('p')
    .filter({ hasText: /^고정 실행 / })
    .first()
export async function fixedTcaFingerprint(page: Page) {
  const text = await fixedTcaReference(page).innerText()
  const fingerprint = text.match(/고정 지문 ([a-f0-9]{64})/)?.[1]
  expect(fingerprint, text).toMatch(/^[a-f0-9]{64}$/)
  return fingerprint!
}
export async function revealWorkspaceContext(page: Page) {
  const summary = page.getByRole('banner').locator('summary').filter({ hasText: '자료 근거' })
  await expect(summary).toHaveCount(1)
  if (!(await summary.evaluate((element) => element.parentElement?.hasAttribute('open'))))
    await summary.click()
}
export async function readFixedTca(page: Page, request: APIRequestContext, runId?: string) {
  const id = runId ?? new URL(page.url()).searchParams.get('tcaRun')
  expect(id).toMatch(/^[a-f0-9-]{36}$/)
  const response = await request.get(`${base}/tca-evaluations/${id}?dataMode=demo`, { headers })
  expect(response.status(), await response.text()).toBe(200)
  const fixed = (await response.json()) as TcaEvaluationView
  expect(fixed.runId).toBe(id)
  expect(fixed.fingerprint).toMatch(/^[a-f0-9]{64}$/)
  await page.getByLabel('근거 조회 TC 실행 ID', { exact: true }).fill(id!)
  const read = fixedTcaRegion(page).getByRole('button', {
    name: '현재 권한으로 고정 TC 근거 조회',
    exact: true,
  })
  await expect(read).toBeEnabled()
  await read.click()
  await expect(fixedTcaReference(page)).toContainText(
    `고정 실행 ${id} · 고정 지문 ${fixed.fingerprint}`,
  )
  return fixed
}

/** 실제 저장 응답의 실행을 URL에 반영한 뒤 같은 고정 근거를 명시적으로 읽습니다. */
export async function confirmAndReadFixedTca(
  page: Page,
  request: APIRequestContext,
  confirm: () => Promise<unknown> = () =>
    page.getByRole('button', { name: '고정 저장 확인', exact: true }).click(),
) {
  const storedResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `${base}/tca-evaluations`,
  )
  await confirm()
  const response = await storedResponse
  expect(response.status(), await response.text()).toBe(201)
  const saved = await response.json()
  expect(saved.id).toMatch(/^[a-f0-9-]{36}$/)
  expect(saved.document.fingerprint).toMatch(/^[a-f0-9]{64}$/)
  await expect.poll(() => new URL(page.url()).searchParams.get('tcaRun')).toBe(saved.id)
  const fixed = await readFixedTca(page, request, saved.id)
  expect(fixed.fingerprint).toBe(saved.document.fingerprint)
  return fixed
}

/** bootstrap의 네 고정 참조를 실제 조회 목록과 대조한 뒤 선택합니다. */
export async function completePortfolioChoices(page: Page, request: APIRequestContext) {
  const bootstrapResponse = await request.get('/__ui-fixture/bootstrap', { headers })
  expect(bootstrapResponse.status()).toBe(200)
  const bootstrap = (await bootstrapResponse.json()) as ServerWorkspaceBootstrap
  const cases: DecisionCaseListDto['items'][number][] = []
  let cursor: string | null = null
  do {
    const query = new URLSearchParams({ dataMode: 'demo', limit: '99' })
    if (cursor) query.set('cursor', cursor)
    const response = await request.get(`${base}/decision-cases?${query}`, { headers })
    expect(response.status(), await response.text()).toBe(200)
    const list = (await response.json()) as DecisionCaseListDto
    cases.push(...list.items)
    cursor = list.nextCursor
  } while (cursor)
  for (const [index, choice] of bootstrap.portfolioFields.choices.entries()) {
    const owner = cases.find((item) => item.revision.id === choice.caseRevisionId)
    expect(owner, `후보 ${index + 1}: ${choice.caseRevisionId}`).toBeDefined()
    const response = await request.get(
      `${base}/decision-cases/${owner!.decisionCase.id}/evaluation-options?${new URLSearchParams({ dataMode: 'demo', caseRevisionId: choice.caseRevisionId })}`,
      { headers },
    )
    expect(response.status(), await response.text()).toBe(200)
    const options = (await response.json()) as DecisionEvaluationOptionsDto
    const fixed = options.items.find((row) => row.evaluationRunId === choice.evaluationRunId)
    expect(fixed?.evaluationFingerprint).toBe(choice.evaluationFingerprint)
    expect(
      fixed?.alternatives.some((row) => row.alternativeRevisionId === choice.alternativeRevisionId),
    ).toBe(true)
    const caseSelect = page.getByLabel(`안건 선택 · 후보 ${index + 1}`, { exact: true })
    const evaluation = page.getByLabel(`고정 평가 선택 · 후보 ${index + 1}`, { exact: true })
    const alternative = page.getByLabel(`대안 선택 · 후보 ${index + 1}`, { exact: true })
    if (
      (await caseSelect.inputValue()) === owner!.decisionCase.id &&
      (await evaluation.inputValue()) === choice.evaluationRunId &&
      (await alternative.inputValue()) === choice.alternativeRevisionId
    )
      continue
    await caseSelect.selectOption(owner!.decisionCase.id)
    await expect(evaluation.locator(`option[value="${choice.evaluationRunId}"]`)).toHaveCount(1)
    await evaluation.selectOption(choice.evaluationRunId)
    await alternative.selectOption(choice.alternativeRevisionId)
  }
}

/** 저장 조합의 현재 참조를 확인하며 bootstrap 후보를 선택하거나 덮지 않습니다. */
export async function assertStoredPortfolioChoices(
  page: Page,
  request: APIRequestContext,
  portfolioId: string,
) {
  const response = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, { headers })
  expect(response.status(), await response.text()).toBe(200)
  const stored = (await response.json()) as InvestmentServerView
  expect(stored.identity.id).toBe(portfolioId)
  if (!('choices' in stored.revision)) throw new Error('현재 저장 투자 조합이 필요합니다.')
  await expect(page.getByLabel(/^대안 선택 · 후보 \d+$/, { exact: true })).toHaveCount(
    stored.revision.choices.length,
  )
  for (const [index, choice] of stored.revision.choices.entries()) {
    const evaluation = page.getByLabel(`고정 평가 선택 · 후보 ${index + 1}`, { exact: true })
    const alternative = page.getByLabel(`대안 선택 · 후보 ${index + 1}`, { exact: true })
    await expect(evaluation).toHaveValue(choice.evaluationRunId)
    await expect(alternative).toHaveValue(choice.alternativeRevisionId)
    await expect(page.getByLabel(`조합에 포함 · 후보 ${index + 1}`, { exact: true })).toBeChecked({
      checked: stored.revision.selectedChoiceIds.includes(choice.id),
    })
    const fieldset = page.locator('fieldset').filter({ has: evaluation })
    const summary = fieldset.locator('summary').filter({ hasText: '연결한 고정 근거' })
    if (!(await summary.evaluate((element) => element.parentElement?.hasAttribute('open'))))
      await summary.click()
    const references = summary.locator('..')
    for (const value of [
      choice.caseRevisionId,
      choice.alternativeRevisionId,
      choice.evaluationRunId,
      choice.evaluationFingerprint,
    ])
      await expect(references).toContainText(value)
  }
  return {
    revisionId: stored.revision.id,
    choices: stored.revision.choices,
    selectedChoiceIds: stored.revision.selectedChoiceIds,
  }
}
