import { test, expect } from '@playwright/test'

test('J09 J10 실제 크기·테마·근거 접근·움직임 감소를 확인합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const target = fixture.cases[0]
  const d02 =
    target.workspacePath +
    '?' +
    new URLSearchParams({
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      evaluationRunId: target.supplyChainEvaluationId,
      fingerprint: target.supplyChainFingerprint,
    })
  const routes = [
    { name: 's', path: fixture.s.portfolioPath, ready: '[data-testid="investment-revision"]' },
    { name: 'd02', path: d02, ready: '[aria-label="현재 확인된 범위"]' },
    { name: 'x01', path: fixture.s.x01Path, ready: 'figure[aria-label="비용 기준별 계획 총액"]' },
  ]
  const measurements: unknown[] = []
  for (const route of routes) {
    await page.goto(route.path)
    await expect(page.locator(route.ready)).toBeVisible()
    if (route.name === 'd02')
      await expect(
        page.getByRole('button', { name: '저장 기록 다시 열기', exact: true }),
      ).toBeEnabled()
    await page.addScriptTag({
      path: 'C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1/runtime/vendor/axe.min.js',
    })
    if (route.name === 's')
      await expect(
        page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }),
      ).toBeEnabled()
    for (const theme of ['light', 'dark'] as const) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page
          .getByRole('button', {
            name: theme === 'dark' ? '다크 모드' : '라이트 모드',
            exact: true,
          })
          .first()
          .click()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await expect
        .poll(
          () =>
            page.evaluate(
              () =>
                document
                  .getAnimations()
                  .filter(
                    (animation) =>
                      animation instanceof CSSTransition &&
                      animation.playState === 'running' &&
                      Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)),
                  ).length,
            ),
          { message: '테마 CSS 전환이 끝난 상태의 대비를 검사합니다.' },
        )
        .toBe(0)
      for (const width of [320, 390, 768, 1440, 1920]) {
        await page.setViewportSize({ width, height: 1000 })
        await expect(page.locator(route.ready)).toBeVisible()
        const dimensions = await page.evaluate(() => ({
          innerWidth,
          rootWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          scale: visualViewport?.scale,
          devicePixelRatio,
        }))
        measurements.push({ route: route.name, requestedWidth: width, theme, ...dimensions })
        expect(
          dimensions.scrollWidth,
          `${route.name}/${width}/${theme} 전체 가로 넘침`,
        ).toBeLessThanOrEqual(dimensions.innerWidth + 1)
        const accessibility = await page.evaluate(async () => {
          const api = (
            window as unknown as {
              axe: {
                run: (
                  node: Document,
                  config: unknown,
                ) => Promise<{ violations: unknown[]; incomplete: unknown[] }>
              }
            }
          ).axe
          return api.run(document, {
            runOnly: {
              type: 'tag',
              values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
            },
            resultTypes: ['violations', 'incomplete'],
          })
        })
        await testInfo.attach(`${route.name}-${theme}-${width}-axe`, {
          body: JSON.stringify(accessibility),
          contentType: 'application/json',
        })
        expect(accessibility.violations, `${route.name}/${width}/${theme} axe 위반`).toEqual([])
        await page.screenshot({ path: testInfo.outputPath(`${route.name}-${theme}-${width}.png`) })
      }
    }
  }
  await page.goto(d02)
  await expect(page.locator('[aria-label="현재 확인된 범위"]')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const action = page.getByRole('button', { name: '현재 안건 다시 조회', exact: true })
  await action.scrollIntoViewIfNeeded()
  const bounds = await action.boundingBox()
  expect(bounds).not.toBeNull()
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2)
  await page.mouse.down()
  const reduced = await action.evaluate((element) => ({
    transform: getComputedStyle(element).transform,
    transitionDuration: getComputedStyle(element).transitionDuration,
    motionPreference: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }))
  expect(reduced.transform).toBe('none')
  expect(reduced.motionPreference).toBe(true)
  await page.mouse.up()
  await expect(action).toBeEnabled()
  const next = page
    .getByRole('region', { name: '다음 확인', exact: true })
    .getByRole('button')
    .first()
  await next.focus()
  await next.press('Enter')
  const drawer = page.getByRole('dialog')
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(next).toBeFocused()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Accessibility.enable')
  const accessibility = await cdp.send('Accessibility.getFullAXTree')
  await testInfo.attach('browser-accessibility-tree', {
    body: JSON.stringify(accessibility),
    contentType: 'application/json',
  })
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
  const zoom = await page.evaluate(() => ({
    method: 'browser-compositor-page-scale',
    visualScale: visualViewport?.scale,
    cssViewport: innerWidth,
    visualWidth: visualViewport?.width,
  }))
  expect(zoom.visualScale).toBe(2)
  await page.screenshot({ path: testInfo.outputPath('d02-browser-page-scale-200.png') })
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  await cdp.detach()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByTestId('supply-chain-comparison')).toBeVisible()
  await expect(page.getByText('합성 자료에 의존한 검토', { exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('d02-print.png'), fullPage: true })
  await testInfo.attach('viewport-and-motion-proof', {
    body: JSON.stringify({ measurements, reduced, zoom, desktopBrowserZoomNotAsserted: true }),
    contentType: 'application/json',
  })
})

