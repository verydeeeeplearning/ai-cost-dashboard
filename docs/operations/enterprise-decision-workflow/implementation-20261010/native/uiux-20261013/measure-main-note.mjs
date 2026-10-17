// 기존 모바일 E2E와 같은 입력에서 설명문과 부모들의 실제 경계를 기록합니다.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium, expect } = require('@playwright/test')
const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
assert.match(runId ?? '', /^[a-f0-9-]{36}$/)
const output = resolve('output/playwright', runId, 'uiux-main-note')
await mkdir(output, { recursive: true })
const browser = await chromium.launchPersistentContext(resolve(output, 'profile'), {
  headless: true,
  executablePath: 'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  viewport: { width: 390, height: 844 },
  locale: 'ko-KR',
})
let measurement
try {
  const page = browser.pages()[0] ?? await browser.newPage()
  await page.goto('http://localhost:3201/experiments?example=1')
  await page.getByRole('navigation', { name: '화면' }).getByText('분석 도구', { exact: true }).click()
  const settings = page.getByRole('region', { name: '실험 설정' })
  const card = (name) => settings.getByRole('region', { name })
  for (const name of ['모델 구성', '컨텍스트 조정', '약정 조건', 'GPU 운영 조건']) {
    await settings.getByRole('checkbox', { name: `${name} 실험 켜기` }).check()
  }
  await card('모델 구성').getByLabel('하위 대안').selectOption({ index: 1 })
  await card('모델 구성').getByLabel('상위 모델 비중(%)').fill('30')
  await card('컨텍스트 조정').getByLabel('입력 토큰 감소율(%)').fill('20')
  await card('약정 조건').getByLabel('새 단가 조건').selectOption('on_demand')
  await card('GPU 운영 조건').getByLabel('목표 가동률(%)').fill('90')
  await expect(settings.getByText('계산함', { exact: true })).toHaveCount(4)
  await expect(page.getByRole('group', { name: /누적 기준으로/ }).locator('[data-row]')).toHaveCount(6)
  measurement = await page.getByText(/^금액은 기간 누적이다\./).evaluate((note) => {
    const parents = []
    for (let node = note; node && parents.length < 12; node = node.parentElement) {
      const rect = node.getBoundingClientRect()
      const css = getComputedStyle(node)
      parents.push({ tag: node.tagName, className: node.className, area: node.dataset.area,
        left: rect.left, right: rect.right, width: rect.width,
        clientWidth: node.clientWidth, scrollWidth: node.scrollWidth,
        display: css.display, gridColumns: css.gridTemplateColumns,
        minWidth: css.minWidth, maxWidth: css.maxWidth, inlineSize: css.inlineSize,
        paddingInline: css.paddingInline, borderInlineWidth: css.borderInlineWidth,
        boxSizing: css.boxSizing, overflowX: css.overflowX })
    }
    const root = document.documentElement
    return { parents, clientWidth: root.getBoundingClientRect().width,
      scrollWidth: root.scrollWidth, viewportWidth: innerWidth, dpr: devicePixelRatio,
      noteText: note.textContent }
  })
  measurement.url = page.url()
  measurement.observedAt = new Date().toISOString()
  measurement.originalBoundaryPassed = measurement.parents[0].right <= measurement.clientWidth
  await page.screenshot({ path: resolve(output, 'main-note.png'), fullPage: true })
  await writeFile(resolve(output, 'measurement.json'), JSON.stringify(measurement, null, 2), { flag: 'wx' })
  console.log(JSON.stringify({ output, originalBoundaryPassed: measurement.originalBoundaryPassed,
    right: measurement.parents[0].right, clientWidth: measurement.clientWidth }))
} finally {
  await browser.close()
}
process.exitCode = measurement?.originalBoundaryPassed ? 0 : 1
