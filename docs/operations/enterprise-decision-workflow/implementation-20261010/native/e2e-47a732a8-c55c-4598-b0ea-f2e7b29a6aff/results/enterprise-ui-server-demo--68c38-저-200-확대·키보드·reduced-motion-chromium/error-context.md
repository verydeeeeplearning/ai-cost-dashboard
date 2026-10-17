# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-server-demo\screens.spec.ts >> 11화면의 실제 브라우저 200% 확대·키보드·reduced motion
- Location: test\e2e\enterprise-ui-server-demo\screens.spec.ts:206:5

# Error details

```
Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --window-size=1440,900 --user-data-dir=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\docs\operations\enterprise-decision-workflow\implementation-20261010\native\e2e-47a732a8-c55c-4598-b0ea-f2e7b29a6aff\results\enterprise-ui-server-demo--68c38-저-200-확대·키보드·reduced-motion-chromium\zoom-profile --remote-debugging-pipe about:blank
  - <launched> pid=93552
  - [pid=93552] <gracefully close start>
  - [pid=93552] <process did exit: exitCode=0, signal=null>
  - [pid=93552] starting temporary directories cleanup
  - [pid=93552] finished temporary directories cleanup
  - [pid=93552] <gracefully close end>

```

# Test source

```ts
  107 |   await page.goto(paths[7][1])
  108 |   await expect(page.getByRole('button', { name: '시연 검토안 저장', exact: true })).toBeEnabled()
  109 |   await page.getByTestId('enterprise-load-reference').click()
  110 |   await page
  111 |     .getByRole('button', { name: '+ 선택한 항목으로 시연 검토안 저장', exact: true })
  112 |     .click()
  113 |   await expect(page.getByText(/시연 검토안을/)).toBeVisible()
  114 |   await page.goto(paths[8][1])
  115 |   await expect(page.getByRole('region', { name: '이 브라우저의 시연 검토안' })).toBeVisible()
  116 |   await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('합성 ACS 선택 이유')
  117 |   await page.getByRole('button', { name: '시연 선택 기록 저장' }).click()
  118 |   await expect(page.getByRole('region', { name: '저장된 시연 선택 기록' })).toContainText(
  119 |     '합성 ACS 선택 이유',
  120 |   )
  121 |   await page.getByRole('button', { name: '출력 미리보기' }).click()
  122 |   const report = page.getByRole('region', { name: 'AI 투자 검토서' })
  123 |   await expect(report).toContainText('10,000,000원')
  124 |   await expect(report).toContainText('130시간')
  125 |   await expect(report).toContainText('합성 ACS 선택 이유')
  126 |   await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('미저장 수정')
  127 |   await expect(report).not.toContainText('미저장 수정')
  128 |   await page.emulateMedia({ media: 'print' })
  129 |   await expect(page.getByRole('heading', { name: '조합 개요', exact: true })).not.toBeVisible()
  130 |   await expect(report).toBeVisible()
  131 |   await page.pdf({
  132 |     path: 'output/playwright/enterprise-ui/P01-frozen-review.pdf',
  133 |     format: 'A4',
  134 |     printBackground: true,
  135 |   })
  136 |   await page.screenshot({ path: 'output/playwright/enterprise-ui/P01-print.png', fullPage: true })
  137 | })
  138 | 
  139 | test('S11 합성 매출 확정·정정은 청구와 다른 저장 범위', async ({ page }) => {
  140 |   await page.goto(paths[10][1])
  141 |   await page.getByRole('button', { name: '합성 매출 예시 불러오기' }).click()
  142 |   await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 매출 확인')
  143 |   await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  144 |   await page.getByRole('button', { name: '시연 매출 저장 확인' }).click()
  145 |   await page.getByRole('button', { name: '시연 매출 저장', exact: true }).click()
  146 |   await expect(page.getByRole('table', { name: '불변 합성 매출 개정 이력' })).toContainText(
  147 |     '18,000,000',
  148 |   )
  149 |   await page.reload()
  150 |   await page.getByRole('button', { name: '현재 합성 매출 정정 시작' }).click()
  151 |   await page
  152 |     .getByRole('textbox', { name: '합성 매출 CSV' })
  153 |     .fill('sourceRecordKey,value\ndemo-product-revenue-assumed,17000000')
  154 |   await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 환불 가정 반영')
  155 |   await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  156 |   await page.getByRole('button', { name: '시연 매출 저장 확인' }).click()
  157 |   await page.getByRole('button', { name: '시연 매출 저장', exact: true }).click()
  158 |   await expect(
  159 |     page.getByRole('table', { name: '불변 합성 매출 개정 이력' }).getByRole('row'),
  160 |   ).toHaveCount(3)
  161 |   await expect(page.getByRole('table', { name: '불변 합성 매출 개정 이력' })).toContainText(
  162 |     '17,000,000',
  163 |   )
  164 | })
  165 | 
  166 | test('K07 다중 탭 충돌·K09 저장 실패에도 입력·미리보기를 보존', async ({ page, context }) => {
  167 |   const other = await context.newPage()
  168 |   await page.goto(paths[9][1])
  169 |   await other.goto(paths[9][1])
  170 |   for (const tab of [page, other]) {
  171 |     await tab.getByRole('button', { name: '합성 청구 예시 불러오기' }).click()
  172 |     await tab.getByRole('textbox', { name: '확정·정정 이유' }).fill('충돌 확인 합성 초안')
  173 |     await tab.getByRole('button', { name: '자료 미리보기' }).click()
  174 |     await tab.getByRole('button', { name: '시연 자료 확정 확인' }).click()
  175 |   }
  176 |   await page.getByRole('button', { name: '시연 확정 저장' }).click()
  177 |   await expect(page.getByRole('table', { name: '불변 합성 자료 개정 이력' })).toBeVisible()
  178 |   await other.getByRole('button', { name: '시연 확정 저장' }).click()
  179 |   await expect(other.getByRole('main').getByRole('alert')).toContainText('다른 탭')
  180 |   await other.getByRole('button', { name: '저장 취소', exact: true }).click()
  181 |   await expect(other.getByRole('textbox', { name: '확정·정정 이유' })).toHaveValue(
  182 |     '충돌 확인 합성 초안',
  183 |   )
  184 |   await expect(other.getByRole('textbox', { name: '합성 CSV 입력' })).toHaveValue(
  185 |     'sourceRecordKey,value\ndemo-api-oct,2000000',
  186 |   )
  187 |   await other.getByRole('button', { name: '최신 기록 다시 조회 · 입력 유지' }).click()
  188 |   await expect(
  189 |     other.getByRole('table', { name: '불변 합성 자료 개정 이력' }).getByRole('row'),
  190 |   ).toHaveCount(2)
  191 |   await other.close()
  192 |   await page.goto(paths[10][1])
  193 |   await page.getByRole('textbox', { name: '지원 조건' }).fill('저장 실패에도 유지할 지원 초안')
  194 |   await page.evaluate(() => {
  195 |     Storage.prototype.setItem = function () {
  196 |       throw new DOMException('quota', 'QuotaExceededError')
  197 |     }
  198 |   })
  199 |   await page.getByRole('button', { name: '시연 상품 조건 저장' }).click()
  200 |   await expect(page.getByRole('main').getByRole('alert')).toContainText('저장에 실패')
  201 |   await expect(page.getByRole('textbox', { name: '지원 조건' })).toHaveValue(
  202 |     '저장 실패에도 유지할 지원 초안',
  203 |   )
  204 | })
  205 | 
  206 | test('11화면의 실제 브라우저 200% 확대·키보드·reduced motion', async () => {
> 207 |   const context = await chromium.launchPersistentContext(test.info().outputPath('zoom-profile'), {
      |                   ^ Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
  208 |     headless: true,
  209 |     viewport: null,
  210 |     executablePath:
  211 |       'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  212 |     args: ['--window-size=1440,900'],
  213 |   })
  214 |   try {
  215 |     const page = context.pages()[0]!
  216 |     await page.goto('chrome://settings/appearance')
  217 |     await page.locator('select#zoomLevel').selectOption({ label: '200%' })
  218 |     await page.emulateMedia({ reducedMotion: 'reduce' })
  219 |     for (const [id, path] of paths) {
  220 |       await page.goto(`${uiOrigin}${path}`)
  221 |       await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  222 |       await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
  223 |       await expect
  224 |         .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  225 |         .toBe(true)
  226 |       if (id === 'S10' || id === 'S08')
  227 |         await page.screenshot({
  228 |           path: `output/playwright/enterprise-ui/${id}-zoom200.png`,
  229 |           fullPage: true,
  230 |         })
  231 |     }
  232 |     await page.goto(uiOrigin + paths[9][1])
  233 |     await page.keyboard.press('Tab')
  234 |     await page.keyboard.press('Enter')
  235 |     await expect(page.locator('main')).toBeVisible()
  236 |     await page.getByRole('button', { name: '합성 청구 예시 불러오기' }).click()
  237 |     await page.getByRole('textbox', { name: '확정·정정 이유' }).fill('200% 키보드 확인')
  238 |     await page.getByRole('button', { name: '자료 미리보기' }).click()
  239 |     const opener = page.getByRole('button', { name: '시연 자료 확정 확인' })
  240 |     await opener.focus()
  241 |     await page.keyboard.press('Enter')
  242 |     await expect(page.getByRole('dialog')).toBeVisible()
  243 |     await page.keyboard.press('Tab')
  244 |     await page.keyboard.press('Shift+Tab')
  245 |     await page.keyboard.press('Escape')
  246 |     await expect(page.getByRole('dialog')).not.toBeVisible()
  247 |     await expect(opener).toBeFocused()
  248 |   } finally {
  249 |     await context.close()
  250 |   }
  251 | })
  252 | 
```