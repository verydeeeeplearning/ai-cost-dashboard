import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { laborUnknown, decimalGoodput } from './repair-flows'
import { mkdir, writeFile } from 'node:fs/promises'
const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/evidence`,
  root = '/enterprise/synthetic-server/screens',
  headers = { Authorization: 'Bearer synthetic-session' },
  org = '00000000-0000-4000-8000-000000000201'
async function evidence(page: Page, name: string, details: unknown = null) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        url: page.url(),
        mode: 'synthetic browser / customer connection on hold',
        body: await page.locator('body').innerText(),
        buttons: await page.getByRole('button').allTextContents(),
        labels: await page.locator('label').allTextContents(),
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
async function ready(page: Page, screen: string) {
  await page.goto(`${root}/${screen}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
}
async function control(request: APIRequestContext, data: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status()).toBe(200)
}
test.afterEach(async ({ request }) => {
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
    role: 'admin',
    memberStatus: 'active',
    failure: false,
  })
})

test('V6 미입수 비용·작은 양수·Goodput·근거 상세의 원래 접근 조작 oracle', async ({ page }) => {
  await ready(page, 'economics')
  await laborUnknown(page)
  await evidence(page, 'V6-cost-input-controls')
  await fact(
    page,
    'UX01',
    'labor-only-training-unknown',
    (await page.getByLabel('인력 비용 가정', { exact: true }).count()) > 0 &&
      (await page.getByLabel('교육비 가정', { exact: true }).count()) > 0,
    {
      oracle: { labor: 9000000, training: 'unknown', partial: 54000000, unknownCount: 1 },
      actualLabels: await page.locator('label').allTextContents(),
    },
  )
  await decimalGoodput(page)
  await fact(
    page,
    'UX03',
    'small-positive-outcome-controls',
    (await page.getByLabel('예상 유효 결과').count()) > 0,
    {
      expectedUnits: '0.001',
      positiveUnitCost: '0 < KRW < 1',
      largeAmount: '999999999999999',
      actualLabels: await page.locator('label').allTextContents(),
    },
  )
  await fact(
    page,
    'UX07',
    'evidence-focus-drawer',
    (await page.getByRole('button', { name: /근거 상세|근거 확인/ }).count()) > 0,
    { actualButtons: await page.getByRole('button').allTextContents() },
  )
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await evidence(page, `V6-context-${width}`)
  }
  await fact(
    page,
    'UX08',
    'monthly-goodput-numerator',
    (await page.getByText(/Goodput.*월.*TCA|월.*TCA.*Goodput/).count()) > 0,
    { actualBody: await page.locator('main').innerText() },
  )
})

test('EE-UX02 기존 일곱 URL과 UX11 고객 보류 화면은 demo 금액을 자동 주입하지 않는다', async ({
  page,
}) => {
  for (const route of [
    '/workloads',
    '/models',
    '/hardware',
    '/mix',
    '/experiments',
    '/crossover',
    '/report',
  ]) {
    const response = await page.goto(route)
    expect(response?.status()).toBe(200)
    await expect(page.locator('main')).toBeVisible()
    expect(await page.locator('body').innerText()).toContain('ACP Token Supply Chain Optimizer')
    expect(await page.getByRole('dialog').filter({ hasText: '업무 연결 필수' }).count()).toBe(0)
    await evidence(page, `legacy-${route.slice(1)}`, { status: response?.status() })
  }
  for (const route of [
    `/enterprise/${org}`,
    `/enterprise/${org}/services/00000000-0000-4000-8000-000000000501/commercial`,
  ]) {
    const response = await page.goto(route)
    expect(response?.status()).toBe(200)
    await expect(
      page.getByRole('heading', { name: '고객 자료 연결 보류', level: 1, exact: true }),
    ).toBeVisible()
    const body = await page.locator('body').innerText()
    expect(body).not.toContain('10000000')
    expect(body).not.toContain('54500000')
    expect(body).not.toContain('18700000')
    expect(body).toContain('고객 값을 합성 값으로 대신 채우지 않습니다')
    await evidence(page, route.endsWith('commercial') ? 'normal-commercial' : 'normal-customer', {
      syntheticAmountInjected: false,
      customerConnectionOnHold: true,
    })
  }
})

