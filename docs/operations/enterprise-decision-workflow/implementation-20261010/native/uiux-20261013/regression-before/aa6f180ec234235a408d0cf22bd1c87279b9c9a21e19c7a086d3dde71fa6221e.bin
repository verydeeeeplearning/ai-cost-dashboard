import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { Decimal } from '@/domain/value-objects/decimal'
const headers = { Authorization: 'Bearer synthetic-session' },
  root = '/enterprise/synthetic-server/screens',
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
test('J06 같은 USD 고정 원본: 두 독립 승인→명시적 canonical 기간 매핑→예약→연결→재방문·CAS·권한', async ({
  page,
  request,
}) => {
  const seed = await (await request.get('/__ui-fixture/budget-link-journey')).json(),
    source = await (await request.get('/__ui-fixture/legacy-seed')).json(),
    b = await (await request.get('/__ui-fixture/bootstrap')).json()
  const stats = async () =>
    (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  const click = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeEnabled()
    await button.click()
  }
  const portfolioId = seed.portfolio.identity.id
  await page.goto(`${root}/portfolio?portfolio=${portfolioId}`)
  await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  await click('서버 조합 미리보기')
  await click('서버 조합 고정 저장')
  await click('조합 고정 저장 확인')
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click('고정 조합 선택 기록')
  await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  expect(
    await (
      await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, {
        headers,
      })
    ).json(),
  ).toBeNull()
  const beforeBaseline = await stats()
  await page.getByLabel('예산 승인 원래 계산 run ID', { exact: true }).fill(source.sourceRunId)
  await page
    .getByLabel('예산 승인 이유', { exact: true })
    .fill('J06 원래 USD 계산의 독립 예산 승인')
  await click('독립 예산 승인 확인')
  await click('예산 승인 취소')
  expect(await stats()).toEqual(beforeBaseline)
  await click('독립 예산 승인 확인')
  await page
    .getByRole('button', { name: '합성 예산 승인 저장', exact: true })
    .evaluate((x: HTMLButtonElement) => {
      x.click()
      x.click()
    })
  await expect(page.getByTestId('project-budget-baseline')).toBeVisible()
  const baselineList = await (
      await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
    ).json(),
    baseline = baselineList.current
  expect(baseline.status).toBe('approved')
  expect(baseline.run.id).toBe(source.sourceRunId)
  expect(baseline.snapshot.calculationCurrency).toBe('USD')
  expect((await stats()).baselines).toBe(beforeBaseline.baselines + 1)
  expect(
    await (
      await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, {
        headers,
      })
    ).json(),
  ).toBeNull()
  await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  await page.getByLabel('투자 승인 한도 가정').fill('2000000')
  await page.getByLabel('투자 승인 이유').fill('J06 합성 USD 독립 투자 한도 · 고객 지급 아님')
  await click('독립 투자 승인 확인')
  await click('투자 승인 취소')
  expect((await stats()).baselines).toBe(beforeBaseline.baselines + 1)
  await click('독립 투자 승인 확인')
  await click('합성 투자 승인 저장')
  await expect(page.getByTestId('investment-authorization')).toContainText('2000000 USD')
  const approval = await (
    await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, { headers })
  ).json()
  const mappingPanel = page.getByRole('region', {
    name: '독립 예산 원본의 기간·비용 매핑 작성',
    exact: true,
  })
  await click('현재 독립 예산 원본 다시 조회')
  await click('조회한 독립 기준선으로 매핑 초안 준비')
  const selected = baseline.snapshot.periods[0]
  await mappingPanel.getByRole('checkbox').first().check()
  await mappingPanel
    .getByLabel('기간 매핑 해석', { exact: true })
    .fill('원래 첫 USD 예산 기간을 명시적 투자 검토 기간으로 해석한 합성 가정')
  await mappingPanel
    .getByLabel('기간 해석 고정 근거 개정', { exact: true })
    .fill(seed.mappingEvidence.revisionId)
  await mappingPanel
    .getByLabel('기간 해석 적용 범위 개정', { exact: true })
    .fill(seed.mappingEvidence.applicabilityRevisionId)
  const beforeMapping = await stats()
  await click('새 기간 매핑 저장 확인')
  await click('기간 매핑 저장 취소')
  expect(await stats()).toEqual(beforeMapping)
  await click('새 기간 매핑 저장 확인')
  await page
    .getByRole('button', { name: '새 고정 기간 매핑 저장', exact: true })
    .evaluate((x: HTMLButtonElement) => {
      x.click()
      x.click()
      x.click()
    })
  await expect(page.getByTestId('baseline-mapping-created')).toContainText(
    '독립 예산 승인 변경 false · 투자 승인 생성 false',
  )
  const mappingId = await page
      .getByLabel('기간·비용 기준 매핑 고정 개정', { exact: true })
      .inputValue(),
    mapping = await (
      await request.get(`${base}/baseline-mapping-revisions/${mappingId}?dataMode=demo`, {
        headers,
      })
    ).json()
  expect(mapping.baselineId).toBe(baseline.id)
  expect(mapping.selectedPeriodIds).toEqual([selected.periodId])
  expect(mapping.evidence[0].revisionId).toBe(seed.mappingEvidence.revisionId)
  expect((await stats()).audit).toBe(beforeMapping.audit + 1)
  expect((await stats()).baselines).toBe(beforeMapping.baselines)
  expect(
    await (
      await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, {
        headers,
      })
    ).json(),
  ).toEqual(approval)
  await page.getByLabel('예산 예약 가정 금액').fill(selected.amount)
  await click('승인 한도에서 예산 가정 예약')
  await expect(page.getByTestId('investment-budget-link')).toContainText('reserved')
  const reservedState = await (
      await request.get(`${base}/portfolios/${portfolioId}/budget-links?dataMode=demo`, { headers })
    ).json(),
    reserved = reservedState.links.find((x: { status: string }) => x.status === 'reserved')
  expect(reserved.amount).toEqual({ amount: selected.amount, currency: 'USD' })
  await page
    .getByRole('button', { name: '예산 기준선 독립 연결', exact: true })
    .evaluate((x: HTMLButtonElement) => {
      x.click()
      x.click()
    })
  await expect(page.getByTestId('investment-budget-link')).toContainText('linked')
  const read = await request.get(`${base}/portfolios/${portfolioId}/budget-links?dataMode=demo`, {
    headers,
  })
  expect(read.status()).toBe(200)
  expect(read.headers()['cache-control']).toContain('no-store')
  const linkedState = await read.json(),
    linked = linkedState.links.find((x: { status: string }) => x.status === 'linked')
  expect(linkedState.authorization).toEqual(approval)
  expect(linked.baselineMappingRevisionId).toBe(mapping.id)
  expect(linked.mappingRevision).toEqual(mapping)
  expect(linked.baseline.id).toBe(baseline.id)
  expect(linked.amount).toEqual(reserved.amount)
  expect(linkedState.summary.limitUsed).toEqual(reserved.amount)
  expect(linkedState.summary.cashPaid).toEqual({ amount: '0', currency: 'USD' })
  expect(linkedState.summary.remaining.amount).toBe(
    Decimal.parse('2000000').minus(Decimal.parse(selected.amount)).toString(),
  )
  expect(linkedState.links.find((x: { id: string }) => x.id === reserved.id).status).toBe(
    'superseded',
  )
  const stale = await request.post(`${base}/portfolios/${portfolioId}/budget-links`, {
    headers: { ...headers, Origin: enterpriseUiOrigin(3192), 'Idempotency-Key': randomUUID() },
    data: {
      dataMode: 'demo',
      command: 'release',
      expectedAuthorizationId: approval.id,
      allocationId: linked.allocationId,
      expectedCurrentLinkId: reserved.id,
    },
  })
  expect(stale.status()).toBe(409)
  const beforeRevisit = await stats()
  await page.reload()
  await expect(page.getByTestId('investment-budget-link')).toContainText(linked.id)
  await expect(page.getByTestId('investment-baseline-mapping')).toContainText(mapping.payloadHash)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goto(`${root}/reviews`)
  await page.goBack()
  await expect(page.getByTestId('investment-authorization')).toContainText(approval.id)
  await expect(page.getByTestId('investment-budget-link')).toContainText(linked.id)
  expect(await stats()).toEqual(beforeRevisit)
  const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/budget-link-journey`
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/linked-mobile.png`, fullPage: true })
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  await click('현재 권한으로 승인·예산 다시 조회')
  await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  await expect(page.getByTestId('investment-budget-summary')).toHaveCount(0)
  expect(
    (
      await request.get(`${base}/portfolios/${portfolioId}/budget-links?dataMode=demo`, { headers })
    ).status(),
  ).toBe(404)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  await click('현재 권한으로 승인·예산 다시 조회')
  await expect(page.getByTestId('investment-budget-link')).toContainText(linked.id)
  await writeFile(
    `${output}/proof.json`,
    JSON.stringify(
      {
        scope:
          'synthetic actor; actual Next page + production TCP factory/UoW/migrated PGlite; actualNext API wrapper UNRUN in this test',
        originalOracle:
          'J06 two independent approvals/current rights/CAS/amount paths/stale approval',
        source,
        canonicalMappingEvidence: seed.mappingEvidence,
        baseline,
        approval,
        mapping,
        reservedState,
        linkedState,
        staleStatus: stale.status(),
        cancelNoWrite: true,
        repeatedMappingOneAudit: true,
        mobileRevisitReadNoWrite: true,
        deniedHiddenAndRestored: true,
        customer: 'deferred',
      },
      null,
      2,
    ),
  )
})
