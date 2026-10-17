import * as currentUi from './current-ui-flows'
import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
const headers = { Authorization: 'Bearer synthetic-session' }
const org = '00000000-0000-4000-8000-000000000201'
const base = `/api/organizations/${org}/enterprise`
const root = '/enterprise/synthetic-server/screens'
const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/evidence`
const screens = [
  'overview',
  'comparison',
  'service',
  'economics',
  'operations',
  'resources',
  'contracts',
  'portfolio',
  'reviews',
  'actuals',
  'product',
] as const
interface Journal {
  method: string
  path: string
  query: string
  status: number
  key: string | null
  bodyHash: string
  responseHash: string
}
interface Stats {
  counts: Record<string, number>
  journal: Journal[]
  bootstrap: ServerWorkspaceBootstrap
  initialRunId: string
  dataDirectory: string
}
async function stats(request: APIRequestContext): Promise<Stats> {
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  return r.json()
}
async function control(request: APIRequestContext, data: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status(), await r.text()).toBe(200)
}
async function ready(page: Page, screen: string, query = '') {
  await page.goto(`${root}/${screen}${query}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
}
async function evidence(
  page: Page,
  request: APIRequestContext,
  name: string,
  details: unknown = null,
) {
  await mkdir(output, { recursive: true })
  const s = await stats(request)
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
        mode: 'synthetic',
        url: page.url(),
        viewport: page.viewportSize(),
        body: await page.locator('body').innerText(),
        controls: await page
          .locator('button,input,select,textarea,a[aria-current]')
          .evaluateAll((elements) =>
            elements.map((el) => ({
              tag: el.tagName,
              text: el.textContent,
              label: el.getAttribute('aria-label'),
              expanded: el.getAttribute('aria-expanded'),
              disabled: el.hasAttribute('disabled'),
              value:
                el instanceof HTMLInputElement ||
                el instanceof HTMLSelectElement ||
                el instanceof HTMLTextAreaElement
                  ? el.value
                  : null,
            })),
          ),
        counts: s.counts,
        journal: s.journal,
        dataDirectory: s.dataDirectory,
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

test('V6 U01: 11 실제 화면을 다섯 viewport로 읽고 본문 넘침을 계측한다', async ({
  page,
  request,
}) => {
  test.setTimeout(600000)
  const rows = []
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    for (const screen of screens) {
      await ready(page, screen)
      const dimensions = await page.evaluate(() => ({
        width: innerWidth,
        body: document.body.scrollWidth,
        document: document.documentElement.scrollWidth,
      }))
      rows.push({ screen, ...dimensions })
      await fact(
        page,
        'U01',
        `layout-${width}-${screen}`,
        dimensions.document <= width && dimensions.body <= width,
        dimensions,
      )
      await evidence(page, request, `layout-${width}-${screen}`, dimensions)
    }
  }
  await writeFile(`${output}/layout-matrix.json`, JSON.stringify(rows, null, 2))
})

test('V6 U04: 200% CSS 확대·긴 한국어·회색조에서 핵심 본문을 계측한다', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const rows = []
  for (const screen of screens) {
    await ready(page, screen)
    // Chromium 실제 렌더링의 CSS zoom이다. 브라우저 toolbar 확대의 증거로 확대하지 않는다.
    await page.evaluate(() => {
      document.documentElement.style.zoom = '2'
      document.documentElement.style.filter = 'grayscale(1)'
    })
    const metrics = await page.evaluate(() => ({
      viewport: innerWidth,
      body: document.body.scrollWidth,
      document: document.documentElement.scrollWidth,
      zoom: getComputedStyle(document.documentElement).zoom,
    }))
    rows.push({ screen, ...metrics })
    await fact(
      page,
      'U04',
      `zoom-${screen}`,
      metrics.document <= metrics.viewport && metrics.body <= metrics.viewport,
      metrics,
    )
    await evidence(page, request, `zoom-${screen}`, metrics)
  }
  const initial = await stats(request)
  await ready(page, 'economics', `?tcaRun=${initial.initialRunId}`)
  await currentUi.readFixedTca(page, request, initial.initialRunId)
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2'
    document.documentElement.style.filter = 'grayscale(1)'
  })
  await expect(currentUi.fixedTcaRegion(page)).toContainText('KRW')
  await evidence(page, request, 'zoom-fixed-money', {
    method: 'CSS zoom 2; browser toolbar unsupported in headless',
    runId: initial.initialRunId,
  })
  await ready(page, 'service')
  await expect(page.getByTestId('service-revision')).toBeVisible()
  const long =
    '분기별 고객 문의 처리와 공동 자원 배부 원가·현금·필수 품질·미확인 공수 근거 정정 검토 '
      .repeat(2)
      .trim()
      .slice(0, 95)
  await page.getByLabel('업무 이름', { exact: true }).fill(long)
  await page.getByRole('button', { name: '업무 개정 저장', exact: true }).click()
  await expect(page.getByTestId('service-revision')).toBeVisible()
  await expect(page.getByLabel('업무 이름', { exact: true })).toHaveValue(long)
  const b = await stats(request)
  const saved = await request.get(
    `${base}/services/${b.bootstrap.operatingService.service.id}?dataMode=demo`,
    { headers },
  )
  expect(saved.status()).toBe(200)
  expect((await saved.json()).revision.name).toBe(long)
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2'
    document.documentElement.style.filter = 'grayscale(1)'
  })
  const metrics = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }))
  await fact(page, 'U04', 'long-korean', metrics.scroll <= metrics.width, metrics)
  await evidence(page, request, 'long-korean', { long, metrics })
  await writeFile(`${output}/zoom-matrix.json`, JSON.stringify(rows, null, 2))
})

