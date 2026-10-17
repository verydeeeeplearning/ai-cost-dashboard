import {
  test,
  expect,
  chromium,
  type Page,
  type APIRequestContext,
  type Response,
} from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { z } from 'zod'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'

const origin = 'http://localhost:3201',
  auth = { Authorization: 'Bearer synthetic-session' }
const output = resolve(
  'output/playwright',
  process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ?? 'invalid',
  'token-supply-chain-ui',
)
const uuid = z.uuid(),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const bootstrapSchema = z.object({
  origin: z.literal(origin),
  scope: z.object({ organizationId: uuid, dataMode: z.literal('demo') }),
  requestAt: z.iso.datetime(),
  syntheticAuth: z.literal(true),
  customerIntegration: z.literal(false),
  publicReference: z.object({
    snapshotId: z.string(),
    snapshotHash: hash,
    priceStatus: z.literal('unavailable'),
    reasonCode: z.literal('PRICE_EFFECTIVE_DATE_UNKNOWN'),
    publishedReleaseId: z.null(),
  }),
  cases: z
    .array(
      z.object({
        name: z.string(),
        serviceId: uuid,
        caseId: uuid,
        caseRevisionId: uuid,
        alternativeRevisionId: uuid,
        scenarioId: uuid,
        jobId: uuid,
        supplyChainEvaluationId: uuid,
        supplyChainFingerprint: hash,
        decisionRecordId: uuid,
        selectedAt: z.iso.datetime(),
        executionPlanId: uuid,
        appliedAt: z.iso.datetime(),
        observationEvidenceRevisionId: uuid,
        workspacePath: z.string(),
        followupPath: z.string(),
      }),
    )
    .length(3),
})
type Bootstrap = z.infer<typeof bootstrapSchema>
type Case = Bootstrap['cases'][number]
async function bootstrap(request: APIRequestContext) {
  const response = await request.get('/__fixture/bootstrap', { headers: auth })
  expect(response.status()).toBe(200)
  return bootstrapSchema.parse(await response.json())
}
async function actual(response: Response, status: number) {
  expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack-synthetic-auth')
  expect(response.status(), await response.text()).toBe(status)
  expect(response.headers()['content-type']).toContain('application/json')
  expect(response.headers()['cache-control']).toContain('no-store')
}
async function witness(request: APIRequestContext) {
  const response = await request.get('/__fixture/witness', { headers: auth })
  expect(response.status()).toBe(200)
  return response.json()
}
async function proof(name: string, value: unknown) {
  await mkdir(output, { recursive: true })
  await writeFile(
    resolve(output, name + '.json'),
    JSON.stringify(
      {
        scope:
          'actual Next + registered synthetic actor; real Clerk/customer integration unverified',
        value,
      },
      null,
      2,
    ),
    { flag: 'wx' },
  )
}
function workspace(value: Case, fixed = true) {
  return (
    value.workspacePath +
    '?' +
    new URLSearchParams({
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      ...(fixed
        ? {
            evaluationRunId: value.supplyChainEvaluationId,
            fingerprint: value.supplyChainFingerprint,
          }
        : {}),
    })
  )
}
function followup(value: Case) {
  return (
    value.followupPath +
    '?' +
    new URLSearchParams({
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      decisionRecordId: value.decisionRecordId,
      supplyChainEvaluationId: value.supplyChainEvaluationId,
      supplyChainFingerprint: value.supplyChainFingerprint,
      alternativeRevisionId: value.alternativeRevisionId,
      observationEvidenceRevisionId: value.observationEvidenceRevisionId,
    })
  )
}
async function reflow(page: Page) {
  const result = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }))
  expect(result.document).toBeLessThanOrEqual(result.viewport + 1)
  expect(result.body).toBeLessThanOrEqual(result.viewport + 1)
  return result
}
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await mkdir(output, { recursive: true })
})

