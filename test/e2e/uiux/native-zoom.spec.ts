import { test, expect, chromium } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

interface ZoomApi {
  tabs: {
    query(input: { url: string }): Promise<{ id: number }[]>
    setZoom(id: number, zoom: number): Promise<void>
    getZoom(id: number): Promise<number>
  }
}

test('J10 실제 Chrome 200%에서 S·D02·X01의 줄바꿈과 표 접근을 확인합니다', async ({
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const origin = 'http://localhost:3201'
  const target = fixture.cases[0]
  const routes = [
    { name: 's', path: fixture.s.portfolioPath, ready: '[data-testid="portfolio-fingerprint"]' },
    {
      name: 'd02',
      path:
        target.workspacePath +
        '?' +
        new URLSearchParams({
          dataMode: 'demo',
          contractVersion: 'token-supply-chain/1',
          evaluationRunId: target.supplyChainEvaluationId,
          fingerprint: target.supplyChainFingerprint,
        }),
      ready: '[aria-label="현재 확인된 범위"]',
    },
    { name: 'x01', path: fixture.s.x01Path, ready: 'figure[aria-label="비용 기준별 계획 총액"]' },
  ]
  const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
  expect(runId).toMatch(/^[a-f0-9-]{36}$/)
  const zoomRoot = resolve('output/playwright', runId!, 'uiux-native-zoom')
  const extension = resolve(zoomRoot, 'extension')
  await mkdir(extension, { recursive: true })
  await writeFile(
    resolve(extension, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: '격리 UI UX 확대 검증',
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
  const context = await chromium.launchPersistentContext(resolve(zoomRoot, 'profile'), {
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
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker', { timeout: 15000 }))
    const page = await context.newPage()
    await page.goto(origin + routes[0]!.path)
    await expect(page.locator(routes[0]!.ready)).toBeVisible()
    const before = await page.evaluate(() => ({
      width: innerWidth,
      dpr: devicePixelRatio,
      cssZoom: getComputedStyle(document.body).zoom,
    }))
    const factor = await worker.evaluate(async (base) => {
      const api = (globalThis as unknown as { chrome: ZoomApi }).chrome
      const [tab] = await api.tabs.query({ url: base + '/*' })
      if (!tab) throw new Error('격리 UI/UX 탭이 필요합니다.')
      await api.tabs.setZoom(tab.id, 2)
      return api.tabs.getZoom(tab.id)
    }, origin)
    expect(factor).toBe(2)
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(before.dpr * 2)
    const rows = []
    for (const route of routes) {
      await page.goto(origin + route.path)
      await expect(page.locator(route.ready)).toBeVisible()
      const measured = await page.evaluate(() => ({
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        dpr: devicePixelRatio,
        cssZoom: getComputedStyle(document.body).zoom,
        tables: Array.from(document.querySelectorAll('table')).map((table) => ({
          width: table.getBoundingClientRect().width,
          rows: table.rows.length,
        })),
      }))
      expect(measured.width).toBeLessThanOrEqual(before.width / 2 + 1)
      expect(measured.dpr).toBe(before.dpr * 2)
      expect(measured.cssZoom).toBe(before.cssZoom)
      expect(measured.scrollWidth).toBeLessThanOrEqual(measured.width + 1)
      expect(measured.tables.some((table) => table.rows > 1)).toBe(true)
      const focusStates = []
      for (const theme of ['light', 'dark'] as const) {
        if ((await page.locator('html').getAttribute('data-theme')) !== theme)
          await page
            .getByRole('button', {
              name: theme === 'dark' ? '다크 모드' : '라이트 모드',
              exact: true,
            })
            .click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document
                  .getAnimations()
                  .filter(
                    (animation) =>
                      animation instanceof CSSTransition && animation.playState === 'running',
                  ).length,
            ),
          )
          .toBe(0)
        const control = page.locator('main button:visible:enabled').first()
        await page.keyboard.press('Tab')
        await control.focus()
        await expect(control).toBeFocused()
        const focus = await control.evaluate((element) => {
          const style = getComputedStyle(element)
          return {
            name: element.textContent,
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor,
            rootWidth: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
          }
        })
        expect(parseFloat(focus.outlineWidth)).toBeGreaterThan(0)
        expect(focus.outlineStyle).not.toBe('none')
        expect(focus.scrollWidth).toBeLessThanOrEqual(focus.rootWidth + 1)
        focusStates.push({ theme, ...focus })
        await page.screenshot({
          path: testInfo.outputPath(`${route.name}-${theme}-native-200-focus.png`),
        })
      }
      rows.push({ route: route.name, ...measured, focusStates })
      await page.screenshot({ path: testInfo.outputPath(`${route.name}-native-200.png`) })
    }
    await testInfo.attach('native-zoom-proof', {
      body: JSON.stringify({
        method: 'chrome.tabs.setZoom/getZoom',
        factor,
        before,
        rows,
        realCustomerIntegration: false,
      }),
      contentType: 'application/json',
    })
  } finally {
    await context.close()
  }
})
