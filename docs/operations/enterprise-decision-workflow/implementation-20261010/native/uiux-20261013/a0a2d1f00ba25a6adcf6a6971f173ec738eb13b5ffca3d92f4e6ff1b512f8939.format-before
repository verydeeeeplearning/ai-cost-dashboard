import { test, expect } from '@playwright/test'

test('독립 완성 검토에 현재 S·D02·X01 전체 페이지를 전달합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  expect(fixture.syntheticAuth).toBe(true)
  expect(fixture.customerIntegration).toBe(false)
  const target = fixture.cases[0]
  const routes = [
    { name: 's', path: fixture.s.portfolioPath, ready: '[data-testid="investment-revision"]' },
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
  const captures = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const route of routes) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto(route.path)
      await expect(page.locator(route.ready)).toBeVisible()
      if (route.name === 's')
        await expect(
          page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }),
        ).toBeEnabled()
      if (route.name === 'd02')
        await expect(
          page.getByRole('button', { name: '저장 기록 다시 열기', exact: true }),
        ).toBeEnabled()
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => window.scrollTo(0, 0))
      const file = `${route.name}-full-${width}.png`
      await page.screenshot({
        path: testInfo.outputPath(file),
        fullPage: true,
        animations: 'disabled',
      })
      captures.push({ route: route.name, path: route.path, width, file })
    }
  }
  await testInfo.attach('capture-provenance', {
    body: JSON.stringify({
      fixtureRunId: fixture.runId,
      synthetic: true,
      scope: 'review-captures-only',
      captures,
    }),
    contentType: 'application/json',
  })
})