test('D02 새 분석·검토 고정→D03 고정 핀→D04 기존 실제 적용 핀을 세 업무에서 분리합니다', async ({
  page,
  request,
}) => {
  const b = await bootstrap(request),
    rows = []
  for (const value of b.cases) {
    const started = Date.now()
    await page.goto(workspace(value, false))
    const compare = page.getByRole('button', { name: '현재 자료로 공급망 비교', exact: true })
    await expect(compare).toBeVisible({ timeout: 120000 })
    const enqueue = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith(`/${value.caseId}/supply-chain-analyses`),
      { timeout: 120000 },
    )
    await compare.click()
    const queued = await enqueue
    await actual(queued, 202)
    const job: DecisionAnalysisJobView = await queued.json()
    expect(job.input.analysisKind).toBe('supply_chain_comparison')
    if (job.input.analysisKind !== 'supply_chain_comparison')
      throw new Error('새 공급망 분석 계약이 필요합니다.')
    expect(job.input.scenarioIds).toContain(value.scenarioId)
    expect(job.input.scenarioSelection).toBe('automatic')
    expect(queued.request().postDataJSON()).not.toHaveProperty('scenarioIds')
    await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
    const freeze = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/evaluations/workflow/supply-chain'),
      { timeout: 120000 },
    )
    await page
      .getByTestId('supply-chain-comparison')
      .getByRole('button', { name: '검토안 고정', exact: true })
      .click()
    const fixed = await freeze
    await actual(fixed, 201)
    const saved: StoredSupplyChainEvaluation = await fixed.json()
    expect(saved.caseRevisionId).toBe(value.caseRevisionId)
    expect(saved.document.inputManifest.input.scenarioIds).toContain(value.scenarioId)
    expect(saved.document.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    await expect(
      page.getByRole('link', { name: '이 고정 공급망 문서로 결정 검토', exact: true }),
    ).toBeVisible()
    await page.getByRole('link', { name: '이 고정 공급망 문서로 결정 검토', exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('evaluationRunId')).toBe(saved.id)
    await expect
      .poll(() => new URL(page.url()).searchParams.get('fingerprint'))
      .toBe(saved.document.fingerprint)
    for (const name of [
      '결정 전에 확인할 정보',
      '현금 지출과 기간 원가',
      '연결된 투자 선택·승인·예산',
    ])
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(
      page.getByRole('table', { name: '공급망 고정 대안과 원가 근거', exact: true }),
    ).toBeVisible()
    const observation = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname ===
          `/api/organizations/${b.scope.organizationId}/enterprise/views/decision-cases/${value.caseId}/follow-up`,
      { timeout: 120000 },
    )
    await page.goto(followup(value))
    const read = await observation
    await actual(read, 200)
    const view: DecisionFollowupView = await read.json()
    expect(view.selection.id).toBe(value.decisionRecordId)
    expect(view.supplyChain?.expectedEvaluation.id).toBe(value.supplyChainEvaluationId)
    expect(view.supplyChain?.result.actual.appliedConfiguration?.evidenceRevisionId).toBe(
      value.observationEvidenceRevisionId,
    )
    expect(view.supplyChain?.result.claimEligibility).toEqual({
      causalEffect: false,
      realizedSavings: false,
      financeConfirmed: false,
    })
    await expect(
      page.getByRole('heading', { name: '고정 예상과 실제 관측', exact: true }),
    ).toBeVisible()
    await expect(page.getByText(value.supplyChainFingerprint, { exact: true })).toBeVisible()
    rows.push({
      name: value.name,
      url: page.url(),
      automatedDurationMs: Date.now() - started,
      humanTaskTimeMeasured: false,
      steps: [
        'D02 current head',
        'N06 automatic registered refs',
        'N07 explicit freeze',
        'D03 review only',
        'D04 existing selection/application',
      ],
      newReview: { id: saved.id, fingerprint: saved.document.fingerprint },
      existingApplied: {
        decision: value.decisionRecordId,
        frozen: value.supplyChainEvaluationId,
        observation: value.observationEvidenceRevisionId,
      },
      observedControls: await page.locator('input,select,button').evaluateAll((elements) =>
        elements.map((element) => ({
          tag: element.tagName,
          label: element.getAttribute('aria-label'),
          text: element.textContent,
        })),
      ),
    })
  }
  await page.screenshot({ path: resolve(output, 'd04-existing-applied.png'), fullPage: true })
  await proof('three-workload-flow', { rows, witness: await witness(request) })
})