test('V6 UX02: 모바일 메뉴 Escape·현재 항목 재선택·초점 복귀 원래 oracle', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, 'overview')
  const menu = page.getByRole('button', { name: '전사 메뉴', exact: true })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  const escaped = (await menu.getAttribute('aria-expanded')) === 'false'
  const returned = await menu.evaluate((el) => el === document.activeElement)
  await fact(page, 'UX02', 'mobile-escape-return', escaped && returned, { escaped, returned })
  await evidence(page, request, 'mobile-escape-return')
  if (!escaped) await menu.click()
  await menu.click()
  await page.getByRole('link', { name: '결정 현황', exact: true }).click()
  const closed = (await menu.getAttribute('aria-expanded')) === 'false'
  await fact(page, 'UX02', 'mobile-current-reselect', closed, { closed })
  await evidence(page, request, 'mobile-current-reselect')
})

test('V6 TC: 키보드 취소·한 번 저장·재방문·비용 입력 오류·빈/부분/전체 행동 원래 oracle', async ({
  page,
  request,
}) => {
  await ready(page, 'economics')
  const before = (await stats(request)).counts
  const name = page.getByLabel('TC 검토 이름')
  await name.fill('V6-J01-fixed')
  await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  const freeze = page.getByRole('button', { name: '서버 TC 고정 저장', exact: true })
  await expect(freeze).toBeEnabled()
  await freeze.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  const focused = await freeze.evaluate((el) => el === document.activeElement)
  await fact(page, 'U03', 'tc-modal-focus-return', focused, { focused })
  expect((await stats(request)).counts).toEqual(before)
  await freeze.click()
  await currentUi.confirmAndReadFixedTca(page, request, () =>
    page
      .getByRole('button', { name: '고정 저장 확인', exact: true })
      .evaluate((el: HTMLButtonElement) => {
        el.click()
        el.click()
      }),
  )
  await expect(currentUi.fixedTcaReference(page)).toBeVisible()
  expect((await stats(request)).counts.tca).toBe(before.tca! + 1)
  const fingerprint = await currentUi.fixedTcaFingerprint(page),
    url = page.url(),
    runId = new URL(url).searchParams.get('tcaRun')!
  const result = await request.get(`${base}/tca-evaluations/${runId}?dataMode=demo`, { headers })
  expect(result.status()).toBe(200)
  const fixed = await result.json()
  await evidence(page, request, 'tc-fixed', { fixed, cancelledCounts: before })
  await name.fill('고정 뒤 편집 초안')
  expect(await currentUi.fixedTcaFingerprint(page)).toBe(fingerprint)
  await page.reload()
  await expect(currentUi.fixedTcaReference(page)).toContainText(fingerprint)
  await page.goto(`${root}/operations`)
  await page.goBack()
  await expect(currentUi.fixedTcaReference(page)).toContainText(fingerprint)
  await evidence(page, request, 'tc-deeplink-revisit', { runId, fingerprint })
  const amount = page.getByLabel('월간 API 비용 가정'),
    lastValid = await amount.inputValue()
  await amount.fill('-1')
  await page.getByRole('button', { name: '비용 가정 원장 개정 저장', exact: true }).click()
  await expect(amount).toHaveAttribute('aria-describedby', /.+/)
  const fieldAlert = page.locator(
    `p[role="alert"][id="${await amount.getAttribute('aria-describedby')}"]`,
  )
  await expect(fieldAlert).toBeVisible()
  const fieldError = (await amount.getAttribute('aria-invalid')) === 'true',
    preserved = (await amount.inputValue()) === lastValid
  await fact(
    page,
    'UX04',
    'invalid-last-valid',
    { fieldError, preserved }.fieldError && preserved,
    {
      lastValid,
      fieldError,
      preserved,
      current: await amount.inputValue(),
      alert: await fieldAlert.innerText(),
    },
  )
  await fact(
    page,
    'UX05',
    'draft-reset-undo',
    (await page.getByRole('button', { name: /초안 초기화|가정 초기화/ }).count()) > 0 &&
      (await page.getByRole('button', { name: /되돌리기/ }).count()) > 0,
    { buttons: await page.getByRole('button').allTextContents() },
  )
  await fact(
    page,
    'UX06',
    'empty-partial-full-actions',
    (await page.getByRole('button', { name: '비용 가정 입력', exact: true }).count()) > 0 &&
      (await page.getByRole('button', { name: '남은 비용 가정 입력', exact: true }).count()) > 0 &&
      (await page.getByRole('button', { name: '비용 가정 수정', exact: true }).count()) > 0,
    { buttons: await page.getByRole('button').allTextContents() },
  )
  await evidence(page, request, 'invalid-last-valid')
})
