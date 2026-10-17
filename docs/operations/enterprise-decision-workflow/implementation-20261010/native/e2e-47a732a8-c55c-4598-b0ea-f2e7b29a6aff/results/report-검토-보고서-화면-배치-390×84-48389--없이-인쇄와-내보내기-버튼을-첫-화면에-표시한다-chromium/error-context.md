# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: report.spec.ts >> 검토 보고서 화면 배치 >> 390×844에서 보고서 작업 영역을 보고서 위에 두고, 가로 넘침 없이 인쇄와 내보내기 버튼을 첫 화면에 표시한다
- Location: test\e2e\report.spec.ts:444:7

# Error details

```
Error: expect(locator).toBeInViewport() failed

Locator:  getByRole('complementary', { name: '보고서 작업' }).getByRole('button', { name: 'JSON 내보내기' })
Expected: in viewport
Received: viewport ratio 0
Timeout:  5000ms

Call log:
  - Expect "toBeInViewport" getByRole('complementary', { name: '보고서 작업' }).getByRole('button', { name: 'JSON 내보내기' }) with timeout 5000ms
  - waiting for getByRole('complementary', { name: '보고서 작업' }).getByRole('button', { name: 'JSON 내보내기' })
    14 × locator resolved to <button type="button" aria-disabled="false" class="report-screen_secondary__HHD2x">JSON 내보내기</button>
       - unexpected value "viewport ratio 0"

```

```yaml
- button "JSON 내보내기"
```

# Test source

