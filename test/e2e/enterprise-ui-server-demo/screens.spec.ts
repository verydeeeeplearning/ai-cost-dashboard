import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'
// 기존 UI 회귀를 명시한 합성 서버 포트에서 실행한다.
import { test, expect, chromium } from '@playwright/test'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
const uiOrigin = enterpriseUiOrigin(3188)
const paths = [
  ['S01', '/enterprise/demo'],
  ['S02', '/enterprise/demo/services/support'],
  ['S03', '/enterprise/demo/decision-cases/assist'],
  ['S04', '/enterprise/demo/decision-cases/assist/economics'],
  ['S05', '/enterprise/demo/services/support/operations'],
  ['S06', '/enterprise/demo/resources/shared-eval'],
  ['S07', '/enterprise/demo/commercial-contracts/contract-b'],
  ['S08', '/enterprise/demo/portfolios/q4-review'],
  ['S09', '/enterprise/demo/portfolios/q4-review/review'],
  ['S10', '/enterprise/demo/services/support/actuals'],
  ['S11', '/enterprise/demo/services/commercial/commercial'],
] as const
for (const [width, height] of [
  [1920, 1080],
  [2560, 1440],
  [1440, 900],
  [1536, 864],
  [390, 844],
  [320, 844],
  [768, 900],
])
  test(`11화면의 ${width}x${height} 실제 Chromium 범위·넘침`, async ({ page }) => {
    await page.setViewportSize({ width: width!, height: height! })
    for (const [id, path] of paths) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('합성 시연 데이터', { exact: true })).toHaveCount(0)
      const origin = page
        .locator('details')
        .filter({ has: page.locator('summary').getByText('자료 근거', { exact: true }) })
      await expect(origin).not.toHaveAttribute('open')
      await origin.locator('summary').click()
      await expect(origin).toContainText(
        '예시 입력이며 실제 고객 계약·승인·지급·실현 성과를 뜻하지 않습니다.',
      )
      await origin.locator('summary').click()
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        )
        .toBe(true)
      if (width === 1440 || width === 390)
        await page.screenshot({
          path: enterpriseUiArtifactPath(`output/playwright/enterprise-ui/${id}-${width}.png`),
          fullPage: true,
        })
    }
  })
