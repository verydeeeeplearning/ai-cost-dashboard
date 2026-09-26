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

  test('컨텍스트 조정과 GPU 운영 조건을 함께 적용하면 전체를 다시 계산하고, 실험별 차이 합계와 결합 차이가 다르면 실험 간 중복 효과를 표시한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: '컨텍스트 조정 실험 켜기' }).check()
    await card(page, '컨텍스트 조정')
      .getByLabel(/감소율/)
      .fill('30')
    await settings(page).getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }).check()
    await card(page, 'GPU 운영 조건').getByLabel('목표 가동률(%)').fill('90')

    await expect(
      totals(page).getByText('계산한 실험 2개를 함께 적용해 다시 계산했다.'),
    ).toBeVisible()
    const overlap = totals(page).getByRole('group', { name: '실험 간 중복 효과' })
    await expect(
      overlap.getByText(
        /^실험별 차이의 합계는 \$[\d.]+[KM]? 절감이고, 결합 차이는 \$[\d.]+[KM]? 절감이다\./,
      ),
    ).toBeVisible()
    // 두 실험이 모두 GPU 수를 줄이므로 실험별 절감액을 더하면 결합 절감액보다 크다.
    await expect(overlap.getByText(/^\$[1-9][\d.]*[KM]?$/)).toBeVisible()
    const chart = page.getByRole('region', { name: '실험 효과' })
    await chart.getByRole('button', { name: '표' }).click()
    await expect(chart.getByRole('rowheader', { name: /^실험별 차이 합계\(참고\)/ })).toBeVisible()
    await expect(chart.getByRole('rowheader', { name: /^모든 실험 적용/ })).toBeVisible()
  })

  test('지표, 실험 카드, 업무별 표의 근거 보기에서 금액의 산식과 원본 위치를 확인한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: '약정 조건 실험 켜기' }).check()
    await card(page, '약정 조건').getByLabel('새 단가 조건').selectOption('on_demand')
    await expect(card(page, '약정 조건').getByText('계산함')).toBeVisible()

    await card(page, '약정 조건')
      .getByRole('button', { name: '약정 조건 실험 결과 근거 보기' })
      .click()

    const experiment = page.getByRole('dialog', { name: '약정 조건 실험 결과 근거' })
    await expect(experiment).toContainText('차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액')
    await expect(experiment.getByRole('heading', { name: 'GPU 임대 비용' }).first()).toBeVisible()
    await expect(experiment).toContainText('약정 조건 실험 적용 1년차~3년차 누적')
    await page.keyboard.press('Escape')
    await expect(experiment).toBeHidden()

    await totals(page).getByRole('button', { name: '결합 차이 근거 보기' }).click()

    const difference = page.getByRole('dialog', { name: '결합 차이 근거' })
    await expect(difference).toContainText(
      '결합 차이 = 모든 실험 적용 누적 금액 − 기준 시나리오 누적 금액',
    )
    await page.keyboard.press('Escape')

    await page
      .getByRole('table', { name: '업무별 실험 효과' })
      .getByRole('button', { name: '에이전트 자동화 실험별 금액 근거 보기' })
      .click()

    const workload = page.getByRole('dialog', { name: '에이전트 자동화 실험별 금액 근거' })
    await expect(workload).toContainText('기준 시나리오 · 1년차')
    await expect(workload).toContainText('약정 조건 · 1년차')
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
