import { test, expect } from '@playwright/test'

test('부분 초안에서 모델·GPU·아시아 가격을 검토하고 최초 기준 설정 후 같은 근거로 계산한다', async ({
  page,
}) => {
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await page.getByRole('combobox', { name: '단가 조건', exact: true }).selectOption('on_demand')
  await page.getByRole('button', { name: '표 보기', exact: true }).click()
  for (const field of await page.getByRole('textbox', { name: /년차 직원 수/ }).all())
    await field.fill('100')
  for (const field of await page.getByRole('textbox', { name: /참여율\(%\)/ }).all())
    await field.fill('50')
  for (const button of await page.getByRole('button', { name: /참고값 적용$/ }).all())
    await button.click()
  await page.getByRole('link', { name: '조건으로 후보 비교', exact: true }).click()
  const gpu = page.getByRole('link', { name: 'GPU로 비교', exact: true }).first()
  await expect(gpu).toBeVisible()
  const context = JSON.parse(
    new URL((await gpu.getAttribute('href'))!, 'http://localhost').searchParams.get('hw')!,
  ).settings
  await gpu.click()
  await expect(page).toHaveURL(/\/hardware\?/)
  await expect(page.getByRole('combobox', { name: 'GPU 비교 업무', exact: true })).toHaveValue(
    context.workloadId,
  )
  await expect(page.getByRole('combobox', { name: 'GPU 측정 모델', exact: true })).toHaveValue(
    context.modelKey,
  )
  const region = page.getByLabel('가격 지역')
  await region.selectOption('asia')
  await expect(region).toHaveValue('asia')
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  const apply = page.getByRole('button', { name: /B200 하드웨어를.*조합에 적용/ })
  await expect(apply).toBeEnabled()
  await apply.click()
  await expect(page.getByRole('status', { name: '하드웨어 적용 결과' })).toContainText('적용했다')
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page.getByRole('link', { name: '업무·조건에서 최초 기준 설정', exact: true }).click()
  const work = page.getByRole('combobox', { name: '대상 업무', exact: true })
  await expect(work).toBeVisible()
  const ids = await work
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
  for (const id of ids) {
    await work.selectOption(id)
    const select = page.getByRole('combobox', { name: /기준자료 대안 선택$/ })
    if ((await select.inputValue()) !== '') continue
    await select.selectOption((await select.locator('option').nth(1).getAttribute('value'))!)
  }
  await page.getByRole('button', { name: '최초 기준 조합 설정', exact: true }).click()
  await page.getByRole('button', { name: '현재 선택을 기준으로 설정', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.has('s')).toBe(true)
  const scenario = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  const hardware = scenario.hardwareOptions[0]
  expect(scenario.selection[context.workloadId]).toBe(hardware.optionId)
  expect(scenario.baselineSelection).toEqual(scenario.selection)
  expect(hardware.modelKey).toBe(context.modelKey)
  expect(hardware.price.entryId).toBeTruthy()
  expect(hardware.workloads[context.workloadId].curveId).toBeTruthy()
  await page.getByRole('link', { name: '비용·개선', exact: true }).click()
  const hosting = hardware.hosting === 'hyperscaler' ? 'Hyperscaler' : 'NeoCloud'
  await expect(
    page.getByRole('columnheader', { name: new RegExp(`${hosting} GPU · B200`) }),
  ).toBeVisible()
  await page.reload()
  const restored = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  expect(restored).toEqual(scenario)
  await page.getByRole('button', { name: '브라우저 저장·불러오기', exact: true }).click()
  const library = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
  await library.getByRole('textbox', { name: '시나리오 이름', exact: true }).fill('GPU 최초 검토안')
  await library.getByRole('button', { name: '저장', exact: true }).click()
  await expect(library.getByText("'GPU 최초 검토안' 시나리오를 저장했다.")).toBeVisible()
  await library.getByRole('button', { name: '닫기', exact: true }).click()
  await page.getByRole('link', { name: '검토·승인', exact: true }).click()
  expect(
    JSON.parse(Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString())
      .scenario,
  ).toEqual(scenario)
})

test('전체 GPU 적용에서 전환 지점으로 이동해 같은 업무와 API를 유지하고 임시 조작으로 입력을 바꾸지 않는다', async ({
  page,
}) => {
  await page.goto('/hardware?example=1')
  await page.getByLabel('대상 업무').selectOption('research')
  await page
    .getByRole('button', {
      name: 'B200 하드웨어를 리서치·의사결정 업무의 조합에 적용',
      exact: true,
    })
    .click()
  const link = page.getByRole('link', { name: '같은 업무·API로 전환 지점 확인', exact: true })
  await expect(link).toBeVisible()
  const before = new URL((await link.getAttribute('href'))!, 'http://localhost')
  const input = before.searchParams.get('s')
  await link.click()
  await expect(page).toHaveURL(/\/crossover\?/)
  expect(new URL(page.url()).searchParams.get('workload')).toBe('research')
  expect(new URL(page.url()).searchParams.get('api')).toBe(before.searchParams.get('api'))
  await expect(
    page.getByText(
      '사용량·처리량·운영비 조작은 이 화면의 참고 분석에만 사용한다. 측정값 불러오기는 현재 입력의 처리량 근거를 바꾼다.',
    ),
  ).toBeVisible()
  expect(new URL(page.url()).searchParams.get('s')).toBe(input)
})