test('D01 현재 핀과 Main/PUBLIC 조회는 기존 저장 자료를 바꾸지 않습니다', async ({
  page,
  request,
}) => {
  const b = await bootstrap(request),
    before = await witness(request),
    metrReadings = []
  const homeResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname.endsWith('/views/decision-home'),
  )
  await page.goto(`/enterprise/${b.scope.organizationId}/decision-home?dataMode=demo`)
  const homeRead = await homeResponse
  await actual(homeRead, 200)
  const home: DecisionHomeDto = await homeRead.json()
  const links = Object.values(home.caseLinks).filter(
    (value) => value.contractVersion === 'token-supply-chain/1',
  )
  expect(links.length).toBeGreaterThan(0)
  expect(new Set(links.map((link) => link.caseId))).toEqual(
    new Set(b.cases.map((value) => value.caseId)),
  )
  for (const link of links) {
    const value = b.cases.find((item) => item.caseId === link.caseId)
    expect(value).toBeDefined()
    const href = new URL(link.href, origin)
    expect(href.searchParams.get('evaluationRunId')).toBe(link.evaluationRunId)
    expect(href.searchParams.get('contractVersion')).toBe('token-supply-chain/1')
    expect(href.searchParams.get('fingerprint')).toMatch(/^[a-f0-9]{64}$/)
    await expect(
      page
        .getByRole('table', { name: '우선 작업', exact: true })
        .getByRole('link', { name: `${link.name} 안건 열기`, exact: true }),
    ).toHaveAttribute('href', link.href)
  }
  for (const path of [
    '/',
    '/models',
    `/enterprise/${b.scope.organizationId}/analysis?dataMode=demo&tab=models`,
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    if (path !== '/') {
      const models = page.getByRole('table', { name: '모델별 성능과 비용', exact: true })
      await expect(models).toBeVisible()
      await expect.poll(() => models.locator('tbody tr').count()).toBeGreaterThan(0)
      await expect(models.getByRole('columnheader', { name: /ECI/ })).toBeVisible()
      const comparisonBefore = await models.innerText()
      await page.getByText('METR 시간 지평 참고', { exact: true }).click()
      const metr = page.getByRole('region', { name: 'METR 외부 과제 참고', exact: true })
      await expect(metr).toBeVisible()
      await expect(metr).toContainText('고정 공개 참고 자료입니다.')
      await expect(metr).toContainText('단위는 분(min)입니다.')
      await expect(metr).toContainText('API 지연·agent 실행 시간·고객 성공률로 사용할 수 없습니다.')
      await expect(metr).toContainText('이용 권리 미확인')
      await expect(metr).toContainText('페이지의 적극적인 갱신 종료입니다.')
      await expect(metr).toContainText('측정·외삽 구분 미확인')
      await expect(metr.getByRole('link', { name: '방법론', exact: true })).toHaveAttribute(
        'href',
        'https://arxiv.org/abs/2503.14499v4',
      )
      await expect(metr).toContainText(
        'aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9',
      )
      await metr
        .getByRole('combobox', { name: '실행 scaffold', exact: true })
        .selectOption('[null]')
      await metr
        .getByRole('combobox', { name: 'METR 모델', exact: true })
        .selectOption({ label: 'gpt2' })
      await expect(metr.getByRole('combobox', { name: '성공 수준', exact: true })).toHaveValue(
        '0.5',
      )
      await expect(metr).toContainText('전문가 과제 길이: 0.053778 분')
      await expect(metr).toContainText('지평 CI: 0.009994–0.141825 분')
      await expect(metr).toContainText('CI 수준 미확인')
      await expect(metr).toContainText('행 평가 suite: TH1.0')
      await expect(metr).toContainText('문서 TH1.1에 평가 TH1.0 관측행이 포함되어 있습니다.')
      await metr.getByRole('combobox', { name: '성공 수준', exact: true }).selectOption('0.8')
      await expect(metr).toContainText('전문가 과제 길이: 0.0128 분')
      await expect(metr).toContainText('지평 CI: 0.001589–0.068612 분')
      await expect(metr).not.toContainText(/p80 지연|실제 고객 실측|실현 현금 절감|지급 완료/)
      await expect(metr.getByRole('button')).toHaveCount(0)
      await expect.poll(() => models.innerText()).toBe(comparisonBefore)
      await metr.getByRole('combobox', { name: '결과 문서', exact: true }).selectOption('TH1.0')
      await expect(metr).toHaveAttribute('aria-busy', 'false')
      await expect(metr).toContainText(
        'f15fd2f13cd8d28f06f5430fabf21dcd1284193ec152bdedc34e11dcc525df66',
      )
      await expect(metr.getByRole('combobox', { name: '결과 문서', exact: true })).toHaveValue(
        'TH1.0',
      )
      await expect(metr).toContainText('전문가 과제 길이: 0.0128 분')
      await expect.poll(() => models.innerText()).toBe(comparisonBefore)
      const viewport = page.viewportSize()
      if (!viewport) throw new Error('390px 검사 뒤 복원할 기존 viewport가 필요합니다.')
      try {
        await page.setViewportSize({ width: 390, height: viewport.height })
        await reflow(page)
        await expect(metr).toBeVisible()
        await metr.screenshot({
          path: resolve(
            output,
            path === '/models' ? 'main-metr-reference.png' : 'enterprise-metr-reference.png',
          ),
        })
      } finally {
        await page.setViewportSize(viewport)
      }
      metrReadings.push({
        path,
        model: 'gpt2',
        observedP50Minutes: '0.053778',
        observedP80Minutes: '0.0128',
        metricMeaning: 'expert_task_minutes_at_declared_success_level',
        readonly: true,
      })
    }
    await reflow(page)
  }
  const after = await witness(request)
  expect(after.after).toEqual(before.after)
  expect(after.containerReads).toBeGreaterThan(0)
  expect(after.databaseReads).toBeGreaterThan(0)
  await proof('readonly-main-public-home', {
    links,
    before: before.after,
    after: after.after,
    syntheticAuth: true,
    realClerkVerified: false,
    metrReadings,
  })
})

