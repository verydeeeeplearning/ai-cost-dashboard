# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui\followup.spec.ts >> 후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀
- Location: test\e2e\enterprise-ui\followup.spec.ts:219:5

# Error details

```
Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --window-size=1440,900 --user-data-dir=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\docs\operations\enterprise-decision-workflow\implementation-20261010\native\e2e-47a732a8-c55c-4598-b0ea-f2e7b29a6aff\results\enterprise-ui-followup-후속--8a427-0-·Tab-ShiftTab·모바일-폭·초점-복귀-chromium\followup-zoom --remote-debugging-pipe about:blank
  - <launched> pid=80848
  - [pid=80848] <gracefully close start>
  - [pid=80848][err] [1012/124802.138:ERROR:third_party\crashpad\crashpad\util\win\registration_protocol_win.cc:136] TransactNamedPipe: 파이프가 끝났습니다. (0x6D)
  - [pid=80848] <process did exit: exitCode=0, signal=null>
  - [pid=80848] starting temporary directories cleanup
  - [pid=80848] finished temporary directories cleanup
  - [pid=80848] <gracefully close end>

```

# Test source

```ts
  120 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
  121 |     2,
  122 |   )
  123 |   await panel.getByLabel('재투입 대상 업무').fill('두번째 지원')
  124 |   await panel.getByRole('button', { name: '재투입 계획 미리보기' }).click()
  125 |   await expect(panel.getByRole('alert')).toContainText('중복 배정')
  126 |   expect(await generation(page, 'OPS-MONTH')).toBe(1)
  127 |   await panel.getByRole('button', { name: '배정 확인 기록' }).click()
  128 |   await page.getByRole('button', { name: '합성 단계 근거 불러오기' }).click()
  129 |   await page.getByRole('button', { name: '취소', exact: true }).click()
  130 |   expect(await generation(page, 'OPS-MONTH')).toBe(1)
  131 |   for (const button of ['배정 확인 기록', '실행 기록', '합성 관측 기록']) {
  132 |     await panel.getByRole('button', { name: button, exact: true }).click()
  133 |     await expect(page.getByRole('button', { name: '합성 단계 저장' })).toBeDisabled()
  134 |     await page.getByRole('button', { name: '합성 단계 근거 불러오기' }).click()
  135 |     if (button === '합성 관측 기록') {
  136 |       await expect(page.getByRole('button', { name: '합성 단계 저장' })).toBeDisabled()
  137 |       await page
  138 |         .getByRole('checkbox', { name: '실제 고객 실측이 아닌 합성 관측임을 확인했습니다.' })
  139 |         .check()
  140 |     }
  141 |     await page.getByRole('button', { name: '합성 단계 저장' }).dblclick()
  142 |     await expect(page.getByRole('dialog')).not.toBeVisible()
  143 |   }
  144 |   expect(await generation(page, 'OPS-MONTH')).toBe(4)
  145 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
  146 |     5,
  147 |   )
  148 |   await expect(panel.getByRole('table', { name: '재투입 단계별 합계' })).toContainText('4,800')
  149 |   await page.reload()
  150 |   await page.getByRole('tab', { name: '재투입 계획', exact: true }).click()
  151 |   await expect(panel.getByRole('table', { name: '재투입 사건 이력' })).toContainText('합성 관측')
  152 |   await page.screenshot({
  153 |     path: 'output/playwright/enterprise-ui/followup-redeployment-mobile.png',
  154 |     fullPage: true,
  155 |   })
  156 | })
  157 | test('TC 원장·현금·공급 검토 저장·공개 출처·0분모·키보드 상세', async ({ page }) => {
  158 |   await page.setViewportSize({ width: 1440, height: 900 })
  159 |   await page.goto(economics)
  160 |   const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  161 |   await expect(panel).toContainText('부분합 45,000,000원')
  162 |   await panel.getByLabel('TC 월 인력비 가정 (원)').fill('9000000')
  163 |   await panel.getByLabel('TC 교육·전환 월 원가 가정 (원)').fill('500000')
  164 |   await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  165 |   await expect(panel).toContainText('54,500,000원')
  166 |   const detail = panel.getByRole('button', { name: '합성 행 상세 · GPU 임대' })
  167 |   await detail.click()
  168 |   await page.keyboard.press('Escape')
  169 |   await expect(detail).toBeFocused()
  170 |   await panel.getByLabel('TC 비용 기준').selectOption('nominal_cash')
  171 |   await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  172 |   await expect(panel).toContainText('82,000,000원')
  173 |   await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  174 |   await panel.getByLabel('합성 공급 검토 대상').selectOption('DEMO-B')
  175 |   await panel.getByRole('button', { name: 'TC 시연 검토 저장 · 브라우저' }).dblclick()
  176 |   await expect(panel).toContainText('저장된 TC 시연 검토 · DEMO-B')
  177 |   expect(await generation(page, 'TC-DETAIL')).toBe(1)
  178 |   await page.reload()
  179 |   await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  180 |   await expect(panel.getByLabel('합성 공급 검토 대상')).toHaveValue('DEMO-B')
  181 |   await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  182 |   await expect(panel).toContainText('inferencex-2026-09-29')
  183 |   await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  184 |   expect(
  185 |     await panel.getByRole('link', { name: '고정 자료 출처 요청 URL' }).getAttribute('href'),
  186 |   ).toMatch(/^https:\/\//)
  187 |   await page.screenshot({
  188 |     path: 'output/playwright/enterprise-ui/followup-technical-desktop.png',
  189 |     fullPage: true,
  190 |   })
  191 |   await page.setViewportSize({ width: 320, height: 844 })
  192 |   await expect
  193 |     .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  194 |     .toBe(true)
  195 |   await page.screenshot({
  196 |     path: 'output/playwright/enterprise-ui/followup-technical-mobile.png',
  197 |     fullPage: true,
  198 |   })
  199 |   await panel.getByRole('tab', { name: 'Goodput·업무 결과', exact: true }).click()
  200 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('0')
  201 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  202 |   await expect(panel).toContainText('미산정 / 고유 동시 통과 건')
  203 |   await expect(panel).toContainText('82,000,000원')
  204 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('101')
  205 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  206 |   await expect(panel.getByRole('alert')).toContainText('0~100%')
  207 |   await expect(panel.getByRole('button', { name: 'TC 시연 검토 저장 · 브라우저' })).toBeDisabled()
  208 |   await page.setViewportSize({ width: 320, height: 844 })
  209 |   await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('90')
  210 |   await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  211 |   await expect
  212 |     .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  213 |     .toBe(true)
  214 |   await page.screenshot({
  215 |     path: 'output/playwright/enterprise-ui/followup-goodput-mobile.png',
  216 |     fullPage: true,
  217 |   })
  218 | })
  219 | test('후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀', async ({}, info) => {
> 220 |   const ctx = await chromium.launchPersistentContext(info.outputPath('followup-zoom'), {
      |               ^ Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
  221 |     headless: true,
  222 |     viewport: null,
  223 |     executablePath:
  224 |       'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  225 |     args: ['--window-size=1440,900'],
  226 |   })
  227 |   const page = ctx.pages()[0] ?? (await ctx.newPage())
  228 |   await page.goto('chrome://settings/appearance')
  229 |   await page.locator('select#zoomLevel').selectOption({ label: '200%' })
  230 |   for (const route of [contract, operations, economics]) {
  231 |     await page.goto(`http://127.0.0.1:3184${route}`)
  232 |     await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
  233 |     await expect
  234 |       .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  235 |       .toBe(true)
  236 |   }
  237 |   await page.goto(`http://127.0.0.1:3184${operations}`)
  238 |   for (const tab of ['수요 정책', '재투입 계획']) {
  239 |     await page.getByRole('button', { name: tab, exact: true }).click()
  240 |     await expect
  241 |       .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  242 |       .toBe(true)
  243 |   }
  244 |   await page.goto(`http://127.0.0.1:3184${economics}`)
  245 |   const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  246 |   await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  247 |   await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  248 |   await page.keyboard.press('Tab')
  249 |   await page.keyboard.press('Shift+Tab')
  250 |   await page.screenshot({
  251 |     path: 'output/playwright/enterprise-ui/followup-zoom-200.png',
  252 |     fullPage: true,
  253 |   })
  254 |   await ctx.close()
  255 | })
  256 | 
```