```ts
  355 |   test('390×844에서는 문맥 막대를 고정하지 않으므로, 목차 링크를 누르면 절 제목을 화면 위쪽 16px 아래에 표시한다', async ({
  356 |     page,
  357 |   }) => {
  358 |     await page.setViewportSize({ width: 390, height: 844 })
  359 |     await openReport(page)
  360 | 
  361 |     await reportActions(page)
  362 |       .getByRole('navigation', { name: '보고서 목차' })
  363 |       .getByRole('link', { name: '확인이 필요한 가정' })
  364 |       .click()
  365 | 
  366 |     await expect(page).toHaveURL(/#report-assumptions$/)
  367 |     const heading = await boxOf(page, ['heading', { level: 2, name: '확인이 필요한 가정' }])
  368 |     expect(heading.y).toBeGreaterThanOrEqual(15)
  369 |     expect(heading.y).toBeLessThanOrEqual(17)
  370 |   })
  371 | })
  372 | 
  373 | test.describe('검토 보고서 화면 배치', () => {
  374 |   for (const viewport of [
  375 |     { width: 1920, height: 1080 },
  376 |     { width: 1536, height: 864 },
  377 |     { width: 1440, height: 900 },
  378 |   ]) {
  379 |     test(`${viewport.width}×${viewport.height}에서 A4 폭의 보고서 오른쪽에 보고서 작업 영역을 두고, 보고서를 내려 보는 동안 작업 영역을 문맥 막대 아래에 고정한다`, async ({
  380 |       page,
  381 |     }) => {
  382 |       await page.setViewportSize(viewport)
  383 |       await openReport(page)
  384 | 
  385 |       const sheet = await boxOf(page, ['article', { name: '비용 검토 보고서' }])
  386 |       const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
  387 |       expect(sheet.width).toBeCloseTo(SHEET_WIDTH, 0)
  388 |       expect(actions.x).toBeGreaterThanOrEqual(sheet.x + sheet.width + 23)
  389 |       expect(actions.y).toBeCloseTo(sheet.y, 0)
  390 |       await expect(reportActions(page).getByRole('button', { name: '인쇄' })).toBeInViewport()
  391 |       await expect(
  392 |         page
  393 |           .getByRole('region', { name: '결론', exact: true })
  394 |           .getByRole('heading', { level: 3 })
  395 |           .first(),
  396 |       ).toBeInViewport()
  397 | 
  398 |       await page.evaluate(() => window.scrollTo(0, 1200))
  399 | 
  400 |       const bar = await boxOf(page, ['banner', { name: '시나리오 정보' }])
  401 |       const fixed = await boxOf(page, ['complementary', { name: '보고서 작업' }])
  402 |       const gap = fixed.y - (bar.y + bar.height)
  403 |       expect(gap).toBeGreaterThanOrEqual(15)
  404 |       expect(gap).toBeLessThanOrEqual(17)
  405 |       expect(fixed.y + fixed.height).toBeLessThanOrEqual(viewport.height)
  406 |     })
  407 |   }
  408 | 
  409 |   test('1440×560처럼 낮은 화면에서는 고정한 보고서 작업 영역을 화면 안에 두고, 영역 안에서 스크롤해 목차의 마지막 항목을 볼 수 있다', async ({
  410 |     page,
  411 |   }) => {
  412 |     await page.setViewportSize({ width: 1440, height: 560 })
  413 |     await openReport(page)
  414 | 
  415 |     await page.evaluate(() => window.scrollTo(0, 1200))
  416 | 
  417 |     // 막대의 실제 높이를 고정 위치에 반영할 때까지 기다린다. 간격은 높이를 올림하므로 15~17px이다.
  418 |     const stuck = async () => {
  419 |       const bar = await boxOf(page, ['banner', { name: '시나리오 정보' }])
  420 |       const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
  421 |       const gap = actions.y - (bar.y + bar.height)
  422 |       return gap >= 15 && gap <= 17
  423 |     }
  424 |     await expect.poll(stuck).toBe(true)
  425 |     const fixed = await boxOf(page, ['complementary', { name: '보고서 작업' }])
  426 |     expect(fixed.y + fixed.height).toBeLessThanOrEqual(560)
  427 | 
  428 |     const last = reportActions(page)
  429 |       .getByRole('navigation', { name: '보고서 목차' })
  430 |       .getByRole('link', { name: '확인 사항' })
  431 |     await last.scrollIntoViewIfNeeded()
  432 | 
  433 |     await expect(last).toBeInViewport({ ratio: 1 })
  434 |     const [area, link] = await Promise.all([
  435 |       boxOf(page, ['complementary', { name: '보고서 작업' }]),
  436 |       last.boundingBox(),
  437 |     ])
  438 |     expect((link?.y ?? 0) + (link?.height ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
  439 |       area.y + area.height,
  440 |     )
  441 |     expect(await stuck()).toBe(true)
  442 |   })
  443 | 
  444 |   test('390×844에서 보고서 작업 영역을 보고서 위에 두고, 가로 넘침 없이 인쇄와 내보내기 버튼을 첫 화면에 표시한다', async ({
  445 |     page,
  446 |   }) => {
  447 |     await page.setViewportSize({ width: 390, height: 844 })
  448 |     await openReport(page)
  449 | 
  450 |     const sheet = await boxOf(page, ['article', { name: '비용 검토 보고서' }])
  451 |     const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
  452 |     expect(actions.y + actions.height).toBeLessThanOrEqual(sheet.y)
  453 |     await expect(
  454 |       reportActions(page).getByRole('button', { name: 'JSON 내보내기' }),
> 455 |     ).toBeInViewport()
      |       ^ Error: expect(locator).toBeInViewport() failed
  456 |     const overflow = await page.evaluate(
  457 |       () =>
  458 |         document.documentElement.scrollWidth -
  459 |         document.documentElement.getBoundingClientRect().width,
  460 |     )
  461 |     expect(overflow).toBe(0)
  462 |   })
  463 | 
  464 |   test('임원 요약은 결론, 필요 예산, 절감액을 표시하고, A4 용지 1쪽으로 인쇄된다', async ({
  465 |     page,
  466 |   }) => {
  467 |     // Arrange
  468 |     await openReport(page)
  469 |     await reportActions(page).getByRole('link', { name: '임원 요약 1쪽 보기' }).click()
  470 |     const brief = page.getByRole('article', { name: '임원 요약' })
  471 |     await expect(brief).toBeVisible()
  472 | 
  473 |     // Act
  474 |     await page.emulateMedia({ media: 'print' })
  475 |     const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })
  476 | 
  477 |     // Assert
  478 |     await expect(brief.getByRole('region', { name: '결론', exact: true })).toBeVisible()
  479 |     await expect(brief.getByRole('region', { name: '필요 예산' })).toContainText('$')
  480 |     await expect(brief.getByRole('region', { name: '절감액' })).toBeVisible()
  481 |     await expect(brief).toContainText('가격 확인일')
  482 |     await expect(page.getByRole('complementary', { name: '임원 요약 작업' })).toBeHidden()
  483 |     const pages = pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []
  484 |     expect(pages).toHaveLength(1)
  485 |   })
  486 | 
  487 |   test('임원 요약에서 전체 보고서로 돌아가면 같은 계산 실행 ID의 보고서를 연다', async ({
  488 |     page,
  489 |   }) => {
  490 |     // Arrange
  491 |     await openReport(page)
  492 |     const record = await barRunId(page).textContent()
  493 |     await reportActions(page).getByRole('link', { name: '임원 요약 1쪽 보기' }).click()
  494 |     await expect(page.getByRole('article', { name: '임원 요약' })).toContainText(record ?? '')
  495 | 
  496 |     // Act
  497 |     await page
  498 |       .getByRole('complementary', { name: '임원 요약 작업' })
  499 |       .getByRole('link', { name: '전체 보고서 보기' })
  500 |       .click()
  501 | 
  502 |     // Assert
  503 |     await expect(reportArticle(page)).toBeVisible()
  504 |     await expect(barRunId(page)).toHaveText(record ?? '')
  505 |   })
  506 | })
  507 | 
```