test('320·390·desktop, Light/Dark, 키보드 drawer와 Print의 원값·초점을 보존합니다', async ({
  page,
  request,
}) => {
  const b = await bootstrap(request),
    value = b.cases[0]!,
    layouts = []
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto(workspace(value))
    await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
    layouts.push({ width, ...(await reflow(page)) })
    const trigger = page
      .getByTestId('supply-chain-comparison')
      .getByRole('button', { name: '조건과 근거 보기', exact: true })
      .first()
    await trigger.focus()
    await trigger.press('Enter')
    const drawer = page.getByRole('dialog', { name: /조건과 근거/ })
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('button', { name: '닫기', exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Tab')
    expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(trigger).toBeFocused()
  }
  await page.getByRole('button', { name: '다크 모드', exact: true }).first().click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.screenshot({ path: resolve(output, 'desktop-dark.png'), fullPage: true })
  await page.getByRole('button', { name: '라이트 모드', exact: true }).first().click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
  await expect(page.getByText(/합성 자료에 의존한 검토/).first()).toBeVisible()
  await reflow(page)
  await page.screenshot({ path: resolve(output, 'print-review.png'), fullPage: true })
  await page.emulateMedia({ media: 'screen' })
  await proof('responsive-keyboard-theme-print', {
    layouts,
    print: 'CSS print media; OS printer not tested',
    realClerkVerified: false,
  })
})

interface ZoomApi {
  tabs: {
    query(input: { url: string }): Promise<{ id: number }[]>
    setZoom(id: number, zoom: number): Promise<void>
    getZoom(id: number): Promise<number>
  }
}
test('실제 Chrome 탭 200%에서 세 업무 화면이 줄바꿈되며 CSS zoom으로 대신하지 않습니다', async ({
  request,
}) => {
  const b = await bootstrap(request),
    extension = resolve(output, 'zoom-extension')
  await mkdir(extension, { recursive: true })
  await writeFile(
    resolve(extension, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: '격리 공급망 탭 확대',
      version: '1.0.0',
      host_permissions: [origin + '/*'],
      background: { service_worker: 'worker.js' },
    }),
    { flag: 'wx' },
  )
  await writeFile(
    resolve(extension, 'worker.js'),
    await readFile('test/support/enterprise-ui-v6v7-zoom-extension/worker.js'),
    { flag: 'wx' },
  )
  const context = await chromium.launchPersistentContext(resolve(output, 'native-zoom-profile'), {
    executablePath:
      'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    channel: 'chromium',
    headless: true,
    viewport: null,
    locale: 'ko-KR',
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--window-size=1440,1000',
    ],
  })
  try {
    const page = await context.newPage()
    await page.goto(origin + workspace(b.cases[0]!))
    await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
    const before = await page.evaluate(() => ({
      width: innerWidth,
      dpr: devicePixelRatio,
      cssZoom: getComputedStyle(document.body).zoom,
    }))
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker', { timeout: 15000 }))
    const factor = await worker.evaluate(async (base) => {
      const api = (globalThis as unknown as { chrome: ZoomApi }).chrome,
        [tab] = await api.tabs.query({ url: base + '/*' })
      if (!tab) throw new Error('격리 실제 공급망 탭이 필요합니다.')
      await api.tabs.setZoom(tab.id, 2)
      return api.tabs.getZoom(tab.id)
    }, origin)
    expect(factor).toBe(2)
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(before.dpr * 2)
    expect(await page.evaluate(() => getComputedStyle(document.body).zoom)).toBe(before.cssZoom)
    const rows = []
    for (const value of b.cases) {
      await page.goto(origin + workspace(value))
      await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
      rows.push({ name: value.name, ...(await reflow(page)) })
    }
    await page.screenshot({ path: resolve(output, 'native-200-percent.png'), fullPage: true })
    await proof('native-200-percent', {
      method: 'chrome.tabs.setZoom/getZoom',
      factor,
      before,
      rows,
      realClerkVerified: false,
    })
  } finally {
    await context.close()
  }
})
