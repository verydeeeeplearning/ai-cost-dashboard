import { expect, test, type Page } from '@playwright/test'

const cell = (page: Page, label: string) =>
  page.getByRole('button', { name: new RegExp(`^${label}:`) })

async function openMix(page: Page) {
  await page.goto('/mix')
  await expect(page.getByRole('table', { name: '업무별 배포 방식 조합' })).toBeVisible()
}

test.describe('업무별 배포 방식 조합 화면', () => {
  test('기본 조합의 누적 합계와 기준안 대비 차이를 표시한다', async ({ page }) => {
    await openMix(page)

    await expect(page.getByTestId('selected-total')).toHaveText('$1.74M')
    await expect(page.getByTestId('baseline-delta')).toContainText('기준안보다 87.4% 낮음')
    await expect(cell(page, '리서치·의사결정 · NeoCloud GPU · A100')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('업무의 배포 방식을 바꾸면 합계를 다시 계산하고 새로 고쳐도 선택을 유지한다', async ({
    page,
  }) => {
    await openMix(page)
    const before = await page.getByTestId('selected-total').textContent()

    await cell(page, '리서치·의사결정 · Open API · Balanced').click()

    await expect(cell(page, '리서치·의사결정 · Open API · Balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByTestId('selected-total')).not.toHaveText(before ?? '')
    await page.reload()
    await expect(cell(page, '리서치·의사결정 · Open API · Balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('조건을 충족하지 않는 칸은 사유를 표시하고 선택할 수 없다', async ({ page }) => {
    await openMix(page)

    const blocked = cell(page, '에이전트 자동화 · NeoCloud GPU · A100')
    await expect(blocked).toBeDisabled()
    await expect(blocked).toContainText('모델 등급 부족(Balanced)')
  })

  test('근거 보기에서 산식, 입력값, 원본 셀 위치를 확인한다', async ({ page }) => {
    await openMix(page)

    await page
      .getByRole('button', { name: '생산성·운영 · Open API · Basic 금액 근거 보기' })
      .click()

    const dialog = page.getByRole('dialog', { name: '생산성·운영 · Open API · Basic 금액 근거' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: '업무 토큰 수요' }).first()).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'API 토큰 비용' }).first()).toBeVisible()
    await expect(dialog).toContainText('Tokenomics Summary!C6')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('참여율 입력 범위를 벗어나면 오류를 표시하고 이전 결과임을 알린다', async ({ page }) => {
    await openMix(page)

    await page.getByLabel('생산성·운영 1년차 참여율(%)').fill('150')

    await expect(page.getByText('0%~100% 사이로 입력한다')).toBeVisible()
    await expect(page.getByRole('status', { name: '계산 상태' })).toContainText(
      '아래 결과는 이전 입력 기준이다',
    )
  })
})