test('V6 UX12 새 탭 재방문 복원·C10 내부 자료 없는 측정 계획·UX14 충돌 복구 원래 oracle', async ({
  page,
  request,
}) => {
  await ready(page, 'actuals')
  await expect(page.getByRole('tab', { name: 'TC 고정', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'TC 고정', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeVisible()
  await evidence(page, 'tab-selected-TC')
  await page.reload()
  await expect(page.getByRole('tab', { name: 'TC 고정', exact: true })).toBeVisible()
  const restored =
    (await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).count()) > 0
  await fact(page, 'UX12', 'view-tab-reload-restoration', restored, {
    selectedBefore: 'TC 고정',
    afterReload: await page.getByRole('button').allTextContents(),
  })
  await evidence(page, 'tab-reloaded')
  await page.getByRole('tab', { name: '실적·경제성', exact: true }).click()
  await fact(
    page,
    'C10',
    'missing-input-measurement-plan',
    (await page.getByRole('button', { name: /측정 계획.*저장/ }).count()) > 0,
    {
      actualButtons: await page.getByRole('button').allTextContents(),
      oracle: '내부 자료 미확보에서도 J1 공개자료 4화면·고정과 J8 측정 계획·임계값',
    },
  )
  await ready(page, 'operations')
  await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  const recordId = new URL(page.url()).searchParams.get('model')!,
    base = `/api/organizations/${org}/enterprise/operating-models/${recordId}`
  const current = await (await request.get(`${base}?dataMode=demo`, { headers })).json()
  const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  const updated = await request.post(`${base}/revisions`, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192),
      'Idempotency-Key': 'v6-conflict-' + Date.now(),
    },
    data: {
      dataMode: 'demo',
      fields: {
        ...bootstrap.operatingFields,
        kind: undefined,
        assisted: { ...bootstrap.operatingFields.assisted, acceptedFraction: '0.65' },
      },
      expectedRevisionId: current.revision.id,
      expectedGeneration: current.identity.generation,
    },
  })
  expect(updated.status(), await updated.text()).toBe(201)
  await page.getByLabel('수용 비율').fill('0.62')
  await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  await expect(page.locator('p[role=alert]')).toHaveText(
    '다른 변경이 있습니다. 표시 결과를 초기화했습니다. 최신 내용을 다시 조회하고 남은 입력과 비교하세요.',
  )
  await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  await evidence(page, 'state-conflict', {
    staleRevision: current.revision.id,
    newRevision: await updated.json(),
  })
  await fact(
    page,
    'UX14',
    'conflict-specific-recovery',
    (await page.getByRole('button', { name: /최신 개정과 비교|내 초안으로 새 개정/ }).count()) > 0,
    {
      error: await page.locator('p[role=alert]').innerText(),
      draftPreserved: true,
      buttons: await page.getByRole('button').allTextContents(),
    },
  )
  await page.getByRole('button', { name: '현재 권한으로 운영 다시 조회', exact: true }).click()
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  await evidence(page, 'state-conflict-restored')
})

test('C10 지원 시연 계획 재방문과 EE-UX09 상품 favorable/adverse/unknown 같은 엔진', async ({
  page,
}) => {
  await page.goto('/enterprise/demo/services/support/actuals')
  await expect(page.getByLabel('첫 확인일')).toBeVisible()
  await page.getByLabel('첫 확인일').fill('2026-11-01')
  await page.getByLabel('자료 담당 역할').fill('검증 담당')
  const planPanel = page.getByRole('region', { name: '실적 측정 계획', exact: true })
  await planPanel.getByRole('button', { name: '측정 계획 저장', exact: true }).click()
  await expect(planPanel.getByText('저장된 측정 계획:', { exact: false })).toContainText(
    '2026-11-01',
  )
  await page.reload()
  await expect(planPanel.getByText('저장된 측정 계획:', { exact: false })).toContainText(
    '검증 담당',
  )
  await evidence(page, 'C10-demo-plan', {
    storage: 'synthetic browser persistence, server/customer planning unrun',
  })
  await ready(page, 'product')
  await page.getByLabel('완료당 가격 가정').fill('1100')
  await page.getByLabel('상품 원가 가정').fill('20000000')
  await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  await evidence(page, 'EE-UX09-adverse')
  await page.getByLabel('상품 원가 가정').fill('2000000')
  await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 16700000')
  await evidence(page, 'EE-UX09-favorable')
  await page.getByLabel('합성 범위의 완전 원가 가정 확인').uncheck()
  await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  await expect(page.getByTestId('commercial-preview')).toContainText('미산정')
  await evidence(page, 'EE-UX09-unknown')
})