test('S10 실제 저장·재방문·정정·반복 클릭·취소·뒤로가기·ESC', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(paths[9][1])
  await page.getByRole('button', { name: '청구 예시 불러오기' }).click()
  await page.getByRole('textbox', { name: '확정·정정 이유' }).fill('합성 10월 자료 확인')
  await page.getByRole('button', { name: '자료 미리보기' }).click()
  await page.getByRole('button', { name: '미리보기 취소 · 입력 유지' }).click()
  await expect(page.getByRole('textbox', { name: 'CSV 입력' })).toContainText('2000000')
  await page.getByRole('button', { name: '자료 미리보기' }).click()
  await page.getByRole('button', { name: '자료 확정 확인' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.getByRole('button', { name: '자료 확정 확인' }).click()
  await page.getByRole('button', { name: '자료 확정 저장' }).dblclick()
  await expect(page.getByRole('table', { name: '자료 개정 이력' }).getByRole('row')).toHaveCount(2)
  await page.reload()
  await expect(page.getByRole('table', { name: '자료 개정 이력' })).toContainText('2,000,000')
  await page.getByRole('button', { name: '현재 자료 정정 시작' }).click()
  await page
    .getByRole('textbox', { name: 'CSV 입력' })
    .fill('sourceRecordKey,value\ndemo-api-oct,2100000')
  await page.getByRole('textbox', { name: '확정·정정 이유' }).fill('합성 10월 금액 정정')
  await page.getByRole('button', { name: '자료 미리보기' }).click()
  await page.getByRole('button', { name: '자료 정정 확인' }).click()
  await page.getByRole('button', { name: '자료 정정 저장' }).click()
  const history = page.getByRole('table', { name: '자료 개정 이력' })
  await expect(history.getByRole('row')).toHaveCount(3)
  await expect(history).toContainText('2,000,000')
  await expect(history).toContainText('2,100,000')
  await page.getByRole('link', { name: '이전 고정 검토 보기' }).click()
  await expect(page).toHaveURL(/\/review/)
  await page.goBack()
  await expect(page).toHaveURL(/\/actuals/)
  await expect(page.getByRole('table', { name: '자료 개정 이력' }).getByRole('row')).toHaveCount(3)
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/S10-correction-390.png'),
    fullPage: true,
  })
})
test('S11 조건 저장과 재방문·미산정 입력', async ({ page }) => {
  await page.goto(paths[10][1])
  await page.getByRole('textbox', { name: '가상 가격 (원/건)' }).fill('700')
  await page.getByRole('textbox', { name: '지원 조건' }).fill('합성 업무시간 지원')
  await page.getByRole('button', { name: '상품 조건 저장' }).click()
  await expect(page.getByText(/저장된 상품 조건/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '저장 조건 불러오기' }).click()
  await expect(page.getByRole('textbox', { name: '가상 가격 (원/건)' })).toHaveValue('700')
  await expect(page.getByRole('textbox', { name: '지원 조건' })).toHaveValue('합성 업무시간 지원')
  await page.getByRole('textbox', { name: '예상 유효 완료 (건)' }).fill('0')
  await page.getByRole('button', { name: '제공 조건 비교' }).click()
  await expect(page.getByRole('region', { name: '예상 비용 및 수익' })).toContainText('미산정')
})
test('S08/S09 저장·고정·선택 기록과 P01 일치', async ({ page }) => {
  await page.goto(paths[7][1])
  await expect(page.getByRole('button', { name: '검토안 저장', exact: true })).toBeEnabled()
  await page.getByTestId('enterprise-load-reference').click()
  await page.getByRole('button', { name: '+ 선택한 항목으로 검토안 저장', exact: true }).click()
  await expect(page.getByText(/검토안을/)).toBeVisible()
  await page.goto(paths[8][1])
  await expect(page.getByRole('region', { name: '이 브라우저의 검토안' })).toBeVisible()
  await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('합성 ACS 선택 이유')
  await page.getByRole('button', { name: '선택 기록 저장' }).click()
  await expect(page.getByRole('region', { name: '저장된 선택 기록' })).toContainText(
    '합성 ACS 선택 이유',
  )
  await page.getByRole('button', { name: '출력 미리보기' }).click()
  const report = page.getByRole('region', { name: 'AI 투자 검토서' })
  await expect(report).toContainText('10,000,000원')
  await expect(report).toContainText('130시간')
  await expect(report).toContainText('합성 ACS 선택 이유')
  await page.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }).fill('미저장 수정')
  await expect(report).not.toContainText('미저장 수정')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: '조합 개요', exact: true })).not.toBeVisible()
  await expect(report).toBeVisible()
  await page.pdf({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/P01-frozen-review.pdf'),
    format: 'A4',
    printBackground: true,
  })
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/P01-print.png'),
    fullPage: true,
  })
})

test('S11 합성 매출 확정·정정은 청구와 다른 저장 범위', async ({ page }) => {
  await page.goto(paths[10][1])
  await page.getByRole('button', { name: '매출 예시 불러오기' }).click()
  await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 매출 확인')
  await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  await page.getByRole('button', { name: '매출 자료 저장 확인' }).click()
  await page.getByRole('button', { name: '매출 자료 저장', exact: true }).click()
  await expect(page.getByRole('table', { name: '매출 자료 개정 이력' })).toContainText('18,000,000')
  await page.reload()
  await page.getByRole('button', { name: '현재 매출 자료 정정 시작' }).click()
  await page
    .getByRole('textbox', { name: '매출 CSV' })
    .fill('sourceRecordKey,value\ndemo-product-revenue-assumed,17000000')
  await page.getByRole('textbox', { name: '매출 확정·정정 이유' }).fill('합성 환불 가정 반영')
  await page.getByRole('button', { name: '매출 자료 미리보기' }).click()
  await page.getByRole('button', { name: '매출 자료 저장 확인' }).click()
  await page.getByRole('button', { name: '매출 자료 저장', exact: true }).click()
  await expect(
    page.getByRole('table', { name: '매출 자료 개정 이력' }).getByRole('row'),
  ).toHaveCount(3)
  await expect(page.getByRole('table', { name: '매출 자료 개정 이력' })).toContainText('17,000,000')
})

