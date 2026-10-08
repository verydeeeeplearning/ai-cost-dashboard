# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: shell-context.spec.ts >> shell 모바일 320/390·Escape·항목 재선택·키보드 초점·다른 경로와 뒤로가기
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:8:5

# Error details

```
Error: browserType.launch: Target page, context or browser has been closed
Browser logs:

<launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --user-data-dir=C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp --remote-debugging-pipe --no-startup-window
<launched> pid=2872
[pid=2872][err] [2872:74860:1008/162311.067:ERROR:components\viz\host\persistent_cache_sandboxed_file_factory.cc:84] Failed to create cache directory: C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp\GPUPersistentCache: 디스크 공간이 부족합니다. (0x70)
[pid=2872][err] [2872:74860:1008/162311.068:ERROR:components\viz\host\persistent_cache_sandboxed_file_factory.cc:153] Failed to open persistent cache files in directory "C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp\GPUPersistentCache\DawnGraphiteCache\MEWXC45O3P3R4TOUNO3XIW6SYETDRVMU", error: 2: 디스크 공간이 부족합니다. (0x70)
[pid=2872][err] [2872:74648:1008/162311.100:ERROR:components\segmentation_platform\internal\database\ukm_database_backend.cc:142] Failed to open UKM database: -8 sql::Database is not opened.
Call log:
  - <launching> C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe --disable-field-trial-config --disable-background-networking --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-back-forward-cache --disable-breakpad --disable-client-side-phishing-detection --disable-component-extensions-with-background-pages --disable-component-update --no-default-browser-check --disable-default-apps --disable-dev-shm-usage --disable-edgeupdater --disable-extensions --disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,Translate,AutoDeElevate,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion --enable-features=CDPScreenshotNewSurface --allow-pre-commit-input --disable-hang-monitor --disable-ipc-flooding-protection --disable-popup-blocking --disable-prompt-on-repost --disable-renderer-backgrounding --disable-updater-scheduler --force-color-profile=srgb --metrics-recording-only --no-first-run --password-store=basic --use-mock-keychain --no-service-autorun --export-tagged-pdf --disable-search-engine-choice-screen --unsafely-disable-devtools-self-xss-warnings --edge-skip-compat-layer-relaunch --disable-infobars --disable-search-engine-choice-screen --disable-sync --enable-unsafe-swiftshader --headless --hide-scrollbars --mute-audio --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 --no-sandbox --user-data-dir=C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp --remote-debugging-pipe --no-startup-window
  - <launched> pid=2872
  - [pid=2872][err] [2872:74860:1008/162311.067:ERROR:components\viz\host\persistent_cache_sandboxed_file_factory.cc:84] Failed to create cache directory: C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp\GPUPersistentCache: 디스크 공간이 부족합니다. (0x70)
  - [pid=2872][err] [2872:74860:1008/162311.068:ERROR:components\viz\host\persistent_cache_sandboxed_file_factory.cc:153] Failed to open persistent cache files in directory "C:\Users\aquap\AppData\Local\Temp\playwright_chromiumdev_profile-WItFMp\GPUPersistentCache\DawnGraphiteCache\MEWXC45O3P3R4TOUNO3XIW6SYETDRVMU", error: 2: 디스크 공간이 부족합니다. (0x70)
  - [pid=2872][err] [2872:74648:1008/162311.100:ERROR:components\segmentation_platform\internal\database\ukm_database_backend.cc:142] Failed to open UKM database: -8 sql::Database is not opened.
  - [pid=2872] <gracefully close start>
  - [pid=2872] <kill>
  - [pid=2872] <will force kill>
  - [pid=2872] taskkill stderr: ����: ���μ��� "2872"��(��) ã�� �� �����ϴ�.
  - [pid=2872] <process did exit: exitCode=0, signal=null>
  - [pid=2872] starting temporary directories cleanup
  - [pid=2872] finished temporary directories cleanup
  - [pid=2872] <gracefully close end>

```