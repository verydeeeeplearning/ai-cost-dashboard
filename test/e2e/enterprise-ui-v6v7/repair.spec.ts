import * as currentUi from './current-ui-flows'
import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { click, laborUnknown, decimalGoodput } from './repair-flows'
import {
  investmentServerDraft,
  type InvestmentServerView,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
const root = '/enterprise/synthetic-server/screens',
  output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/repair')}/evidence`
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
async function ready(page: Page, screen: string) {
  await page.goto(`${root}/${screen}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
}
async function evidence(page: Page, name: string, detail: unknown = null) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        mode: 'synthetic / actual local HTTP+PGlite',
        url: page.url(),
        body: await page.locator('main').innerText(),
        detail,
      },
      null,
      2,
    ),
  )
}
test.beforeEach(async ({ request }) => {
  const response = await request.post('/__ui-fixture/control', {
    headers,
    data: {
      permissions: { read: 'allowed', process: 'allowed' },
      failure: false,
      role: 'admin',
      memberStatus: 'active',
    },
  })
  expect(response.status()).toBe(200)
})
test('수리 TC: 900만×6개월·미확인1·0.001·작은 양수·큰 금액·drawer·과거 고정 보존', async ({
  page,
  request,
}) => {
  await ready(page, 'economics')
  await laborUnknown(page)
  await evidence(page, 'repair-tc-labor-training', {
    rate: '9000000',
    quantity: '6',
    months: 6,
    partial: '54000000',
    unknown: 1,
  })
  await expect(page.getByRole('button', { name: '남은 비용 가정 입력', exact: true })).toBeEnabled()
  await decimalGoodput(page)
  await evidence(page, 'repair-tc-small-positive', {
    total: '1',
    goodput: '1000',
    unitCost: '0.001',
  })
  await page.getByLabel('예상 유효 결과').fill('0')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText(
    '해당 없음 · ZERO_VALID_OUTCOMES',
  )
  await expect(page.getByTestId('tc-preview-unit-cost')).not.toContainText('0 KRW')
  await evidence(page, 'repair-tc-zero-denominator', {
    goodput: '0',
    unitCost: 'not_applicable / ZERO_VALID_OUTCOMES',
  })
  await page.getByLabel('예상 유효 결과').fill('1000')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
  await page.getByLabel('월간 API 비용 가정').fill('0')
  await click(page, '비용 가정 원장 개정 저장')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-total')).toContainText('0 KRW')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0 KRW')
  await evidence(page, 'repair-tc-real-zero', {
    total: '0',
    goodput: '1000',
    unitCost: '0 / calculated',
  })
  await page.getByLabel('월간 API 비용 가정').fill('1')
  await click(page, '비용 가정 원장 개정 저장')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
  await click(page, '서버 TC 고정 저장')
  await currentUi.confirmAndReadFixedTca(page, request)
  await expect(
    currentUi.fixedTcaRegion(page).getByRole('button', { name: /^유효 결과당 비용 근거 ·/ }),
  ).toContainText('0.001 KRW')
  const fingerprint = await currentUi.fixedTcaFingerprint(page),
    run = new URL(page.url()).searchParams.get('tcaRun')!
  const drawer = currentUi.fixedTcaRegion(page).getByRole('button', { name: /^총비용 근거 ·/ })
  await drawer.click()
  await expect(page.getByRole('dialog')).toContainText('총비용 고정 근거')
  await page.keyboard.press('Escape')
  await expect(drawer).toBeFocused()
  await page.getByLabel('월간 API 비용 가정').fill('999999999999999')
  await click(page, '비용 가정 원장 개정 저장')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-total')).toContainText('999,999,999,999,999 KRW')
  await page.setViewportSize({ width: 390, height: 844 })
  const width = await page.evaluate(() => ({
    viewport: innerWidth,
    body: document.documentElement.scrollWidth,
  }))
  expect(width.body).toBeLessThanOrEqual(width.viewport)
  const beforeReset = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await click(page, '비용 초안 초기화')
  await click(page, '초기화 취소')
  await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  await click(page, '비용 초안 초기화')
  await click(page, '초안 초기화 확인')
  await click(page, '초안 되돌리기')
  await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  const afterReset = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(afterReset.counts).toEqual(beforeReset.counts)
  await evidence(page, 'repair-tc-reset-cancel-undo', {
    before: beforeReset.counts,
    after: afterReset.counts,
  })
  await expect(page.getByRole('button', { name: '비용 가정 수정', exact: true })).toBeEnabled()
  await page.getByLabel('월간 API 비용 가정').fill('')
  await click(page, '비용 가정 입력')
  await expect(page.getByLabel('월간 API 비용 가정')).toBeFocused()
  await click(page, '초안 되돌리기')
  await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('999999999999999')
  await expect(page.getByRole('button', { name: '비용 가정 수정', exact: true })).toBeEnabled()
  await evidence(page, 'repair-tc-state-actions', {
    empty: '비용 가정 입력',
    partial: '남은 비용 가정 입력',
    complete: '비용 가정 수정',
  })
  const old = await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })
  expect(old.status()).toBe(200)
  const oldView = await old.json()
  expect(oldView.fingerprint).toBe(fingerprint)
  expect(oldView.document.result.total.value.amount).toBe('1')
  await evidence(page, 'repair-tc-large-preserves-old', { width, fingerprint, run })
})
test('수리 실적: 공수·품질 종류별 HTTP 저장·정정·재방문과 합성 계획', async ({ page, request }) => {
  await ready(page, 'actuals')
  await page.getByRole('tab', { name: '실적·경제성', exact: true }).click()
  for (const kind of ['labor', 'quality']) {
    await page.getByRole('combobox', { name: /^실적 종류/ }).selectOption(kind)
    await page.getByLabel('실적 코호트 ID').fill(`${kind}-${randomUUID()}`)
    await click(page, '같은 종류의 실적 예시 불러오기')
    await click(page, '서버 실적 미리보기 저장')
    await click(page, '서버 실적 검증')
    await expect(page.getByRole('region', { name: '서버 실적 import' })).toContainText(
      '검증 오류 0건',
    )
    await click(page, '서버 실적 확정 확인')
    await click(page, '실적 확정 취소')
    await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toHaveCount(0)
    await click(page, '서버 실적 확정 확인')
    await click(page, '실적 확정 저장')
    const saved = page.getByRole('region', { name: '서버 확정 실적', exact: true })
    await expect(saved).toContainText(`자료 종류 ${kind}`)
    const oldRevision = new URL(page.url()).searchParams.get('datasetRevision')!
    const old = await (
      await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
    ).json()
    await page.reload()
    await expect(page.getByRole('combobox', { name: /^실적 종류/ })).toHaveValue(kind)
    await expect(saved).toContainText(oldRevision)
    const text = JSON.parse(await page.getByLabel('실적 JSON 입력').inputValue())
    if (kind === 'labor') text[1].value.quantity = '900'
    else text[0].jointPassedCount = '85'
    await page.getByLabel('실적 JSON 입력').fill(JSON.stringify(text))
    await click(page, '서버 실적 미리보기 저장')
    await click(page, '서버 실적 검증')
    await click(page, '서버 실적 정정 확인')
    await click(page, '실적 확정 저장')
    await expect(saved).toContainText('revision 2')
    const before = await (
      await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
    ).json()
    expect(before.revision).toEqual(old.revision)
    await evidence(page, `repair-${kind}-corrected`, { oldRevision, oldRows: old.revision.records })
  }
  await page.getByLabel('첫 확인일').fill('2026-11-01')
  await page.getByLabel('자료 담당 역할').fill('품질 확인 담당')
  await page.getByLabel('필수 품질 확인 임계값').fill('0.9')
  await page.getByLabel('유효 결과당 최대 비용 임계값').fill('0.001')
  await click(page, '측정 계획 저장')
  await page.reload()
  await expect(page.getByText('저장된 브라우저 측정 계획:', { exact: false })).toContainText(
    '품질 확인 담당',
  )
  const browserPlans = await page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith('enterprise-synthetic-measurement-plan:'))
      .map(([, value]) => JSON.parse(value)),
  )
  expect(browserPlans).toContainEqual({
    firstCheck: '2026-11-01',
    ownerRole: '품질 확인 담당',
    minimumQuality: '0.9',
    maximumUnitCost: '0.001',
    synthetic: true,
  })
  await evidence(page, 'repair-measurement-plan-revisit', {
    planStorage: 'browser only',
    billing: 'unrun: missing strict typed API',
  })
})
test('수리 공유 자원: 300만 60/30 배부·중단·900만→700만 조직 비용', async ({ page, request }) => {
  const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  const created = await request.post(`${base}/services`, {
    headers: { ...headers, Origin: enterpriseUiOrigin(3192), 'Idempotency-Key': randomUUID() },
    data: {
      dataMode: 'demo',
      name: '동일 기간 합성 배부 업무 B',
      purpose: '배부 검증',
      ownerRole: 'operator',
      consumerScope: '합성',
      organizationalUnitId: null,
      effectivePeriod: bootstrap.resourceFields.period,
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const serviceB = await created.json()
  await ready(page, 'resources')
  for (const amount of ['3000000', '2000000', '4000000']) {
    await click(page, '공유 원천 비용 행 추가')
    await page
      .getByLabel(`공유 원천 금액 · ${await page.getByLabel(/공유 원천 금액/).count()}`, {
        exact: true,
      })
      .fill(amount)
  }
  await click(page, '서버 자원 개정 저장')
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await page.getByLabel('배부 업무 B 고정 개정').selectOption(serviceB.revision.id)
  await page.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.6')
  await page.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  await click(page, '공유 비용 배부 개정 저장')
  await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('1800000')
  await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('900000')
  await expect(page.getByText('원천 합계', { exact: false })).toContainText('미배분 300000')
  await click(page, '업무 중단 · B 가정 배부 초안 변경')
  await click(page, '공유 비용 배부 개정 저장')
  await page.getByLabel('원천 범위 · 2').selectOption('direct')
  await page.getByLabel('직접비 제거 가정 · 2', { exact: true }).check()
  await page.getByLabel('제거 가능성 가정 · 2').selectOption('yes')
  await click(page, '공유 원천 유지·배부 변화 미리보기')
  await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
    '9,000,000 KRW',
  )
  await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
    '7,000,000 KRW',
  )
  await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
    '2,000,000 KRW',
  )
  await evidence(page, 'repair-resource-allocation-source-removal')
  await page.reload()
  await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('1800000')
  await expect(
    page
      .getByRole('table', { name: '고정 공유 비용 배부' })
      .getByRole('cell', { name: '0 KRW', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('원천 합계', { exact: false })).toContainText('미배분 1200000')
})

test('수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·현재 재조회·과거 승인 불변', async ({
  page,
  request,
}) => {
  const seed = await (await request.get('/__ui-fixture/repair-portfolio')).json()
  await ready(page, `portfolio?portfolio=${seed.portfolio.identity.id}`)
  await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  await click(page, '서버 조합 미리보기')
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 취소')
  await expect(page.getByTestId('portfolio-fingerprint')).toHaveCount(0)
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 저장 확인')
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click(page, '고정 조합 선택 기록')
  await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  await page.getByLabel('투자 승인 한도 가정').fill('2000')
  await page.getByLabel('투자 승인 이유').fill('합성 완전 비용 1000을 확인한 독립 승인')
  await click(page, '독립 투자 승인 확인')
  await click(page, '투자 승인 취소')
  await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  await click(page, '독립 투자 승인 확인')
  await click(page, '합성 투자 승인 저장')
  await expect(page.getByTestId('investment-authorization')).toContainText('period_cost · 2000 KRW')
  await page.getByLabel('예산 예약 가정 금액').fill('1000')
  await click(page, '승인 한도에서 예산 가정 예약')
  await expect(page.getByTestId('investment-budget-link')).toContainText('reserved')
  await evidence(page, 'repair-selected-authorized-reserved', {
    source: 'same UUID DB actual fixed full_tca synthetic refs',
  })
  await click(page, '예산 예약 해제')
  await expect(page.getByTestId('investment-budget-link')).toContainText('released')
  const portfolioId = seed.portfolio.identity.id,
    authorizationUrl = `${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`,
    budgetUrl = `${base}/portfolios/${portfolioId}/budget-links?dataMode=demo`,
    beforeReload = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await page.reload()
  await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  const authorizationRead = await request.get(authorizationUrl, { headers }),
    budgetRead = await request.get(budgetUrl, { headers })
  expect(authorizationRead.status()).toBe(200)
  expect(budgetRead.status()).toBe(200)
  expect(authorizationRead.headers()['cache-control']).toContain('no-store')
  expect(budgetRead.headers()['cache-control']).toContain('no-store')
  const head = await authorizationRead.json(),
    state = await budgetRead.json()
  expect(state.authorization).toEqual(head)
  expect(head.limit).toEqual({ amount: '2000', currency: 'KRW' })
  expect(state.summary.limitUsed.amount).toBe('0')
  expect(state.summary.remaining.amount).toBe('2000')
  expect(state.links.some((link: { status: string }) => link.status === 'superseded')).toBe(true)
  expect(state.links.some((link: { status: string }) => link.status === 'released')).toBe(true)
  await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  await expect(page.getByTestId('investment-budget-link')).toContainText('released')
  await expect(page.getByTestId('investment-budget-summary')).toContainText('남은 한도 2000 KRW')
  expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
    beforeReload.counts,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  await evidence(page, 'repair-approval-revisit-current-read', {
    head,
    state,
    noCachedFinancialApproval: true,
    readNoWrite: true,
    mobile: { width: 390, height: 844 },
  })
  await page.goto(`${root}/comparison`)
  await page.goBack()
  await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
    beforeReload.counts,
  )
  // 새 편집 개정과 URL에 남은 과거 고정 평가를 승인 대상으로 혼동하지 않는다.
  await page.getByLabel('조합 이름', { exact: true }).fill('새 편집 이름 · 과거 고정 승인 불변')
  const storedChoices = await currentUi.assertStoredPortfolioChoices(page, request, portfolioId)
  expect(storedChoices.choices).toHaveLength(1)
  expect(storedChoices.choices).toEqual(seed.portfolio.revision.choices)
  expect(storedChoices.selectedChoiceIds).toEqual(seed.portfolio.revision.selectedChoiceIds)
  await click(page, '서버 조합 개정 저장')
  await expect(page.getByTestId('investment-revision')).not.toContainText(head.portfolioRevisionId)
  const revisedResponse = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, {
    headers,
  })
  expect(revisedResponse.status()).toBe(200)
  const revised = await revisedResponse.json()
  expect(revised.revision.id).not.toBe(storedChoices.revisionId)
  expect(revised.revision.choices).toEqual(storedChoices.choices)
  expect(revised.revision.selectedChoiceIds).toEqual(storedChoices.selectedChoiceIds)
  await page.reload()
  await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  await page.getByLabel('투자 승인 한도 가정').fill('2000')
  await page
    .getByLabel('투자 승인 이유')
    .fill('새 편집 개정은 아직 고정 평가를 선택하지 않았습니다.')
  await expect(
    page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  ).toBeDisabled()
  expect(await (await request.get(authorizationUrl, { headers })).json()).toEqual(head)
  await evidence(page, 'repair-current-edit-preserves-approval', {
    head,
    pastAuthorizationUnchanged: true,
    staleEvaluationApprovalBlocked: true,
  })
  const removed = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'removed' },
  })
  expect(removed.status()).toBe(200)
  await click(page, '현재 권한으로 승인·예산 다시 조회')
  await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  await expect(page.getByTestId('investment-budget-summary')).toHaveCount(0)
  await expect(
    page.getByRole('region', { name: '현재 투자 승인·예산 상태', exact: true }),
  ).toHaveCount(0)
  expect((await request.get(authorizationUrl, { headers })).status()).toBe(404)
  expect((await request.get(budgetUrl, { headers })).status()).toBe(404)
  expect(
    (
      await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
    ).status(),
  ).toBe(200)
  await click(page, '현재 권한으로 승인·예산 다시 조회')
  await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  await evidence(page, 'repair-current-approval-access-restored', {
    headId: head.id,
    removedDetailsHidden: true,
    currentReadRestored: true,
  })
})

test('수리 P01: A+C+S 1000만·130시간 → B+C+S 1100만·150시간과 선행 명시 포함', async ({
  page,
  request,
}) => {
  await ready(page, 'portfolio')
  await currentUi.completePortfolioChoices(page, request)
  await click(page, '서버 조합 개정 저장')
  await click(page, '서버 조합 미리보기')
  const result = page.getByRole('region', { name: '저장 전 서버 조합 결과', exact: true })
  await expect(result).toContainText('10,000,000 KRW')
  await expect(result).toContainText('130시간')
  await evidence(page, 'repair-p01-ACS', {
    cash: '10000000',
    personHours: '130',
    quality: 'unknown',
    costScope: 'direct_only',
  })
  await page.getByLabel('조합에 포함 · 후보 1', { exact: true }).uncheck()
  await page.getByLabel('조합에 포함 · 후보 2', { exact: true }).check()
  await currentUi.completePortfolioChoices(page, request)
  await click(page, '서버 조합 개정 저장')
  await click(page, '서버 조합 미리보기')
  await expect(result).toContainText('11,000,000 KRW')
  await expect(result).toContainText('150시간')
  await expect(result).toContainText('violated')
  await expect(
    page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  ).toBeDisabled()
  await evidence(page, 'repair-p01-BCS', {
    cash: '11000000',
    personHours: '150',
    approval: 'blocked',
  })
  await page.getByLabel('조합에 포함 · 후보 4', { exact: true }).uncheck()
  const previousRevision = await page.getByTestId('investment-revision').innerText()
  await currentUi.completePortfolioChoices(page, request)
  await click(page, '서버 조합 개정 저장')
  await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  const revision = await page.getByTestId('investment-revision').innerText()
  const portfolioId = new URL(page.url()).searchParams.get('portfolio')!
  const currentResponse = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, {
    headers,
  })
  expect(currentResponse.status()).toBe(200)
  const prerequisiteId = (await currentResponse.json()).revision.choices[3].id
  await click(page, '누락 선행 후보 포함 미리보기')
  await expect(page.getByText('추가될 선행 후보', { exact: false })).toContainText(
    `추가될 선행 후보 ${prerequisiteId}`,
  )
  expect(await page.getByTestId('investment-revision').innerText()).toBe(revision)
  await click(page, '선행 후보 명시적 포함 저장')
  await expect(page.getByLabel('조합에 포함 · 후보 4', { exact: true })).toBeChecked()
  expect(await page.getByTestId('investment-revision').innerText()).not.toBe(revision)
  await evidence(page, 'repair-p01-explicit-dependency-inclusion')
  const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(
    stats.journal.filter(
      (entry: { path: string; status: number }) =>
        entry.path.endsWith('/dependency-inclusions') && entry.status === 201,
    ).length,
  ).toBeGreaterThan(0)
})
test('수리 계약: 해지불가 3개월 가정 잔여 지급·전환 누락 의무·과거 고정 보존', async ({
  page,
  request,
}) => {
  await ready(page, 'contracts')
  const saveContract = async () => {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new RegExp(`^${base}/commercial-contracts(?:/[^/]+/revisions)?$`).test(
          new URL(response.url()).pathname,
        ),
    )
    await click(page, '서버 계약 개정 저장')
    const response = await responsePromise
    expect(response.status(), await response.text()).toBe(201)
    const saved: InvestmentServerView = await response.json()
    if (!('paymentEvents' in saved.revision)) throw new Error('실제 고정 계약 개정이 필요합니다.')
    await expect(page.getByTestId('investment-revision')).toContainText(saved.revision.id)
    return { ...saved, revision: saved.revision }
  }
  await page.getByLabel('계약 종료 시각').fill('2026-12-01T00:00:00Z')
  await page.getByLabel('해지 조건').selectOption('non_cancellable')
  for (const [index, at] of [
    '2026-09-01T00:00:00Z',
    '2026-10-01T00:00:00Z',
    '2026-11-01T00:00:00Z',
  ].entries()) {
    await click(page, '가정 지급 일정 추가')
    await page.getByLabel(`지급 시각 · ${index + 1}`, { exact: true }).fill(at)
    await page.getByLabel(`현금 유출 금액 (음수) · ${index + 1}`, { exact: true }).fill('-1000000')
  }
  const original = await saveContract()
  const oldRevision = original.revision.id,
    id = original.identity.id
  expect(original.revision.paymentEvents).toHaveLength(3)
  const previewTransition = async (
    changeId: string,
    changeRevision: string,
    retainKeep: boolean,
  ) => {
    await page.getByLabel('유지 계약 ID', { exact: true }).fill(id)
    await page.getByLabel('유지 계약 고정 개정', { exact: true }).fill(oldRevision)
    await page.getByLabel('전환 계약 ID', { exact: true }).fill(changeId)
    await page.getByLabel('전환 계약 고정 개정', { exact: true }).fill(changeRevision)
    await page
      .getByLabel('전환 시점 (ISO)', { exact: true })
      .fill(original.revision.effectivePeriod.start)
    await page
      .getByLabel('기존 계약의 고정 지급·의무를 전환 조건에도 포함', { exact: true })
      .setChecked(retainKeep)
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${base}/contract-transition-previews`,
    )
    await click(page, '전환 영향 미리보기')
    const response = await responsePromise
    expect(response.status(), await response.text()).toBe(200)
    const preview = await response.json()
    expect(preview.persisted).toBe(false)
    expect(preview.authorizationCreated).toBe(false)
    expect(preview.inputManifest.keep).toEqual([
      expect.objectContaining({
        entityId: id,
        revisionId: oldRevision,
        payloadHash: original.revision.payloadHash,
      }),
    ])
    expect(preview.inputManifest.change).toContainEqual(
      expect.objectContaining({ entityId: changeId, revisionId: changeRevision }),
    )
    expect(preview.inputManifest.period).toEqual(original.revision.effectivePeriod)
    expect(preview.result.asOf).toBe(original.revision.effectivePeriod.start)
    expect(preview.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    const result = page.getByRole('region', { name: '전환 영향 결과', exact: true })
    await expect(result).toBeVisible()
    await result.locator('summary').filter({ hasText: '고정 계약·계산 근거' }).click()
    await expect(result).toContainText(`계산 지문 ${preview.fingerprint}`)
    return preview
  }
  await previewTransition(id, oldRevision, true)
  await expect(page.getByRole('region', { name: '전환 영향 결과', exact: true })).toContainText(
    '3,000,000 KRW',
  )
  await evidence(page, 'repair-contract-three-months', {
    confidence: 'hypothesis',
    obligation: '3000000',
    customerLegalContract: 'unrun',
  })
  for (let i = 3; i > 0; i--) await click(page, `가정 지급 일정 삭제 · ${i}`)
  const removedPayments = await saveContract()
  await previewTransition(id, removedPayments.revision.id, false)
  const old = await request.get(
    `${base}/commercial-contracts/${id}?dataMode=demo&revisionId=${oldRevision}`,
    { headers },
  )
  expect(old.status()).toBe(200)
  expect((await old.json()).revision).toEqual(original.revision)
  await expect(page.getByRole('region', { name: '전환 영향 결과', exact: true })).toContainText(
    '3,000,000 KRW',
  )
  await evidence(page, 'repair-contract-preserved-missing-obligations', { oldRevision })
  for (const [index, at] of [
    '2026-09-01T00:00:00Z',
    '2026-10-01T00:00:00Z',
    '2026-11-01T00:00:00Z',
  ].entries()) {
    await click(page, '가정 지급 일정 추가')
    await page.getByLabel(`지급 시각 · ${index + 1}`, { exact: true }).fill(at)
    await page.getByLabel(`현금 유출 금액 (음수) · ${index + 1}`, { exact: true }).fill('-700000')
  }
  await click(page, '가정 지급 일정 추가')
  await page.getByLabel('지급 시각 · 4', { exact: true }).fill('2026-09-01T00:00:00Z')
  await page.getByLabel('현금 유출 금액 (음수) · 4', { exact: true }).fill('-1000000')
  const previousRevision = await page.getByTestId('investment-revision').innerText()
  await saveContract()
  await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  const candidateResponse = await request.get(`${base}/commercial-contracts/${id}?dataMode=demo`, {
    headers,
  })
  expect(candidateResponse.status()).toBe(200)
  const candidate = (await candidateResponse.json()) as InvestmentServerView
  const newContractResponse = await request.post(`${base}/commercial-contracts`, {
    headers: { ...headers, Origin: enterpriseUiOrigin(3192), 'Idempotency-Key': randomUUID() },
    data: { dataMode: 'demo', fields: investmentServerDraft(candidate) },
  })
  expect(newContractResponse.status(), await newContractResponse.text()).toBe(201)
  const newContract = await newContractResponse.json()
  expect(newContract.revision.paymentEvents).toHaveLength(4)
  await previewTransition(newContract.identity.id, newContract.revision.id, true)
  await expect(page.getByRole('region', { name: '전환 영향 결과', exact: true })).toContainText(
    '6,100,000 KRW',
  )
  await evidence(page, 'repair-contract-original-cash-oracle', {
    keep: '3000000',
    newPayments: '2100000',
    switchCost: '1000000',
    switch: '6100000',
    confidence: 'hypothesis',
  })
})
