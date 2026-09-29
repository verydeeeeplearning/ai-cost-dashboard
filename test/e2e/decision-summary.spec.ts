import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const headline = (page: Page) => page.getByRole('tabpanel').locator('h3')
/** 문맥 막대에 표시한 현재 시나리오의 계산 실행 ID다. */
const runId = (page: Page) =>
  page.getByRole('banner', { name: '시나리오 정보' }).getByText(/^run-[0-9a-f]{16}$/)

async function openSummary(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.getByRole('tablist', { name: '결정 질문' })).toBeVisible()
}

test.describe('의사결정 요약 화면', () => {
  test('질문 탭을 바꾸면 해당 질문의 결론을 표시한다', async ({ page }) => {
    await openSummary(page)

    await expect(page.getByRole('tab', { name: '배포 방식 선택' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(headline(page)).toContainText('업무별로 선택한 배포 방식 조합')

    await page.getByRole('tab', { name: '필요 예산' }).click()
    await expect(headline(page)).toHaveText('선택 조합의 1년차~3년차 누적 예상 비용은 $1.74M이다.')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: '비용 절감 기회' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(headline(page)).toContainText(
      'Closed API 전면 사용보다 1년차~3년차 누적 예상 비용이',
    )
  })

  test('발표 보기는 근거 영역을 숨기고 같은 계산 실행 ID를 유지한다', async ({ page }) => {
    await openSummary(page)
    const record = await runId(page).textContent()

    await page.getByRole('button', { name: '발표 보기' }).click()

    await expect(page.getByRole('list', { name: '선택 조합의 비교 조건' })).toBeHidden()
    await expect(runId(page)).toHaveText(record ?? '')
  })

  test('공유 링크를 새 페이지에서 열면 시나리오와 화면 상태를 복원한다', async ({
    page,
    context,
  }) => {
    await page.goto('/mix')
    await page.getByRole('button', { name: /^리서치·의사결정 · Open API · Balanced:/ }).click()
    await expect(
      page.getByRole('button', { name: /^리서치·의사결정 · Open API · Balanced:/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '의사결정 요약' })
      .click()
    await expect(page.getByRole('tablist', { name: '결정 질문' })).toBeVisible()
    await page.getByRole('tab', { name: '비용 절감 기회' }).click()
    await page.getByRole('button', { name: '발표 보기' }).click()
    const record = await runId(page).textContent()

    await page.getByRole('button', { name: '공유 링크 만들기' }).click()
    const link = await page.getByRole('textbox', { name: '공유 링크' }).inputValue()
    const shared = await context.newPage()
    await openSummary(shared, link)

    await expect(shared.getByRole('tab', { name: '비용 절감 기회' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(shared.getByRole('button', { name: '발표 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(runId(shared)).toHaveText(record ?? '')
  })

  test('CSV 파일은 필수 열과 화면에 표시한 계산 실행 ID를 포함한다', async ({ page }) => {
    await openSummary(page)
    const record = await runId(page).textContent()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'CSV 내보내기' }).click(),
    ])

    expect(download.suggestedFilename()).toBe(`ai-cost-${record}.csv`)
    const content = await readFile(await download.path(), 'utf8')
    const [header, firstRow] = content.replace(/^﻿/, '').split('\r\n')
    expect(header).toBe('업무,배포 방식,기간,상태,금액,통화,사유,기준정보 버전,계산 실행 ID')
    expect(firstRow).toContain('2026-06-workbook')
  })

  test('손상된 공유 링크는 기본값으로 대체하지 않고 사유를 알린다', async ({ page }) => {
    await page.goto('/?s=broken$$')

    // Next.js의 경로 안내 요소도 alert 역할이므로 본문에서 찾는다.
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      '공유 링크의 시나리오를 해석할 수 없다',
    )
    await page.getByRole('button', { name: '기본 시나리오로 시작' }).click()
    await expect(page.getByRole('tablist', { name: '결정 질문' })).toBeVisible()
  })

  test('기준안 대비 금액의 근거 보기에서 두 조합의 누적 산식과 기간별 대안 금액을 확인한다', async ({
    page,
  }) => {
    await openSummary(page)

    await page.getByRole('button', { name: '기준안 대비 차이 근거 보기' }).click()

    const difference = page.getByRole('dialog', { name: '기준안 대비 차이 근거' })
    await expect(difference).toContainText('차이 = 선택 조합 누적 금액 − 기준안 누적 금액')
    await expect(difference).toContainText('선택 조합 1년차~3년차 누적')
    await expect(difference).toContainText('기준안 1년차~3년차 누적')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: '선택 조합 합계 근거 보기' }).click()

    const selected = page.getByRole('dialog', { name: '선택 조합 합계 근거' })
    await expect(selected).toContainText('3년차 · NeoCloud GPU · A100')
    await expect(selected).toContainText('필요 GPU 수')
  })

  test('원화로 표시하면 결론을 원화로 표시하고, 근거 보기의 마지막 단계에 적용 환율, 기준일, 원본 주소를 표시한다', async ({
    page,
  }) => {
    await openSummary(page)
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')

    await page.getByRole('tab', { name: '필요 예산' }).click()
    await expect(headline(page)).toHaveText('선택 조합의 1년차~3년차 누적 예상 비용은 ₩23.6억이다.')
    await page.getByRole('button', { name: '직원 1인당 월 비용 근거 보기' }).click()
    const step = page.getByRole('dialog').getByRole('region', { name: '표시 통화 환산' })
    await expect(step).toContainText('1,355.05원/달러')
    await expect(step).toContainText('기준정보 환율 기준일: 2026-09-25')
    await expect(step).toContainText(
      'https://api.frankfurter.dev/v1/2026-09-25?base=USD&symbols=KRW',
    )
    await page.keyboard.press('Escape')

    const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
    await rate.fill('1,400')
    await rate.press('Enter')
    await expect(headline(page)).toHaveText('선택 조합의 1년차~3년차 누적 예상 비용은 ₩24.4억이다.')
    await expect(rate).toBeFocused()
    await expect(rate).toHaveValue('1400')
  })
})
