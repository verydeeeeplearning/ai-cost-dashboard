import { test, expect } from '@playwright/test'

test('모바일 전사 메뉴의 실제 누름 영역과 axe 상세를 대사합니다', async ({ page }, testInfo) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/enterprise/synthetic-server/screens/overview')
    await expect(
      page.getByRole('button', { name: '현재 서버 업무 목록 조회', exact: true }),
    ).toBeEnabled()
    const menu = page.getByRole('button', { name: '전사 메뉴', exact: true })
    await expect(menu).toBeVisible()
    const rect = await menu.boundingBox()
    await page.addScriptTag({
      path: 'C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1/runtime/vendor/axe.min.js',
    })
    const result = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          axe: { run: (node: Document, config: unknown) => Promise<{ violations: unknown[] }> }
        }
      ).axe
      return api.run(document, { runOnly: { type: 'rule', values: ['target-size'] } })
    })
    await testInfo.attach(`menu-target-${width}`, {
      body: JSON.stringify({ rect, result }),
      contentType: 'application/json',
    })
    const count = await page
      .locator(
        'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])',
      )
      .count()
    const seen = new Set<string>()
    for (let i = 0; i < Math.min(count, 15); i++) {
      await page.keyboard.press('Tab')
      const key = await page.evaluate(() => {
        const el = document.activeElement
        return el && el !== document.body
          ? `${el.tagName}.${el.className}|${el.textContent}|${el.getAttribute('aria-label')}`
          : ''
      })
      if (key && seen.has(key)) break
      if (key) seen.add(key)
    }
    const afterTabs = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          axe: { run: (node: Document, config: unknown) => Promise<{ violations: unknown[] }> }
        }
      ).axe
      return {
        scrollY,
        result: await api.run(document, { runOnly: { type: 'rule', values: ['target-size'] } }),
      }
    })
    const afterRect = await menu.boundingBox()
    await page.evaluate(() => window.scrollTo(0, 0))
    const afterTop = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          axe: { run: (node: Document, config: unknown) => Promise<{ violations: unknown[] }> }
        }
      ).axe
      return {
        scrollY,
        result: await api.run(document, { runOnly: { type: 'rule', values: ['target-size'] } }),
      }
    })
    await testInfo.attach(`menu-target-after-tabs-${width}`, {
      body: JSON.stringify({ afterRect, afterTabs, afterTop }),
      contentType: 'application/json',
    })
    expect(rect!.width).toBeGreaterThanOrEqual(44)
    expect(rect!.height).toBeGreaterThanOrEqual(44)
    expect(result.violations).toEqual([])
    expect(afterTabs.result.violations).toEqual([])
  }
})

test('공통 본문 바로가기가 모바일 Main의 조작점을 가리지 않습니다', async ({ page }, testInfo) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/models')
    await expect(page.getByRole('main')).toBeVisible()
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: '본문으로 이동', exact: true })
    await skip.focus()
    await expect(skip).toBeFocused()
    await page.addScriptTag({
      path: 'C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1/runtime/vendor/axe.min.js',
    })
    const result = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          axe: { run: (node: Document, config: unknown) => Promise<{ violations: unknown[] }> }
        }
      ).axe
      return api.run(document, { runOnly: { type: 'rule', values: ['target-size'] } })
    })
    await testInfo.attach(`main-focused-skip-${width}`, {
      body: JSON.stringify(result),
      contentType: 'application/json',
    })
    expect(result.violations).toEqual([])
  }
})
