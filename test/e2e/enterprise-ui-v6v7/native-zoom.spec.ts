import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { enterpriseTestArtifactDirectory } from '../../support/enterprise-test-storage'
interface ZoomApi {
  tabs: {
    query(input: { url: string }): Promise<{ id: number }[]>
    setZoom(id: number, zoom: number): Promise<void>
    getZoom(id: number): Promise<number>
  }
}
const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/repair')}/native-zoom`
test('native Chrome 200%: 전용 persistent profile에서 실제 탭 zoom과 11화면 reflow', async () => {
  const extension = resolve('test/support/enterprise-ui-v6v7-zoom-extension')
  const profile = enterpriseTestArtifactDirectory('zoom')
  await mkdir(profile, { recursive: true })
  const context = await chromium.launchPersistentContext(profile, {
    executablePath:
      'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    channel: 'chromium',
    headless: true,
    viewport: null,
    deviceScaleFactor: undefined,
    locale: 'ko-KR',
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--window-size=1440,900',
    ],
  })
  try {
    const page = await context.newPage()
    await page.goto(`${enterpriseUiOrigin(3192)}/enterprise/synthetic-server/screens/overview`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
    const before = await page.evaluate(() => ({
      width: innerWidth,
      dpr: devicePixelRatio,
      cssZoom: getComputedStyle(document.body).zoom,
    }))
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker', { timeout: 15000 }))
    const factor = await worker.evaluate(async (origin) => {
      const api = (globalThis as unknown as { chrome: ZoomApi }).chrome
      const [tab] = await api.tabs.query({ url: `${origin}/*` })
      if (!tab) throw new Error('전용 합성 탭이 필요합니다.')
      await api.tabs.setZoom(tab.id, 2)
      return api.tabs.getZoom(tab.id)
    }, enterpriseUiOrigin(3192))
    expect(factor).toBe(2)
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(before.dpr * 2)
    const after = await page.evaluate(() => ({
      width: innerWidth,
      dpr: devicePixelRatio,
      cssZoom: getComputedStyle(document.body).zoom,
    }))
    expect(after.width).toBeLessThanOrEqual(before.width / 2 + 1)
    expect(after.cssZoom).toBe(before.cssZoom)
    const rows = []
    for (const screen of [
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
    ]) {
      await page.goto(`${enterpriseUiOrigin(3192)}/enterprise/synthetic-server/screens/${screen}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
      await expect(
        page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' }),
      ).toHaveCount(0)
      const row = await page.evaluate(() => ({
        viewport: innerWidth,
        body: document.documentElement.scrollWidth,
        dpr: devicePixelRatio,
        cssZoom: getComputedStyle(document.body).zoom,
      }))
      expect.soft(row.body, screen).toBeLessThanOrEqual(row.viewport)
      rows.push({ screen, ...row })
      await mkdir(output, { recursive: true })
      await page.screenshot({ path: `${output}/${screen}.png`, fullPage: true })
    }
    await writeFile(
      `${output}/native-200-percent.json`,
      JSON.stringify(
        {
          method: 'chrome.tabs.setZoom/getZoom',
          profile,
          factor,
          before,
          after,
          rows,
          customerConnection: 'unrun',
        },
        null,
        2,
      ),
    )
  } finally {
    await context.close()
  }
})