test('J10 D03·D04·공개 분석·Main의 설명과 공통 셸을 유지합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const value = fixture.cases[0]
  const query = new URLSearchParams({
    dataMode: 'demo',
    contractVersion: 'token-supply-chain/1',
    evaluationRunId: value.supplyChainEvaluationId,
    fingerprint: value.supplyChainFingerprint,
  })
  const review = `/enterprise/${fixture.scope.organizationId}/decision-cases/${value.caseId}/review?${query}`
  const followup =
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
  const routes = [
    { name: 'd03', path: review, ready: 'section[aria-label="결정 전에 확인할 정보"]' },
    { name: 'd04', path: followup, ready: 'section[aria-label="고정 예상과 실제 관측"]' },
    { name: 'public', path: '/enterprise/demo/analysis?tab=models', ready: 'main' },
    { name: 'main', path: '/models', ready: 'main' },
  ]
  const evidence = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const route of routes) {
    const response = await page.goto(route.path)
    expect(response?.ok()).toBe(true)
    await expect(page.locator(route.ready).first()).toBeVisible()
    if (route.name === 'd04') {
      await expect(page.getByText('공동 충족 업무당 원가', { exact: true })).toBeVisible()
      await expect(page.getByText(/실제 고객 실측 아님/).first()).toBeVisible()
    }
    for (const theme of ['light', 'dark'] as const) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
        const switcher = page
          .getByRole('button', {
            name: theme === 'dark' ? '다크 모드' : '라이트 모드',
            exact: true,
          })
          .first()
        await switcher.focus()
        await switcher.press('Enter')
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect(
          page
            .getByRole('button', {
              name: theme === 'dark' ? '라이트 모드' : '다크 모드',
              exact: true,
            })
            .first(),
        ).toBeFocused()
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      for (const width of [390, 1536, 2560]) {
        await page.setViewportSize({ width, height: 1000 })
        await expect(page.locator(route.ready).first()).toBeVisible()
        const control = page
          .getByRole('button', {
            name: theme === 'dark' ? '라이트 모드' : '다크 모드',
            exact: true,
          })
          .first()
        await control.scrollIntoViewIfNeeded()
        const bounds = await control.boundingBox()
        expect(bounds).not.toBeNull()
        await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2)
        await page.mouse.down()
        let active
        try {
          active = await control.evaluate((element) => ({
            active: element.matches(':active'),
            transform: getComputedStyle(element).transform,
            transitionDuration: getComputedStyle(element).transitionDuration,
            animationDuration: getComputedStyle(element).animationDuration,
            reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          }))
          expect(active.active).toBe(true)
          expect(active.transform).toBe('none')
          expect(active.reducedMotion).toBe(true)
        } finally {
          // 버튼 밖에서 놓아 측정이 테마를 다시 전환하지 않게 합니다.
          await page.mouse.move(0, 0)
          await page.mouse.up()
        }
        await expect(control).toBeEnabled()
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        const measured = await page.evaluate(() => ({
          innerWidth,
          rootWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          theme: document.documentElement.dataset.theme,
        }))
        expect(measured.innerWidth).toBe(width)
        expect(measured.scrollWidth).toBeLessThanOrEqual(measured.innerWidth + 1)
        evidence.push({
          route: route.name,
          requestedWidth: width,
          ...measured,
          themeControl: {
            bounds,
            active,
            motionScope:
              '실제 누름 상태의 transform과 감소 설정을 검증하며 전환 시간은 원값을 기록합니다.',
          },
        })
        await page.screenshot({ path: testInfo.outputPath(`${route.name}-${theme}-${width}.png`) })
      }
    }
  }
  await testInfo.attach('common-shell-proof', {
    body: JSON.stringify(evidence),
    contentType: 'application/json',
  })
})