test('K07 다중 탭 충돌·K09 저장 실패에도 입력·미리보기를 보존', async ({ page, context }) => {
  const other = await context.newPage()
  await page.goto(paths[9][1])
  await other.goto(paths[9][1])
  for (const tab of [page, other]) {
    await tab.getByRole('button', { name: '청구 예시 불러오기' }).click()
    await tab.getByRole('textbox', { name: '확정·정정 이유' }).fill('충돌 확인 합성 초안')
    await tab.getByRole('button', { name: '자료 미리보기' }).click()
    await tab.getByRole('button', { name: '자료 확정 확인' }).click()
  }
  await page.getByRole('button', { name: '자료 확정 저장' }).click()
  await expect(page.getByRole('table', { name: '자료 개정 이력' })).toBeVisible()
  await other.getByRole('button', { name: '자료 확정 저장' }).click()
  await expect(other.getByRole('main').getByRole('alert')).toContainText('다른 탭')
  await other.getByRole('button', { name: '저장 취소', exact: true }).click()
  await expect(other.getByRole('textbox', { name: '확정·정정 이유' })).toHaveValue(
    '충돌 확인 합성 초안',
  )
  await expect(other.getByRole('textbox', { name: 'CSV 입력' })).toHaveValue(
    'sourceRecordKey,value\ndemo-api-oct,2000000',
  )
  await other.getByRole('button', { name: '최신 기록 다시 조회 · 입력 유지' }).click()
  await expect(other.getByRole('table', { name: '자료 개정 이력' }).getByRole('row')).toHaveCount(2)
  await other.close()
  await page.goto(paths[10][1])
  await page.getByRole('textbox', { name: '지원 조건' }).fill('저장 실패에도 유지할 지원 초안')
  await page.evaluate(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException('quota', 'QuotaExceededError')
    }
  })
  await page.getByRole('button', { name: '상품 조건 저장' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('저장에 실패')
  await expect(page.getByRole('textbox', { name: '지원 조건' })).toHaveValue(
    '저장 실패에도 유지할 지원 초안',
  )
})

test('11화면의 실제 브라우저 200% 확대·키보드·reduced motion', async () => {
  const profileRoot = resolve(
    enterpriseUiArtifactPath('output/enterprise-ui-server/demo-native-zoom', 'native-zoom'),
  )
  await mkdir(profileRoot, { recursive: true })
  const profile = await mkdtemp(resolve(profileRoot, 'screens-'))
  const context = await chromium.launchPersistentContext(profile, {
    headless: true,
    viewport: null,
    deviceScaleFactor: undefined,
    executablePath:
      'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    args: ['--window-size=1440,900'],
  })
  try {
    const page = context.pages()[0]!
    await page.goto('chrome://settings/appearance')
    await page.locator('select#zoomLevel').selectOption({ label: '200%' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const [id, path] of paths) {
      await page.goto(`${uiOrigin}${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
        .toBe(true)
      if (id === 'S10' || id === 'S08')
        await page.screenshot({
          path: enterpriseUiArtifactPath(`output/playwright/enterprise-ui/${id}-zoom200.png`),
          fullPage: true,
        })
    }
    await page.goto(uiOrigin + paths[9][1])
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeVisible()
    await page.getByRole('button', { name: '청구 예시 불러오기' }).click()
    await page.getByRole('textbox', { name: '확정·정정 이유' }).fill('200% 키보드 확인')
    await page.getByRole('button', { name: '자료 미리보기' }).click()
    const opener = page.getByRole('button', { name: '자료 확정 확인' })
    await opener.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(opener).toBeFocused()
  } finally {
    await context.close()
  }
})
