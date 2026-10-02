import { test, expect } from '@playwright/test'

test('업무 하나의 수요만 입력한 초안은 선택·기준 없이 전체 모델 후보와 참고 비용을 비교한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  for (const field of await page.getByRole('textbox', { name: /년차 직원 수/ }).all())
    await field.fill('100')
  for (const field of await page.getByRole('textbox', { name: /참여율\(%\)/ }).all())
    await field.fill('50')
  for (const button of await page.getByRole('button', { name: /참고값 적용$/ }).all())
    await button.click()
  await page.getByRole('link', { name: '조건으로 후보 비교', exact: true }).click()
  await expect(page.getByRole('table', { name: '모델별 성능과 비용' })).toBeVisible()
  await expect(
    page.getByText('대상 업무 수요의 참고 비용이다. 전체 견적 금액이나 기준 대비 절감액은 아니다.'),
  ).toBeVisible()
  await expect(page.getByText(/품질 조건을 설정하지 않아/)).toBeVisible()
  await expect(page.getByText(/후보 표.*그래프 제외/)).toBeVisible()
  await expect(page.getByRole('button', { name: / 적용$/ })).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('textbox', { name: /년차 직원 수/ }).first()).toHaveValue('100')
})

test('업무 입력은 빈칸에서 시작하고 참고값 일부만 적용하며 표 보기와 모바일에서도 값을 유지한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await expect(page.getByRole('heading', { name: '업무·조건', exact: true })).toBeVisible()
  const mode = page.getByRole('combobox', { name: '견적 방식', exact: true })
  await expect(mode).toHaveValue('')
  await mode.selectOption('enterprise')
  const input = page
    .getByRole('textbox')
    .filter({ hasNot: page.locator('[readonly]') })
    .first()
  await expect(input).toHaveValue('')
  await page.getByRole('button', { name: '필수 입력 확인' }).click()
  await expect(input).toBeFocused()
  const buttons = page.getByRole('button', { name: /요청당 입력 토큰 참고값 적용/ })
  await buttons.first().click()
  const tokens = page.getByRole('textbox', { name: /요청당 입력 토큰/ }).first()
  await expect(tokens).not.toHaveValue('')
  await tokens.fill('0')
  await page.getByRole('button', { name: '표 보기', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /요청당 입력 토큰/ }).first()).toHaveValue('0')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: '업무 보기', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /요청당 입력 토큰/ }).first()).toHaveValue('0')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
  await expect(
    page.getByRole('status').filter({ hasText: '월 수요: 계산 조건 입력 필요' }),
  ).toBeVisible()
  await page.getByRole('link', { name: '검토 홈', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goBack()
  await expect(page.getByRole('textbox', { name: /요청당 입력 토큰/ }).first()).toHaveValue('0')
  await expect(page.getByText(/새로고침하거나 탭을 닫으면 잃을 수/)).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  await page.reload()
  await expect(page.getByRole('combobox', { name: '견적 방식', exact: true })).toHaveValue('')
})
