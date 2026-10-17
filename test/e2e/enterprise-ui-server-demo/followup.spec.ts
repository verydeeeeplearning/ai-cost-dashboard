import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'
// 기존 UI 회귀를 명시한 합성 서버 포트에서 실행한다.
import { test, expect, chromium } from '@playwright/test'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
const uiOrigin = enterpriseUiOrigin(3188)
const contract = '/enterprise/demo/commercial-contracts/contract-b',
  operations = '/enterprise/demo/services/support/operations',
  economics = '/enterprise/demo/decision-cases/assist/economics'
const scopeKey = (scope: string) => `ai-cost-dashboard:browser-demo-workspace:v1:${scope}`
async function generation(page: import('@playwright/test').Page, scope: string) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"generation":0}').generation,
    scopeKey(scope),
  )
}
test('EE-UX-08 모바일 전환 동시 갱신·고정·재방문·취소·반복 클릭', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(contract)
  const panel = page.getByRole('region', { name: '별도 계약 전환 계획' }),
    button = panel.getByRole('button', { name: '전환 조건 고정 · 브라우저' })
  await panel.getByRole('button', { name: '전환 미리보기' }).click()
  await expect(panel).toContainText('6,100,000원')
  await expect(panel).toContainText('3개월')
  await button.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(button).toBeFocused()
  expect(await generation(page, 'CONTRACT-TRANSITION')).toBe(0)
  await button.click()
  await page.getByRole('button', { name: '전환 조건 저장' }).dblclick()
  await expect(panel).toContainText('저장된 전환 월 2026-10')
  expect(await generation(page, 'CONTRACT-TRANSITION')).toBe(1)
  await panel.getByRole('combobox', { name: '전환 월', exact: true }).selectOption('2026-12')
  await expect(button).toBeDisabled()
  await panel.getByRole('button', { name: '전환 미리보기' }).click()
  await expect(panel).toContainText('4,700,000원')
  await expect(panel).toContainText('1개월')
  await button.click()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  expect(await generation(page, 'CONTRACT-TRANSITION')).toBe(1)
  await button.click()
  await page.getByRole('button', { name: '전환 조건 저장' }).click()
  await expect(panel).toContainText('저장된 전환 월 2026-12')
  await page.reload()
  await expect(panel.getByRole('combobox', { name: '전환 월', exact: true })).toHaveValue('2026-12')
  await panel.getByLabel('해지 조건').selectOption('unknown')
  await panel.getByRole('button', { name: '전환 미리보기' }).click()
  await expect(panel).toContainText('전환 결과 미산정')
  await expect(button).toBeDisabled()
  expect(await generation(page, 'CONTRACT-TRANSITION')).toBe(2)
  await panel.getByLabel('해지 조건').selectOption('non_cancellable')
  await panel.getByRole('button', { name: '전환 미리보기' }).click()
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/followup-contract-mobile.png'),
    fullPage: true,
  })
  await page.getByRole('link', { name: '비용 명세', exact: true }).last().click()
  await expect(page).toHaveURL(/economics/)
  await page.goBack()
  await expect(page).toHaveURL(/contract-b/)
  await expect(panel.getByRole('combobox', { name: '전환 월', exact: true })).toHaveValue('2026-12')
})
test('EE-UX-13 수요 초과 보존·정책 고정·재방문·두 탭 충돌 후 입력 유지', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(operations)
  await page.getByRole('tab', { name: '수요 정책', exact: true }).click()
  const panel = page.getByRole('region', { name: '월간 수요 정책' })
  await panel.getByRole('button', { name: '수요 미리보기' }).click()
  await expect(panel.getByRole('table', { name: '수요 보존 결과' })).toContainText('5,000건')
  await panel.getByRole('button', { name: '수요 정책 고정 · 브라우저' }).click()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  expect(await generation(page, 'OPS-MONTH')).toBe(0)
  await panel.getByRole('button', { name: '수요 정책 고정 · 브라우저' }).click()
  await page.getByRole('button', { name: '수요 정책 저장' }).dblclick()
  await expect(panel).toContainText('저장된 수요 정책')
  expect(await generation(page, 'OPS-MONTH')).toBe(1)
  await panel.getByLabel('초과 처리 경로').selectOption('alternative')
  await panel.getByRole('button', { name: '수요 미리보기' }).click()
  await expect(panel).toContainText('대체 품질 영향 · 미확인')
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/followup-demand-mobile.png'),
    fullPage: true,
  })
  const second = await context.newPage()
  await second.goto(operations)
  await second.getByRole('tab', { name: '수요 정책', exact: true }).click()
  const stale = second.getByRole('region', { name: '월간 수요 정책' })
  await stale.getByLabel('정책 처리 한도').fill('12345')
  await stale.getByRole('button', { name: '수요 미리보기' }).click()
  await panel.getByLabel('초과 처리 경로').selectOption('queued')
  await panel.getByRole('button', { name: '수요 미리보기' }).click()
  await panel.getByRole('button', { name: '수요 정책 고정 · 브라우저' }).click()
  await page.getByRole('button', { name: '수요 정책 저장' }).click()
  await expect.poll(() => generation(page, 'OPS-MONTH')).toBe(2)
  await stale.getByRole('button', { name: '수요 정책 고정 · 브라우저' }).click()
  await second.getByRole('button', { name: '수요 정책 저장' }).click()
  await expect(stale.getByRole('alert')).toContainText('다른 탭')
  await second.getByRole('button', { name: '취소', exact: true }).click()
  await stale.getByRole('button', { name: '최신 기록 다시 조회 · 입력 유지' }).click()
  await expect(stale.getByLabel('정책 처리 한도')).toHaveValue('12345')
  await stale.getByRole('button', { name: '수요 정책 고정 · 브라우저' }).click()
  await second.getByRole('button', { name: '수요 정책 저장' }).click()
  await expect.poll(() => generation(page, 'OPS-MONTH')).toBe(3)
  await second.close()
  await page.reload()
  await page.getByRole('tab', { name: '수요 정책', exact: true }).click()
  await expect(panel.getByLabel('정책 처리 한도')).toHaveValue('12345')
  await expect(panel).toContainText('실제 운영 적용 없음')
})
test('EE-UX-14 중복 배정·역할 불일치·별도 단계·관측 선행·재방문', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(operations)
  await page.getByRole('tab', { name: '재투입 계획', exact: true }).click()
  const panel = page.getByRole('region', { name: '재투입 계획과 별도 단계 기록' })
  await panel.getByLabel('재투입 역할').selectOption('engineer')
  await panel.getByRole('button', { name: '재투입 계획 미리보기' }).click()
  await expect(panel.getByRole('alert')).toContainText('역할')
  await panel.getByLabel('재투입 역할').selectOption('operator')
  await panel.getByRole('button', { name: '재투입 계획 미리보기' }).click()
  await panel.getByRole('button', { name: '재투입 계획 저장 · 브라우저' }).dblclick()
  await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
    2,
  )
  await panel.getByLabel('재투입 대상 업무').fill('두번째 지원')
  await panel.getByRole('button', { name: '재투입 계획 미리보기' }).click()
  await expect(panel.getByRole('alert')).toContainText('중복 배정')
  expect(await generation(page, 'OPS-MONTH')).toBe(1)
  await panel.getByRole('button', { name: '배정 확인 기록' }).click()
  await page.getByRole('button', { name: '단계 근거 예시 불러오기' }).click()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  expect(await generation(page, 'OPS-MONTH')).toBe(1)
  for (const button of ['배정 확인 기록', '실행 기록', '관측 가정 기록']) {
    await panel.getByRole('button', { name: button, exact: true }).click()
    await expect(page.getByRole('button', { name: '단계 기록 저장' })).toBeDisabled()
    await page.getByRole('button', { name: '단계 근거 예시 불러오기' }).click()
    if (button === '관측 가정 기록') {
      await expect(page.getByRole('button', { name: '단계 기록 저장' })).toBeDisabled()
      await page
        .getByRole('checkbox', { name: '실제 고객 실측이 아닌 관측 가정임을 확인했습니다.' })
        .check()
    }
    await page.getByRole('button', { name: '단계 기록 저장' }).dblclick()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  }
  expect(await generation(page, 'OPS-MONTH')).toBe(4)
  await expect(panel.getByRole('table', { name: '재투입 사건 이력' }).getByRole('row')).toHaveCount(
    5,
  )
  await expect(panel.getByRole('table', { name: '재투입 단계별 합계' })).toContainText('4,800')
  await page.reload()
  await page.getByRole('tab', { name: '재투입 계획', exact: true }).click()
  await expect(panel.getByRole('table', { name: '재투입 사건 이력' })).toContainText('관측 가정')
  await page.screenshot({
    path: enterpriseUiArtifactPath(
      'output/playwright/enterprise-ui/followup-redeployment-mobile.png',
    ),
    fullPage: true,
  })
})
test('TC 원장·현금·공급 검토 저장·공개 출처·0분모·키보드 상세', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(economics)
  const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  await expect(panel).toContainText('부분합 45,000,000원')
  await panel.getByLabel('TC 월 인력비 가정 (원)').fill('9000000')
  await panel.getByLabel('TC 교육·전환 월 원가 가정 (원)').fill('500000')
  await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  await expect(panel).toContainText('54,500,000원')
  const detail = panel.getByRole('button', { name: '비용 행 상세 · GPU 임대' })
  await detail.click()
  await page.keyboard.press('Escape')
  await expect(detail).toBeFocused()
  await panel.getByLabel('TC 비용 기준').selectOption('nominal_cash')
  await panel.getByRole('button', { name: 'TC 원장 미리보기' }).click()
  await expect(panel).toContainText('82,000,000원')
  await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  await panel.getByLabel('공급 검토 대상').selectOption('DEMO-B')
  await panel.getByRole('button', { name: 'TC 검토 저장 · 브라우저' }).dblclick()
  await expect(panel).toContainText('저장된 TC 검토 · DEMO-B')
  expect(await generation(page, 'TC-DETAIL')).toBe(1)
  await page.reload()
  await panel.getByRole('tab', { name: '공급 조건', exact: true }).click()
  await expect(panel.getByLabel('공급 검토 대상')).toHaveValue('DEMO-B')
  await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  await expect(panel).toContainText('inferencex-2026-09-29')
  await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  expect(
    await panel.getByRole('link', { name: '고정 자료 출처 요청 URL' }).getAttribute('href'),
  ).toMatch(/^https:\/\//)
  await page.screenshot({
    path: enterpriseUiArtifactPath(
      'output/playwright/enterprise-ui/followup-technical-desktop.png',
    ),
    fullPage: true,
  })
  await page.setViewportSize({ width: 320, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    .toBe(true)
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/followup-technical-mobile.png'),
    fullPage: true,
  })
  await panel.getByRole('tab', { name: 'Goodput·업무 결과', exact: true }).click()
  await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('0')
  await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  await expect(panel).toContainText('미산정 / 고유 동시 통과 건')
  await expect(panel).toContainText('82,000,000원')
  await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('101')
  await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  await expect(panel.getByRole('alert')).toContainText('0~100%')
  await expect(panel.getByRole('button', { name: 'TC 검토 저장 · 브라우저' })).toBeDisabled()
  await page.setViewportSize({ width: 320, height: 844 })
  await panel.getByLabel('품질·SLO 동시 통과율 (%)').fill('90')
  await panel.getByRole('button', { name: '업무 결과 미리보기' }).click()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    .toBe(true)
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/followup-goodput-mobile.png'),
    fullPage: true,
  })
})
test('후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀', async () => {
  const profileRoot = resolve(
    enterpriseUiArtifactPath('output/enterprise-ui-server/demo-native-zoom', 'native-zoom'),
  )
  await mkdir(profileRoot, { recursive: true })
  const profile = await mkdtemp(resolve(profileRoot, 'followup-'))
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: true,
    viewport: null,
    deviceScaleFactor: undefined,
    executablePath:
      'C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
    args: ['--window-size=1440,900'],
  })
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  await page.goto('chrome://settings/appearance')
  await page.locator('select#zoomLevel').selectOption({ label: '200%' })
  for (const route of [contract, operations, economics]) {
    await page.goto(`${uiOrigin}${route}`)
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      .toBe(true)
  }
  await page.goto(`${uiOrigin}${operations}`)
  for (const tab of ['수요 정책', '재투입 계획']) {
    await page
      .getByRole('tablist', { name: '업무 운영', exact: true })
      .getByRole('tab', { name: tab, exact: true })
      .click()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      .toBe(true)
  }
  await page.goto(`${uiOrigin}${economics}`)
  const panel = page.getByRole('region', { name: 'TC 비용·공급·기술·Goodput 상세' })
  await panel.getByRole('tab', { name: '공개 기술 운영점', exact: true }).click()
  await expect(panel.getByRole('table', { name: '공개 기술 측정점' })).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await page.screenshot({
    path: enterpriseUiArtifactPath('output/playwright/enterprise-ui/followup-zoom-200.png'),
    fullPage: true,
  })
  await ctx.close()
})
