# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui\screens.spec.ts >> 11화면의 실제 브라우저 200% 확대·키보드·reduced motion
- Location: test\e2e\enterprise-ui\screens.spec.ts:204:5

# Error details

```
Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --window-size=1440,900 --user-data-dir=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\docs\operations\enterprise-decision-workflow\implementation-20261010\native\e2e-47a732a8-c55c-4598-b0ea-f2e7b29a6aff\results\enterprise-ui-screens-11화면-310d9-저-200-확대·키보드·reduced-motion-chromium\zoom-profile --remote-debugging-pipe about:blank
  - <launched> pid=64568
  - [pid=64568] <gracefully close start>
  - [pid=64568] <process did exit: exitCode=0, signal=null>
  - [pid=64568] starting temporary directories cleanup
  - [pid=64568] finished temporary directories cleanup
  - [pid=64568] <gracefully close end>

```

# Test source

```ts
  105 |   await page.goto(paths[7][1])
  106 |   await expect(page.getByRole('button', { name: '시연 검토안 저장', exact: true })).toBeEnabled()
  107 |   await page.getByTestId('enterprise-load-reference').click()
  108 |   await page
  109 |     .getByRole('button', { name: '+ 선택한 항목으로 시연 검토안 저장', exact: true })
  110 |     .click()
  111 |   await expect(page.getByText(/시연 검토안을/)).toBeVisible()
  112 |   await page.goto(paths[8][1])
  113 |   await expect(page.getByRole('region', { name: '이 브라우저의 시연 검토안' })).toBeVisible()
  114 |   await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('합성 ACS 선택 이유')
  115 |   await page.getByRole('button', { name: '시연 선택 기록 저장' }).click()
  116 |   await expect(page.getByRole('region', { name: '저장된 시연 선택 기록' })).toContainText(
  117 |     '합성 ACS 선택 이유',
  118 |   )
  119 |   await page.getByRole('button', { name: '출력 미리보기' }).click()
  120 |   const report = page.getByRole('region', { name: 'AI 투자 검토서' })
  121 |   await expect(report).toContainText('10,000,000원')
  122 |   await expect(report).toContainText('130시간')
  123 |   await expect(report).toContainText('합성 ACS 선택 이유')
  124 |   await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('미저장 수정')
  125 |   await expect(report).not.toContainText('미저장 수정')
  126 |   await page.emulateMedia({ media: 'print' })
  127 |   await expect(page.getByRole('heading', { name: '조합 개요', exact: true })).not.toBeVisible()
  128 |   await expect(report).toBeVisible()
  129 |   await page.pdf({
  130 |     path: 'output/playwright/enterprise-ui/P01-frozen-review.pdf',
  131 |     format: 'A4',
  132 |     printBackground: true,
  133 |   })
  134 |   await page.screenshot({ path: 'output/playwright/enterprise-ui/P01-print.png', fullPage: true })
  135 | })
  136 | 
  137 | test('S11 합성 매출 확정·정정은 청구와 다른 저장 범위', async ({ page }) => {
  138 |   await page.goto(paths[10][1])
  139 |   await page.getByRole('button', { name: '합성 매출 예시 불러오기' }).click()
  140 |   await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 매출 확인')
  141 |   await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  142 |   await page.getByRole('button', { name: '시연 매출 저장 확인' }).click()
  143 |   await page.getByRole('button', { name: '시연 매출 저장', exact: true }).click()
  144 |   await expect(page.getByRole('table', { name: '불변 합성 매출 개정 이력' })).toContainText(
  145 |     '18,000,000',
  146 |   )
  147 |   await page.reload()
  148 |   await page.getByRole('button', { name: '현재 합성 매출 정정 시작' }).click()
  149 |   await page
  150 |     .getByRole('textbox', { name: '합성 매출 CSV' })
  151 |     .fill('sourceRecordKey,value\ndemo-product-revenue-assumed,17000000')
  152 |   await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 환불 가정 반영')
  153 |   await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  154 |   await page.getByRole('button', { name: '시연 매출 저장 확인' }).click()
  155 |   await page.getByRole('button', { name: '시연 매출 저장', exact: true }).click()
  156 |   await expect(
  157 |     page.getByRole('table', { name: '불변 합성 매출 개정 이력' }).getByRole('row'),
  158 |   ).toHaveCount(3)
  159 |   await expect(page.getByRole('table', { name: '불변 합성 매출 개정 이력' })).toContainText(
  160 |     '17,000,000',
  161 |   )
  162 | })
  163 | 
  164 | test('K07 다중 탭 충돌·K09 저장 실패에도 입력·미리보기를 보존', async ({ page, context }) => {
  165 |   const other = await context.newPage()
  166 |   await page.goto(paths[9][1])
  167 |   await other.goto(paths[9][1])
  168 |   for (const tab of [page, other]) {
  169 |     await tab.getByRole('button', { name: '합성 청구 예시 불러오기' }).click()
  170 |     await tab.getByRole('textbox', { name: '확정·정정 이유' }).fill('충돌 확인 합성 초안')
  171 |     await tab.getByRole('button', { name: '자료 미리보기' }).click()
  172 |     await tab.getByRole('button', { name: '시연 자료 확정 확인' }).click()
  173 |   }
  174 |   await page.getByRole('button', { name: '시연 확정 저장' }).click()
  175 |   await expect(page.getByRole('table', { name: '불변 합성 자료 개정 이력' })).toBeVisible()
  176 |   await other.getByRole('button', { name: '시연 확정 저장' }).click()
  177 |   await expect(other.getByRole('main').getByRole('alert')).toContainText('다른 탭')
  178 |   await other.getByRole('button', { name: '저장 취소', exact: true }).click()
  179 |   await expect(other.getByRole('textbox', { name: '확정·정정 이유' })).toHaveValue(
  180 |     '충돌 확인 합성 초안',
  181 |   )
  182 |   await expect(other.getByRole('textbox', { name: '합성 CSV 입력' })).toHaveValue(
  183 |     'sourceRecordKey,value\ndemo-api-oct,2000000',
  184 |   )
  185 |   await other.getByRole('button', { name: '최신 기록 다시 조회 · 입력 유지' }).click()
  186 |   await expect(
  187 |     other.getByRole('table', { name: '불변 합성 자료 개정 이력' }).getByRole('row'),
  188 |   ).toHaveCount(2)
  189 |   await other.close()
  190 |   await page.goto(paths[10][1])
  191 |   await page.getByRole('textbox', { name: '지원 조건' }).fill('저장 실패에도 유지할 지원 초안')
  192 |   await page.evaluate(() => {
  193 |     Storage.prototype.setItem = function () {
  194 |       throw new DOMException('quota', 'QuotaExceededError')
  195 |     }
  196 |   })
  197 |   await page.getByRole('button', { name: '시연 상품 조건 저장' }).click()
  198 |   await expect(page.getByRole('main').getByRole('alert')).toContainText('저장에 실패')
  199 |   await expect(page.getByRole('textbox', { name: '지원 조건' })).toHaveValue(
  200 |     '저장 실패에도 유지할 지원 초안',
  201 |   )
  202 | })
  203 | 
  204 | test('11화면의 실제 브라우저 200% 확대·키보드·reduced motion', async () => {
> 205 |   const context = await chromium.launchPersistentContext(test.info().outputPath('zoom-profile'), {
      |                   ^ Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
  206 |     headless: true,
  207 |     viewport: null,
  208 |     executablePath:
  209 |       'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  210 |     args: ['--window-size=1440,900'],
  211 |   })
  212 |   try {
  213 |     const page = context.pages()[0]!
  214 |     await page.goto('chrome://settings/appearance')
  215 |     await page.locator('select#zoomLevel').selectOption({ label: '200%' })
  216 |     await page.emulateMedia({ reducedMotion: 'reduce' })
  217 |     for (const [id, path] of paths) {
  218 |       await page.goto(`http://127.0.0.1:3184${path}`)
  219 |       await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  220 |       await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
  221 |       await expect
  222 |         .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  223 |         .toBe(true)
  224 |       if (id === 'S10' || id === 'S08')
  225 |         await page.screenshot({
  226 |           path: `output/playwright/enterprise-ui/${id}-zoom200.png`,
  227 |           fullPage: true,
  228 |         })
  229 |     }
  230 |     await page.goto('http://127.0.0.1:3184' + paths[9][1])
  231 |     await page.keyboard.press('Tab')
  232 |     await page.keyboard.press('Enter')
  233 |     await expect(page.locator('main')).toBeVisible()
  234 |     await page.getByRole('button', { name: '합성 청구 예시 불러오기' }).click()
  235 |     await page.getByRole('textbox', { name: '확정·정정 이유' }).fill('200% 키보드 확인')
  236 |     await page.getByRole('button', { name: '자료 미리보기' }).click()
  237 |     const opener = page.getByRole('button', { name: '시연 자료 확정 확인' })
  238 |     await opener.focus()
  239 |     await page.keyboard.press('Enter')
  240 |     await expect(page.getByRole('dialog')).toBeVisible()
  241 |     await page.keyboard.press('Tab')
  242 |     await page.keyboard.press('Shift+Tab')
  243 |     await page.keyboard.press('Escape')
  244 |     await expect(page.getByRole('dialog')).not.toBeVisible()
  245 |     await expect(opener).toBeFocused()
  246 |   } finally {
  247 |     await context.close()
  248 |   }
  249 | })
  250 | 
```