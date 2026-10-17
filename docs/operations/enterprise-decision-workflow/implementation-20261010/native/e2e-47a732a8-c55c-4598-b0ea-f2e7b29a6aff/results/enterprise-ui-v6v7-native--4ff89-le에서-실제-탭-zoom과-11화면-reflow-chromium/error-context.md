# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\native-zoom.spec.ts >> native Chrome 200%: 전용 persistent profile에서 실제 탭 zoom과 11화면 reflow
- Location: test\e2e\enterprise-ui-v6v7\native-zoom.spec.ts:13:5

# Error details

```
Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --disable-extensions-except=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\test\support\enterprise-ui-v6v7-zoom-extension --load-extension=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\test\support\enterprise-ui-v6v7-zoom-extension --window-size=1440,900 --user-data-dir=C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration\output\enterprise-ui-v6v7\repair\native-zoom\profile-d75c3cb2-017e-4b8c-892a-332de47913cb --remote-debugging-pipe about:blank
  - <launched> pid=51376
  - [pid=51376] <gracefully close start>
  - [pid=51376] <process did exit: exitCode=0, signal=null>
  - [pid=51376] starting temporary directories cleanup
  - [pid=51376] finished temporary directories cleanup
  - [pid=51376] <gracefully close end>

```

# Test source

```ts
  1   | import { test, expect, chromium } from '@playwright/test'
  2   | import { resolve } from 'node:path'
  3   | import { mkdir, writeFile } from 'node:fs/promises'
  4   | import { randomUUID } from 'node:crypto'
  5   | interface ZoomApi {
  6   |   tabs: {
  7   |     query(input: { url: string }): Promise<{ id: number }[]>
  8   |     setZoom(id: number, zoom: number): Promise<void>
  9   |     getZoom(id: number): Promise<number>
  10  |   }
  11  | }
  12  | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/repair'}/native-zoom`
  13  | test('native Chrome 200%: 전용 persistent profile에서 실제 탭 zoom과 11화면 reflow', async () => {
  14  |   const extension = resolve('test/support/enterprise-ui-v6v7-zoom-extension')
> 15  |   const context = await chromium.launchPersistentContext(
      |                   ^ Error: browserType.launchPersistentContext: "deviceScaleFactor" option is not supported with null "viewport"
  16  |     resolve(output, `profile-${randomUUID()}`),
  17  |     {
  18  |       executablePath:
  19  |         'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  20  |       channel: 'chromium',
  21  |       headless: true,
  22  |       viewport: null,
  23  |       locale: 'ko-KR',
  24  |       args: [
  25  |         `--disable-extensions-except=${extension}`,
  26  |         `--load-extension=${extension}`,
  27  |         '--window-size=1440,900',
  28  |       ],
  29  |     },
  30  |   )
  31  |   try {
  32  |     const page = await context.newPage()
  33  |     await page.goto('http://127.0.0.1:3192/enterprise/synthetic-server/screens/overview')
  34  |     await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  35  |     await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
  36  |     const before = await page.evaluate(() => ({
  37  |       width: innerWidth,
  38  |       dpr: devicePixelRatio,
  39  |       cssZoom: getComputedStyle(document.body).zoom,
  40  |     }))
  41  |     const worker =
  42  |       context.serviceWorkers()[0] ??
  43  |       (await context.waitForEvent('serviceworker', { timeout: 15000 }))
  44  |     const factor = await worker.evaluate(async () => {
  45  |       const api = (globalThis as unknown as { chrome: ZoomApi }).chrome
  46  |       const [tab] = await api.tabs.query({ url: 'http://127.0.0.1:3192/*' })
  47  |       if (!tab) throw new Error('전용 합성 탭이 필요합니다.')
  48  |       await api.tabs.setZoom(tab.id, 2)
  49  |       return api.tabs.getZoom(tab.id)
  50  |     })
  51  |     expect(factor).toBe(2)
  52  |     await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(before.dpr * 2)
  53  |     const after = await page.evaluate(() => ({
  54  |       width: innerWidth,
  55  |       dpr: devicePixelRatio,
  56  |       cssZoom: getComputedStyle(document.body).zoom,
  57  |     }))
  58  |     expect(after.width).toBeLessThanOrEqual(before.width / 2 + 1)
  59  |     expect(after.cssZoom).toBe(before.cssZoom)
  60  |     const rows = []
  61  |     for (const screen of [
  62  |       'overview',
  63  |       'comparison',
  64  |       'service',
  65  |       'economics',
  66  |       'operations',
  67  |       'resources',
  68  |       'contracts',
  69  |       'portfolio',
  70  |       'reviews',
  71  |       'actuals',
  72  |       'product',
  73  |     ]) {
  74  |       await page.goto(`http://127.0.0.1:3192/enterprise/synthetic-server/screens/${screen}`)
  75  |       await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  76  |       await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
  77  |       await expect(
  78  |         page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' }),
  79  |       ).toHaveCount(0)
  80  |       const row = await page.evaluate(() => ({
  81  |         viewport: innerWidth,
  82  |         body: document.documentElement.scrollWidth,
  83  |         dpr: devicePixelRatio,
  84  |         cssZoom: getComputedStyle(document.body).zoom,
  85  |       }))
  86  |       expect.soft(row.body, screen).toBeLessThanOrEqual(row.viewport)
  87  |       rows.push({ screen, ...row })
  88  |       await mkdir(output, { recursive: true })
  89  |       await page.screenshot({ path: `${output}/${screen}.png`, fullPage: true })
  90  |     }
  91  |     await writeFile(
  92  |       `${output}/native-200-percent.json`,
  93  |       JSON.stringify(
  94  |         {
  95  |           method: 'chrome.tabs.setZoom/getZoom',
  96  |           factor,
  97  |           before,
  98  |           after,
  99  |           rows,
  100 |           customerConnection: 'unrun',
  101 |         },
  102 |         null,
  103 |         2,
  104 |       ),
  105 |     )
  106 |   } finally {
  107 |     await context.close()
  108 |   }
  109 | })
  110 | 
```