test('UXA-048 비활성 저장의 이유를 키보드와 터치로 읽고 명령을 실행하지 않습니다', async ({
  page,
  request,
  browser,
}, testInfo) => {
  const before = await (await request.get('/__fixture/witness')).json()
  const route = '/enterprise/synthetic-server/screens/resources'
  const saveName = '서버 자원 개정 저장'
  const reloadName = '현재 권한으로 자원 다시 조회'
  const reasonText = '이름을 입력하세요.'
  const writes: string[] = []
  page.on('request', (value) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(value.method()))
      writes.push(`${value.method()} ${new URL(value.url()).pathname}`)
  })
  await page.goto(route)
  const field = page.getByLabel('자원 이름', { exact: true })
  await expect(field).toBeEnabled()
  await field.fill('')
  const save = page.getByRole('button', { name: saveName, exact: true })
  await expect(save).toBeDisabled()
  const reasonId = await save.getAttribute('aria-describedby')
  expect(reasonId).toBeTruthy()
  const reason = page.locator(`[id="${reasonId}"]`)
  await expect(reason).toHaveText(reasonText)
  await expect(reason).toBeVisible()
  const reload = page.getByRole('button', { name: reloadName, exact: true })
  await reload.scrollIntoViewIfNeeded()
  await reload.focus()
  const focus = async () =>
    page.evaluate(() => {
      const element = document.activeElement
      return {
        tag: element?.tagName,
        id: element?.id,
        label: element?.getAttribute('aria-label'),
        text: element?.textContent?.trim(),
        disabled: element instanceof HTMLButtonElement && element.disabled,
      }
    })
  const keyboardFocus = [await focus()]
  await reload.press('Shift+Tab')
  await expect(save).not.toBeFocused()
  keyboardFocus.push(await focus())
  await page.keyboard.press('Tab')
  await expect(reload).toBeFocused()
  keyboardFocus.push(await focus())
  await expect(reason).toBeVisible()
  const keyboardBox = await reason.boundingBox()
  const keyboardViewport = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: innerHeight,
  }))
  expect(keyboardBox).not.toBeNull()
  expect(keyboardBox!.x).toBeGreaterThanOrEqual(0)
  expect(keyboardBox!.y).toBeGreaterThanOrEqual(0)
  expect(keyboardBox!.x + keyboardBox!.width).toBeLessThanOrEqual(keyboardViewport.width + 1)
  expect(keyboardBox!.y + keyboardBox!.height).toBeLessThanOrEqual(keyboardViewport.height + 1)
  await page.screenshot({
    path: testInfo.outputPath('disabled-reason-keyboard.png'),
    fullPage: true,
  })

  const touchContext = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    extraHTTPHeaders: testInfo.project.use.extraHTTPHeaders,
    storageState: await page.context().storageState(),
  })
  let touchProof
  try {
    const touch = await touchContext.newPage()
    touch.on('request', (value) => {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(value.method()))
        writes.push(`${value.method()} ${new URL(value.url()).pathname}`)
    })
    await touch.goto(route)
    await expect(touch.getByLabel('자원 이름', { exact: true })).toBeEnabled()
    await touch.getByLabel('자원 이름', { exact: true }).fill('')
    const touchSave = touch.getByRole('button', { name: saveName, exact: true })
    await expect(touchSave).toBeDisabled()
    const touchReasonId = await touchSave.getAttribute('aria-describedby')
    expect(touchReasonId).toBeTruthy()
    const touchReason = touch.locator(`[id="${touchReasonId}"]`)
    await expect(touchReason).toHaveText(reasonText)
    await touchSave.scrollIntoViewIfNeeded()
    await expect(touchReason).toBeVisible()
    const buttonBox = await touchSave.boundingBox()
    expect(buttonBox).not.toBeNull()
    await touch.touchscreen.tap(
      buttonBox!.x + buttonBox!.width / 2,
      buttonBox!.y + buttonBox!.height / 2,
    )
    await expect(touchSave).toBeDisabled()
    await expect(touchReason).toHaveText(reasonText)
    const box = await touchReason.boundingBox()
    const viewport = await touch.evaluate(() => ({
      width: document.documentElement.clientWidth,
      height: innerHeight,
      maxTouchPoints: navigator.maxTouchPoints,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
    }))
    expect(viewport.width).toBe(390)
    expect(viewport.maxTouchPoints).toBeGreaterThan(0)
    expect(viewport.coarsePointer).toBe(true)
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1)
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1)
    touchProof = { reasonId: touchReasonId, reasonText, box, buttonBox, viewport }
    await touch.screenshot({
      path: testInfo.outputPath('disabled-reason-touch.png'),
      fullPage: true,
    })
  } finally {
    await touchContext.close()
  }
  expect(writes).toEqual([])
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.sameDatabase).toBe(true)
  expect(after.after).toEqual(before.after)
  await testInfo.attach('disabled-reason-input-proof', {
    body: JSON.stringify({
      reasonId,
      reasonText,
      keyboardBox,
      keyboardViewport,
      keyboardFocus,
      touchProof,
      writes,
      before: before.after,
      after: after.after,
    }),
    contentType: 'application/json',
  })
})
