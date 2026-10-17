# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-server-demo\followup.spec.ts >> 후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀
- Location: test\e2e\enterprise-ui-server-demo\followup.spec.ts:221:5

# Error details

```
Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --window-size=1440,900 --user-data-dir=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\docs\operations\enterprise-decision-workflow\implementation-20261010\native\e2e-47a732a8-c55c-4598-b0ea-f2e7b29a6aff\results\enterprise-ui-server-demo--6faad-0-·Tab-ShiftTab·모바일-폭·초점-복귀-chromium\followup-zoom --remote-debugging-pipe about:blank
  - <launched> pid=62260
  - [pid=62260] <gracefully close start>
  - [pid=62260] <process did exit: exitCode=0, signal=null>
  - [pid=62260] starting temporary directories cleanup
  - [pid=62260] finished temporary directories cleanup
  - [pid=62260] <gracefully close end>

```

# Test source

```ts
  122 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
  123 |     2,
  124 |   )
  125 |   await panel.getByLabel('재투입 대상 업무').fill('두번째 지원')
  126 |   await panel.getByRole('button', { name: '재투입 계획 미리보기' }).click()
  127 |   await expect(panel.getByRole('alert')).toContainText('중복 배정')
  128 |   expect(await generation(page, 'OPS-MONTH')).toBe(1)
  129 |   await panel.getByRole('button', { name: '배정 확인 기록' }).click()
  130 |   await page.getByRole('button', { name: '합성 단계 근거 불러오기' }).click()
  131 |   await page.getByRole('button', { name: '취소', exact: true }).click()
  132 |   expect(await generation(page, 'OPS-MONTH')).toBe(1)
  133 |   for (const button of ['배정 확인 기록', '실행 기록', '합성 관측 기록']) {
  134 |     await panel.getByRole('button', { name: button, exact: true }).click()
  135 |     await expect(page.getByRole('button', { name: '합성 단계 저장' })).toBeDisabled()
  136 |     await page.getByRole('button', { name: '합성 단계 근거 불러오기' }).click()
  137 |     if (button === '합성 관측 기록') {
  138 |       await expect(page.getByRole('button', { name: '합성 단계 저장' })).toBeDisabled()
  139 |       await page
  140 |         .getByRole('checkbox', { name: '실제 고객 실측이 아닌 합성 관측임을 확인했습니다.' })
  141 |         .check()
  142 |     }
  143 |     await page.getByRole('button', { name: '합성 단계 저장' }).dblclick()
  144 |     await expect(page.getByRole('dialog')).not.toBeVisible()
  145 |   }
  146 |   expect(await generation(page, 'OPS-MONTH')).toBe(4)
  147 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
  148 |     5,
  149 |   )
  150 |   await expect(panel.getByRole('table', { name: '재투입 단계별 합계' })).toContainText('4,800')
  151 |   await page.reload()
  152 |   await page.getByRole('tab', { name: '재투입 계획', exact: true }).click()
  153 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' })).toContainText('합성 관측')
  154 |   await page.screenshot({
  155 |     path: 'output/playwright/enterprise-ui/followup-redeployment-mobile.png',
  156 |     fullPage: true,
  157 |   })
  158 | })
  159 | test('TC 원장·현금·공급 검토 저장·공개 출처·0분모·키보드 상세', async ({ page }) => {
  160 |   await page.setViewportSize({ width: 1440, height: 900 })
  161 |   await page.goto(economics)
  162 |   const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  163 |   await expect(panel).toContainText('부분합 45,000,000원')
  164 |   await panel.getByLabel('TC 월 인력비 가정 (원)').fill('9000000')
  165 |   await panel.getByLabel('TC 교육·전환 월 원가 가정 (원)').fill('500000')
  166 |   await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  167 |   await expect(panel).toContainText('54,500,000원')
  168 |   const detail = panel.getByRole('button', { name: '합성 행 상세 · GPU 임대' })
  169 |   await detail.click()
  170 |   await page.keyboard.press('Escape')
  171 |   await expect(detail).toBeFocused()
  172 |   await panel.getByLabel('TC 비용 기준').selectOption('nominal_cash')
  173 |   await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  174 |   await expect(panel).toContainText('82,000,000원')
  175 |   await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  176 |   await panel.getByLabel('합성 공급 검토 대상').selectOption('DEMO-B')
  177 |   await panel.getByRole('button', { name: 'TC 시연 검토 저장 · 브라우저' }).dblclick()
  178 |   await expect(panel).toContainText('저장된 TC 시연 검토 · DEMO-B')
  179 |   expect(await generation(page, 'TC-DETAIL')).toBe(1)
  180 |   await page.reload()
  181 |   await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  182 |   await expect(panel.getByLabel('합성 공급 검토 대상')).toHaveValue('DEMO-B')
  183 |   await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  184 |   await expect(panel).toContainText('inferencex-2026-09-29')
  185 |   await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  186 |   expect(
  187 |     await panel.getByRole('link', { name: '고정 자료 출처 요청 URL' }).getAttribute('href'),
  188 |   ).toMatch(/^https:\/\//)
  189 |   await page.screenshot({
  190 |     path: 'output/playwright/enterprise-ui/followup-technical-desktop.png',
  191 |     fullPage: true,
  192 |   })
  193 |   await page.setViewportSize({ width: 320, height: 844 })
  194 |   await expect
  195 |     .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  196 |     .toBe(true)
  197 |   await page.screenshot({
  198 |     path: 'output/playwright/enterprise-ui/followup-technical-mobile.png',
  199 |     fullPage: true,
  200 |   })
  201 |   await panel.getByRole('tab', { name: 'Goodput·업무 결과', exact: true }).click()
  202 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('0')
  203 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  204 |   await expect(panel).toContainText('미산정 / 고유 동시 통과 건')
  205 |   await expect(panel).toContainText('82,000,000원')
  206 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('101')
  207 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  208 |   await expect(panel.getByRole('alert')).toContainText('0~100%')
  209 |   await expect(panel.getByRole('button', { name: 'TC 시연 검토 저장 · 브라우저' })).toBeDisabled()
  210 |   await page.setViewportSize({ width: 320, height: 844 })
  211 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('90')
  212 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  213 |   await expect
  214 |     .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  215 |     .toBe(true)
  216 |   await page.screenshot({
  217 |     path: 'output/playwright/enterprise-ui/followup-goodput-mobile.png',
  218 |     fullPage: true,
  219 |   })
  220 | })
  221 | test('후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀', async ({}, info) => {
> 222 |   const ctx = await chromium.launchPersistentContext(info.outputPath('followup-zoom'), {
      |               ^ Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
  223 |     headless: true,
  224 |     viewport: null,
  225 |     executablePath:
  226 |       'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  227 |     args: ['--window-size=1440,900'],
  228 |   })
  229 |   const page = ctx.pages()[0] ?? (await ctx.newPage())
  230 |   await page.goto('chrome://settings/appearance')
  231 |   await page.locator('select#zoomLevel').selectOption({ label: '200%' })
  232 |   for (const route of [contract, operations, economics]) {
  233 |     await page.goto(`${uiOrigin}${route}`)
  234 |     await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
  235 |     await expect
  236 |       .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  237 |       .toBe(true)
  238 |   }
  239 |   await page.goto(`${uiOrigin}${operations}`)
  240 |   for (const tab of ['수요 정책', '재투입 계획']) {
  241 |     await page.getByRole('button', { name: tab, exact: true }).click()
  242 |     await expect
  243 |       .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  244 |       .toBe(true)
  245 |   }
  246 |   await page.goto(`${uiOrigin}${economics}`)
  247 |   const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  248 |   await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  249 |   await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  250 |   await page.keyboard.press('Tab')
  251 |   await page.keyboard.press('Shift+Tab')
  252 |   await page.screenshot({
  253 |     path: 'output/playwright/enterprise-ui/followup-zoom-200.png',
  254 |     fullPage: true,
  255 |   })
  256 |   await ctx.close()
  257 | })
  258 | 
```