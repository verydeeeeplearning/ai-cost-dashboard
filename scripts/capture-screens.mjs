// 화면 구도를 점검하기 위해 실행 중인 서버의 화면을 여러 해상도로 캡처한다.
// 사용법: pnpm build && pnpm start --port 3100 을 실행한 뒤 pnpm screens 를 실행한다.
// 선택 인자: --base <주소> --out <폴더> --routes 이름:경로,... --viewports 이름:폭x높이,... --scheme light|dark
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'

const DEFAULTS = {
  base: 'http://127.0.0.1:3100',
  // Playwright는 테스트를 실행할 때 test-results를 비우므로 캡처는 별도 폴더에 저장한다.
  out: 'captures',
  routes:
    'summary:/,mix:/mix,crossover:/crossover,experiments:/experiments,catalog:/catalog,report:/report',
  viewports: 'w1920:1920x1080,w2560:2560x1440,w1440:1440x900',
  scheme: 'light',
}

function parseArgs(argv) {
  const options = { ...DEFAULTS }
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index]?.replace(/^--/, '')
    const value = argv[index + 1]
    if (key === undefined || value === undefined || !(key in options)) {
      throw new Error(`알 수 없는 인자다: ${argv[index]}`)
    }
    options[key] = value
  }
  return options
}

function parseList(text, parse) {
  return text.split(',').map((item) => {
    const [name, value] = item.split(':')
    if (!name || !value) {
      throw new Error(`이름:값 형식이 아니다: ${item}`)
    }
    return { name, ...parse(value) }
  })
}

const options = parseArgs(process.argv.slice(2))
const routes = parseList(options.routes, (value) => ({ path: value }))
const viewports = parseList(options.viewports, (value) => {
  const [width, height] = value.split('x').map(Number)
  return { width, height }
})

// 설치된 Playwright 브라우저와 버전이 다른 환경에서는 미리 설치한 Chromium을 사용한다.
const PRESET_CHROMIUM = '/opt/pw-browsers/chromium'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  (existsSync(PRESET_CHROMIUM) ? PRESET_CHROMIUM : undefined)

/** 계산이 끝날 때까지 기다린다. 불러오는 중 문구와 aria-busy가 사라지면 계산이 끝난 상태다. */
async function waitForSettled(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(
    () =>
      !document.querySelector('[aria-busy="true"]') &&
      !/불러오는 중|계산하는 중|만드는 중/.test(document.querySelector('main')?.textContent ?? ''),
    undefined,
    { timeout: 15_000 },
  )
  await page.waitForTimeout(300)
}

/** 가로 넘침, 문서 높이, 첫 화면 아래로 밀린 제목 수를 측정한다. */
function measure(page, viewportHeight) {
  return page.evaluate((foldHeight) => {
    const root = document.documentElement
    const headings = Array.from(document.querySelectorAll('main h2, main h3'))
    return {
      overflowX: root.scrollWidth - root.clientWidth,
      height: root.scrollHeight,
      headingsBelowFold: headings.filter((item) => item.getBoundingClientRect().top > foldHeight)
        .length,
      headings: headings.length,
    }
  }, viewportHeight)
}

const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
let failed = false
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      locale: 'ko-KR',
      colorScheme: options.scheme,
    })
    const page = await context.newPage()
    const errors = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    const directory = path.join(options.out, viewport.name)
    await mkdir(directory, { recursive: true })
    for (const route of routes) {
      await page.goto(new URL(route.path, options.base).toString())
      await waitForSettled(page)
      const metrics = await measure(page, viewport.height)
      await page.screenshot({ path: path.join(directory, `${route.name}-fold.png`) })
      await page.screenshot({
        path: path.join(directory, `${route.name}-full.png`),
        fullPage: true,
      })
      failed ||= metrics.overflowX > 0 || errors.length > 0
      console.log(
        [
          viewport.name.padEnd(6),
          route.name.padEnd(10),
          `가로 넘침 ${metrics.overflowX}px`,
          `문서 높이 ${metrics.height}px`,
          `첫 화면 아래 제목 ${metrics.headingsBelowFold}/${metrics.headings}`,
          errors.length > 0 ? `콘솔 오류 ${errors.length}건` : '',
        ].join(' · '),
      )
      errors.length = 0
    }
    await context.close()
  }
} finally {
  await browser.close()
}
console.log(`캡처를 ${options.out}에 저장했다.`)
if (failed) {
  process.exitCode = 1
}
