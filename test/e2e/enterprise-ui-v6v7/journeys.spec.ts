import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import type { OperatingServerView } from '@/infrastructure/api-client/enterprise-operations-api-client'
const headers = { Authorization: 'Bearer synthetic-session' }
const org = '00000000-0000-4000-8000-000000000201'
const base = `/api/organizations/${org}/enterprise`
const root = '/enterprise/synthetic-server/screens'
const output = 'output/enterprise-ui-v6v7/final/evidence'
async function control(request: APIRequestContext, data: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status()).toBe(200)
}
async function stats(request: APIRequestContext) {
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  return r.json()
}
async function click(page: Page, name: string) {
  const b = page.getByRole('button', { name, exact: true })
  await expect(b).toBeEnabled()
  await b.click()
}
async function ready(page: Page, screen: string, query = '') {
  await page.goto(`${root}/${screen}${query}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
}
async function evidence(
  page: Page,
  request: APIRequestContext,
  name: string,
  details: unknown = null,
) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
        mode: 'synthetic',
        url: page.url(),
        body: await page.locator('body').innerText(),
        controls: await page.locator('input,select,button').evaluateAll((els) =>
          els.map((el) => ({
            tag: el.tagName,
            label: el.getAttribute('aria-label'),
            text: el.textContent,
            value:
              el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
          })),
        ),
        stats: await stats(request),
        details,
      },
      null,
      2,
    ),
  )
}
async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  await mkdir(output, { recursive: true })
  await writeFile(
    `${output}/${name}-assertion.json`,
    JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  )
  expect.soft(pass, `${id}: ${name}`).toBe(true)
}
test.afterEach(async ({ request }) => {
  await control(request, {
    role: 'admin',
    memberStatus: 'active',
    permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
    failure: false,
  })
})

test('J02 정확 공수 260/3→−80시간과 J13 수요·J14 계획 저장의 actual HTTP 참조', async ({
  page,
  request,
}) => {
  await ready(page, 'operations')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  const recordId = new URL(page.url()).searchParams.get('model')!
  const read = async (revisionId?: string): Promise<OperatingServerView> => {
    const r = await request.get(
      `${base}/operating-models/${recordId}?dataMode=demo${revisionId ? `&revisionId=${revisionId}` : ''}`,
      { headers },
    )
    expect(r.status()).toBe(200)
    return r.json()
  }
  const q70 = await read()
  await evidence(page, request, 'J02-q70', { q70, oracleHours: '260/3' })
  await page.getByLabel('수용 비율').fill('0.6')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  const q60 = await read()
  expect(q60.revision.parentRevisionId).toBe(q70.revision.id)
  expect((await read(q70.revision.id)).revision).toEqual(q70.revision)
  await evidence(page, request, 'J02-q60', {
    q60,
    oracleHours: '-80',
    oldRead: await read(q70.revision.id),
  })
  await page.getByLabel('수용 비율').fill('0.7')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  await click(page, '고정 운영 개정 민감도 미리보기')
  await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  await page.getByLabel('수요 한도').fill('18000')
  await click(page, '수요 정책 개정 저장')
  await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  const demandId = new URL(page.url()).searchParams.get('demand')!,
    r = await request.get(`${base}/demand-policies/${demandId}?dataMode=demo`, { headers })
  expect(r.status()).toBe(200)
  await evidence(page, request, 'EE-UX13-demand', { demand: await r.json() })
  await click(page, '재투입 계획 저장')
  await click(page, '재투입 계획 사건 저장')
  await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  const planId = new URL(page.url()).searchParams.get('redeployment')!,
    plan = await request.get(`${base}/redeployment-plans/${planId}?dataMode=demo`, { headers })
  expect(plan.status()).toBe(200)
  await evidence(page, request, 'EE-UX14-plan', { plan: await plan.json() })
  await page.getByLabel('재투입 계획 분').fill('5201')
  await click(page, '재투입 계획 사건 저장')
  await expect(page.locator('p[role=alert]')).toBeVisible()
  await expect(page.getByLabel('재투입 계획 분')).toHaveValue('5201')
  await evidence(page, request, 'EE-UX14-overallocation')
  // 현재 UI는 overflowDisposition=queued, stage=planned만 편집한다. 나머지 원래 oracle은 미통과다.
  await fact(
    page,
    'EE-UX-13',
    'demand-rejection-fallback-controls',
    (await page.getByLabel('초과 처리 방식').count()) > 0,
    { queuedObserved: true, editableOverflow: false },
  )
  await fact(
    page,
    'EE-UX-14',
    'redeployment-role-stage-controls',
    (await page.getByLabel('재투입 단계').count()) > 0 &&
      (await page.getByLabel('대상 업무').count()) > 0,
    { plannedObserved: true, allocationRejected: true },
  )
})

test('J01/J03/J04/J05/J06 원래 여정에 필요한 실제 조작 포트의 재현', async ({ page, request }) => {
  await ready(page, 'comparison')
  await click(page, '서버 대안 평가 미리보기')
  await expect(
    page.getByRole('button', { name: '서버 대안 평가 고정 저장', exact: true }),
  ).toBeEnabled()
  await evidence(page, request, 'J01-preview')
  await fact(
    page,
    'EE-UX-06',
    'amount-source-drawer',
    (await page.getByRole('button', { name: /금액 근거|원천 비용 상세/ }).count()) > 0,
    { tableDetails: await page.getByRole('table').allTextContents() },
  )
  await fact(
    page,
    'EE-UX-01',
    'organization-period-context',
    await page
      .getByRole('banner')
      .innerText()
      .then((t) => t.includes(org)),
    { header: await page.getByRole('banner').innerText() },
  )
  const cashOptions = await page.getByLabel('금액 기준').locator('option').allTextContents()
  await fact(page, 'EE-UX-04', 'cash-period-switch', cashOptions.length > 1, { cashOptions })
  await ready(page, 'resources')
  await click(page, '서버 자원 개정 저장')
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await evidence(page, request, 'J03-resource')
  await fact(
    page,
    'J03',
    'shared-allocation-stop-controls',
    (await page.getByLabel('배부 비율').count()) > 0 &&
      (await page.getByRole('button', { name: /업무 중단/ }).count()) > 0,
    {
      oracle: {
        source: 3000000,
        a: 1800000,
        b: 900000,
        unallocated: 300000,
        organization: 9000000,
        afterStop: 7000000,
        avoidable: 2000000,
      },
    },
  )
  await ready(page, 'contracts')
  await click(page, '서버 계약 개정 저장')
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await evidence(page, request, 'J04-contract')
  await fact(
    page,
    'EE-UX-08',
    'contract-transition-date',
    (await page.getByLabel('전환 시점').count()) > 0,
    {
      oracle: { keep: 3000000, immediateSwitch: 6100000 },
      fields: await page.locator('input,select').count(),
    },
  )
  await ready(page, 'portfolio')
  await click(page, '서버 조합 개정 저장')
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await click(page, '서버 조합 미리보기')
  await expect(page.getByRole('button', { name: '서버 조합 고정 저장', exact: true })).toBeEnabled()
  await evidence(page, request, 'J05-portfolio-preview')
  await fact(
    page,
    'EE-UX-07',
    'portfolio-choice-dependency-controls',
    (await page.getByLabel('선택 안건').count()) > 0,
    {
      oracle: { ACS: { cash: 10000000, hours: 130 }, BCS: { cash: 11000000, hours: 150 } },
      currentSelectedControls: await page.getByRole('checkbox').count(),
    },
  )
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 취소')
  await expect(page.getByRole('dialog')).toBeHidden()
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 저장 확인')
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click(page, '고정 조합 선택 기록')
  await expect(page.getByTestId('portfolio-selection')).toContainText('승인·예산 연결 전')
  await evidence(page, request, 'J06-selection')
  await fact(
    page,
    'J06',
    'independent-approval-controls',
    (await page.getByRole('button', { name: /투자 승인/ }).count()) > 0 &&
      (await page.getByRole('button', { name: /예산 승인/ }).count()) > 0,
    { selection: await page.getByTestId('portfolio-selection').innerText() },
  )
})

test('J07 일부 결과 실적 정정은 새 개정·경제 평가를 만들고 과거 결과를 보존한다', async ({
  page,
  request,
}) => {
  await ready(page, 'actuals')
  const initial = await stats(request),
    rows = JSON.parse(initial.bootstrap.measurement.sourceText)
  const cohort = 'v7-' + randomUUID()
  await page.getByLabel('실적 코호트 ID').fill(cohort)
  const upload = async (status: string) => {
    rows[0].sourceRecordKey = 'v7-' + randomUUID()
    rows[0].outcomeId = rows[0].sourceRecordKey
    rows[0].status = status
    await page.getByLabel('합성 실적 파일').setInputFiles({
      name: `${status}.json`,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(rows)),
    })
    await expect(page.getByText(`선택 파일: ${status}.json`, { exact: false })).toBeVisible()
    await click(page, '서버 실적 미리보기 저장')
    await click(page, '서버 실적 검증')
  }
  await upload('accepted')
  await click(page, '서버 실적 확정 확인')
  await click(page, '실적 확정 취소')
  expect((await stats(request)).counts.datasets).toBe(initial.counts.datasets)
  await click(page, '서버 실적 확정 확인')
  await page
    .getByRole('button', { name: '실적 확정 저장', exact: true })
    .evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
    })
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toBeVisible()
  const revision = new URL(page.url()).searchParams.get('datasetRevision')!,
    readDataset = () =>
      request.get(`${base}/measurement-datasets/${revision}?dataMode=demo`, { headers })
  const oldDataset = await (await readDataset()).json()
  await click(page, '서버 경제성 고정 평가')
  await expect(page.getByRole('region', { name: '서버 고정 경제성', exact: true })).toBeVisible()
  const economicId = new URL(page.url()).searchParams.get('economicRun')!,
    oldEconomic = await (
      await request.get(`${base}/economic-evaluations/${economicId}?dataMode=demo`, { headers })
    ).json()
  await evidence(page, request, 'J07-first', {
    oldDataset,
    oldEconomic,
    partialInput: 'outcome only; billing/labor absent',
  })
  await upload('rejected')
  await click(page, '서버 실적 정정 확인')
  await click(page, '실적 확정 저장')
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    'generation 2',
  )
  expect((await (await readDataset()).json()).revision).toEqual(oldDataset.revision)
  expect(
    await (
      await request.get(`${base}/economic-evaluations/${economicId}?dataMode=demo`, { headers })
    ).json(),
  ).toEqual(oldEconomic)
  await click(page, '서버 경제성 고정 평가')
  await expect(page.getByRole('region', { name: '서버 고정 경제성', exact: true })).toBeVisible()
  const nextId = new URL(page.url()).searchParams.get('economicRun')!
  expect(nextId).not.toBe(economicId)
  await page.reload()
  await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
    'generation 2',
  )
  await evidence(page, request, 'J07-corrected', {
    oldEconomicId: economicId,
    newEconomicId: nextId,
    oldRevision: revision,
  })
  await fact(
    page,
    'J07',
    'billing-labor-quality-import-controls',
    (await page.getByLabel('실적 종류').count()) > 0,
    {
      outcomeCorrectionPassed: true,
      measurementKind: initial.bootstrap.measurement.fields.measurementKind,
    },
  )
})

test('J09 상품 수요·요금·한도·미확인 비용과 예상 매출의 actual 고정 개정', async ({
  page,
  request,
}) => {
  await ready(page, 'product')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  await click(page, '서버 상품 조건 미리보기')
  await expect(page.getByTestId('commercial-preview')).toContainText('미산정')
  await evidence(page, request, 'J09-partial')
  await page.getByLabel('완료당 가격 가정').fill('1100')
  await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  await click(page, '서버 상품 조건 미리보기')
  await expect(page.getByTestId('commercial-preview')).toContainText('예상 매출 18700000 KRW')
  await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  await expect(page.getByTestId('commercial-preview')).toContainText('실제 매출 아님')
  await page.reload()
  await expect(page.getByLabel('완료당 가격 가정')).toHaveValue('1100')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  await click(page, '서버 상품 조건 미리보기')
  await evidence(page, request, 'J09-calculated')
  await fact(
    page,
    'J09',
    'product-support-incremental-quality-controls',
    (await page.getByLabel('지원 비용').count()) > 0 &&
      (await page.getByLabel('증분 원가').count()) > 0 &&
      (await page.getByLabel('품질 비율').count()) > 0,
    {
      partialAndExpectedPassed: true,
      missing: ['supportCost', 'incrementalCost', 'qualityRate editor'],
    },
  )
})

test('J10 현재 권리·타 조직·실패·철회와 회색조 제한 상태를 실제 read로 확인한다', async ({
  page,
  request,
}) => {
  const initial = await stats(request)
  await ready(page, 'economics', `?tcaRun=${initial.initialRunId}`)
  await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  const fp = await page.getByTestId('tca-fingerprint').innerText()
  await control(request, { state: 'withdrawn' })
  await click(page, '현재 권한으로 TC 다시 조회')
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText('withdrawn')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  await evidence(page, request, 'J10-withdrawn')
  await control(request, { permissions: { read: 'denied', process: 'denied' } })
  await click(page, '현재 권한으로 TC 다시 조회')
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    '현재 접근 제한',
  )
  await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).toHaveCount(0)
  await page.evaluate(() => {
    document.documentElement.style.filter = 'grayscale(1)'
  })
  await evidence(page, request, 'J10-restricted')
  const other = await request.get(
    `${base.replace(org, '00000000-0000-4000-8000-000000000999')}/tca-evaluations/${initial.initialRunId}?dataMode=demo`,
    { headers },
  )
  expect(other.status()).toBe(404)
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed' },
    failure: true,
  })
  await page.getByLabel('TC 검토 이름').fill('v7-valid-draft')
  await click(page, '서버 TC 미리보기')
  await expect(page.locator('p[role=alert]')).toContainText('503')
  await expect(page.getByLabel('TC 검토 이름')).toHaveValue('v7-valid-draft')
  await evidence(page, request, 'J10-failure', { otherOrgStatus: other.status() })
  await control(request, { failure: false })
  await page.getByLabel('저장 TC 실행 ID').fill(initial.initialRunId)
  await click(page, '서버 TC 실행 조회')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  await evidence(page, request, 'J10-restored')
})
