import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { CUSTOMER_PREPARATION_STORAGE_KEY } from '@/infrastructure/persistence/browser-customer-review-preparation-repository'
test('J08 준비 계약만 실행: 빈 식별자·미입수·부분 mock 브라우저 기록 · 취소/반복/모바일 재방문 · 서버 복제 미실행', async ({
  page,
  request,
}) => {
  const headers = { Authorization: 'Bearer synthetic-session' }
  const stats = async () =>
    (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  const before = await stats()
  const apiWrites: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/') && r.method() === 'POST') apiWrites.push(r.url())
  })
  const url = '/enterprise/synthetic-server/prepare-customer-review'
  await page.goto(url)
  const stored = async () =>
    page.evaluate((key) => {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : null
    }, CUSTOMER_PREPARATION_STORAGE_KEY)
  const prepare = page.getByRole('button', { name: '새 빈 검토 입력서 준비 확인', exact: true })
  await expect(prepare).toBeEnabled()
  expect(await stored()).toBeNull()
  await prepare.click()
  await page.getByRole('button', { name: '입력서 기록 취소', exact: true }).click()
  expect(await stored()).toBeNull()
  await prepare.click()
  await page
    .getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
      button.click()
    })
  const prepared = page.getByTestId('customer-review-prepared')
  await expect(prepared).toContainText('connection_deferred')
  await expect(prepared).toContainText('audit_only')
  await expect(prepared).toContainText('관측 0개 · 공개 참조 0개')
  const first = await stored()
  expect(first.generation).toBe(1)
  expect(first.records).toHaveLength(1)
  const original = first.records[0].preparation
  expect(original.id).not.toBe(original.revisionId)
  expect(original.derivedFrom).toEqual({
    fixtureRevisionId: 'DEMO-OPS-MONTH-r1',
    relationship: 'audit_only',
  })
  expect(original.internalValues).toEqual({})
  expect(original.observations).toEqual([])
  expect(original.publicReferences).toEqual([])
  expect(original.syntheticDependency).toBe(false)
  expect(
    original.requirements.every(
      (x: { status: string; fixed: unknown }) => x.status === 'missing' && x.fixed === null,
    ),
  ).toBe(true)
  await page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }).fill('12000')
  await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  await page.getByRole('button', { name: '입력서 기록 취소', exact: true }).click()
  expect(await stored()).toEqual(first)
  await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  await page
    .getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
  await expect(page.getByTestId('customer-review-mock-scope')).toContainText(
    'acceptedOutcomes=12000 · synthetic_fixture',
  )
  const saved = await stored()
  expect(saved.generation).toBe(2)
  expect(saved.records[0]).toEqual(first.records[0])
  expect(saved.records[1].preparation).toEqual(original)
  expect(saved.records[1].mockInputs).toEqual([
    {
      field: 'acceptedOutcomes',
      value: '12000',
      sourceKind: 'synthetic_fixture',
      status: 'mock_draft',
    },
  ])
  expect(saved.records[1].syntheticDependency).toBe(true)
  expect(saved.records[1].execution).toBe('browser_preparation_only')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(prepared).toContainText(original.id)
  await expect(
    page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }),
  ).toHaveValue('12000')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: '서버 업무 요약으로 돌아가기', exact: true }).click()
  await expect(page).toHaveURL(/screens\/overview$/)
  await page.goBack()
  await expect(prepared).toContainText(original.id)
  expect(await stored()).toEqual(saved)
  expect(await stats()).toEqual(before)
  expect(apiWrites).toEqual([])
  const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/customer-preparation`
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/prepared-mobile.png`, fullPage: true })
  await writeFile(
    `${output}/proof.json`,
    JSON.stringify(
      {
        scope:
          'actual browser + application prepare + browser-only immutable mock drafts; no server clone, customer data, observations, approval or payment',
        originalOracle: 'J08 server clone remains UNRUN/blocked',
        before,
        after: await stats(),
        saved,
        apiWrites,
        cancelNoWrite: true,
        repeatedClickSingleRecord: true,
        mobileReloadBackRestored: true,
        serverClone: 'UNRUN: no persisted clone API at received common checkpoint',
        customer: 'connection_deferred',
      },
      null,
      2,
    ),
  )
})
