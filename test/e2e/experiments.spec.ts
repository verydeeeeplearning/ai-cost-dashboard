import { expect, test, type Page } from '@playwright/test'

const settings = (page: Page) => page.getByRole('region', { name: '실험 설정' })
const card = (page: Page, name: string) => settings(page).getByRole('region', { name })
const totals = (page: Page) => page.getByRole('region', { name: '실험 결과 요약' })

async function openExperiments(page: Page) {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '비용 절감 실험' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: '비용 절감 실험' })).toBeVisible()
  await expect(settings(page)).toBeVisible()
}

test.describe('비용 절감 실험 화면', () => {
  test('실험 6종을 꺼진 상태로 표시하고, 기본 조합에 캐시 단가가 없으면 캐시 사용 실험을 적용할 업무가 없다고 표시한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await expect(settings(page).getByText('꺼짐', { exact: true })).toHaveCount(6)
    await expect(totals(page).getByText('계산한 실험 없음')).toBeVisible()

    await settings(page).getByRole('checkbox', { name: '캐시 사용 실험 켜기' }).check()

    const caching = card(page, '캐시 사용')
    await expect(caching.getByText('적용할 업무 없음')).toBeVisible()
    await expect(caching.getByText(/^입력할 값:/)).toHaveCount(0)
    await expect(
      caching.getByText('현재 선택 조합에는 이 실험을 적용할 수 있는 업무가 없다.'),
    ).toBeVisible()
    const workloads = caching.getByRole('group', { name: '적용 업무' }).getByRole('checkbox')
    await expect(workloads).toHaveCount(4)
    for (const checkbox of await workloads.all()) {
      await expect(checkbox).toBeDisabled()
      await expect(checkbox).not.toBeChecked()
    }
    await expect(caching.getByText('캐시 단가 없음')).toHaveCount(3)
    await expect(caching.getByText('GPU 대안 선택')).toHaveCount(1)
  })

  test('고를 수 없는 업무의 확인란은 흐리게 표시하고, 마우스로 누르면 흐림을 유지하며, 키보드 초점이 있으면 초점 윤곽선이 보이도록 흐림을 해제한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: '캐시 사용 실험 켜기' }).check()
    const first = card(page, '캐시 사용')
      .getByRole('group', { name: '적용 업무' })
      .getByRole('checkbox')
      .first()
    await expect(first).toHaveAttribute('aria-disabled', 'true')
    await expect(first).toHaveCSS('opacity', '0.45')

    // 마우스로 누른 초점에는 :focus-visible이 적용되지 않으므로 흐림을 유지한다. Playwright는 aria-disabled 요소를
    // 사용할 수 없는 요소로 판단하므로, 누름 동작의 사용 가능 검사를 건너뛰도록 force를 둔다.
    await first.click({ force: true })
    await expect(first).toBeFocused()
    await expect(first).not.toBeChecked()
    await expect(first).toHaveCSS('opacity', '0.45')

    // 키보드로 초점을 옮겨야 :focus-visible이 적용된다.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')

    await expect(first).toBeFocused()
    await expect(first).toHaveCSS('opacity', '1')
  })

  test('약정 조건을 온디맨드로 바꾸면 비용 증가를 표시하고, 새로 고쳐도 실험 설정을 유지한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: '약정 조건 실험 켜기' }).check()
    const commitment = card(page, '약정 조건')
    await expect(commitment.getByText('입력할 값: 새 단가 조건')).toBeVisible()

    await commitment.getByLabel('새 단가 조건').selectOption('on_demand')

    await expect(commitment.getByText('계산함')).toBeVisible()
    await expect(commitment.getByText(/^기준 대비 \+\$[\d.]+[KM]?\([\d.]+% 높음\)$/)).toBeVisible()
    await expect(commitment.getByText('NeoCloud GPU · A100: 약정 없음')).toBeVisible()
    await expect(
      totals(page).getByText('계산한 실험 1개를 함께 적용해 다시 계산했다.'),
    ).toBeVisible()
    await expect(
      page.getByRole('region', { name: '실험 효과' }).getByRole('group', { name: /누적 기준으로/ }),
    ).toBeVisible()

    await page.reload()

    await expect(card(page, '약정 조건').getByLabel('새 단가 조건')).toHaveValue('on_demand')
    await expect(card(page, '약정 조건').getByText('계산함')).toBeVisible()
  })

  test('범위를 벗어난 가동률은 입력 칸 아래에 허용 범위를 표시한다', async ({ page }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }).check()
    const gpu = card(page, 'GPU 운영 조건')
    await expect(gpu.getByText('가동률과 여유율 중 하나 이상을 입력한다.')).toBeVisible()

    await gpu.getByLabel('목표 가동률(%)').fill('150')

    await expect(gpu.getByText('입력 오류')).toBeVisible()
    await expect(gpu.getByLabel('목표 가동률(%)')).toHaveAttribute('aria-invalid', 'true')
    await expect(gpu.getByText('0%보다 크고 100% 이하로 입력한다.')).toBeVisible()
  })
})
