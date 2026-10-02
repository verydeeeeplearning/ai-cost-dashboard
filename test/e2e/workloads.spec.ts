import { test, expect } from '@playwright/test'

test('부분 입력의 검토 홈은 비용 없이 6개 메뉴·계속 검토·별도 예시를 제공한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await page
    .getByRole('textbox', { name: /년차 직원 수/ })
    .first()
    .fill('123')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '검토 홈', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '검토할 안을 선택한다' })).toBeVisible()
  await expect(page.getByRole('list', { name: '검토 흐름' }).getByRole('listitem')).toHaveCount(6)
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: '예시 보기', exact: true }).click()
  const example = await popup
  await expect(
    example.getByRole('note', {
      name: '예시 자료다. 개인이나 조직의 실제 입력을 대신하지 않는다.',
    }),
  ).toBeVisible()
  await example.close()
  await page.getByRole('link', { name: '업무·조건에서 계속 검토', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /년차 직원 수/ }).first()).toHaveValue('123')
  await page.reload()
  await expect(page.getByRole('combobox', { name: '견적 방식', exact: true })).toHaveValue('')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await expect(page.getByRole('textbox', { name: /년차 직원 수/ }).first()).toHaveValue('')
  await expect(page.getByRole('combobox', { name: /기준자료 대안 선택$/ })).toHaveValue('')
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
})

test('업무 하나의 수요만 입력한 초안은 선택·기준 없이 전체 모델 후보와 참고 비용을 비교한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await expect(page.getByRole('textbox', { name: /년차 직원 수/ }).first()).toBeVisible()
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
  await expect(page.getByRole('button', { name: / 적용$/ }).first()).toBeEnabled()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page.goBack()
  await expect(page.getByRole('textbox', { name: /년차 직원 수/ }).first()).toHaveValue('100')
  await expect(page.getByRole('combobox', { name: /기준자료 대안 선택$/ })).toHaveValue('')
  await expect(page.getByText(/기준 조합: 미설정/)).toBeVisible()
})

test('모든 업무의 선택을 마쳐도 기준은 미설정이며 확인한 뒤에만 전체 입력을 주소에 기록한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await page.getByRole('button', { name: '표 보기', exact: true }).click()
  await page.getByRole('combobox', { name: '단가 조건', exact: true }).selectOption('on_demand')
  for (const field of await page.getByRole('textbox', { name: /년차 직원 수/ }).all())
    await field.fill('100')
  for (const field of await page.getByRole('textbox', { name: /참여율\(%\)/ }).all())
    await field.fill('50')
  for (const button of await page.getByRole('button', { name: /참고값 적용$/ }).all())
    await button.click()
  await page.getByRole('button', { name: '업무 보기', exact: true }).click()
  const work = page.getByRole('combobox', { name: '대상 업무', exact: true })
  const ids = await work
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
  for (const id of ids) {
    await work.selectOption(id)
    const select = page.getByRole('combobox', { name: /기준자료 대안 선택$/ })
    const option = await select.locator('option').nth(1).getAttribute('value')
    await select.selectOption(option!)
  }
  await expect(page.getByText(/기준 조합: 미설정/)).toBeVisible()
  const baseline = page.getByRole('button', { name: '최초 기준 조합 설정', exact: true })
  await expect(baseline).toBeEnabled()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await baseline.click()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(page.getByText(/기준 조합: 미설정/)).toBeVisible()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await baseline.click()
  await page.getByRole('button', { name: '현재 선택을 기준으로 설정', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.has('s')).toBe(true)
  await expect(page.getByText(/기준 조합: 미설정/)).toHaveCount(0)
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
  await page.getByRole('main').getByRole('link', { name: '검토 홈', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goBack()
  await expect(page.getByRole('textbox', { name: /요청당 입력 토큰/ }).first()).toHaveValue('0')
  await expect(page.getByText(/새로고침하거나 탭을 닫으면 잃을 수/)).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  await page.reload()
  await expect(page.getByRole('combobox', { name: '견적 방식', exact: true })).toHaveValue('')
})
