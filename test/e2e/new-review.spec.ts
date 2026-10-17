import { test, expect } from '@playwright/test'
import { enterpriseTestArtifactDirectory } from '../support/enterprise-test-storage'
import { resolve } from 'node:path'

test('분석 도구는 주 메뉴의 중복 주소를 제거하고 고유 기능 5개를 표시한다', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '화면' })
  await expect(nav.getByText('상세 화면', { exact: true })).toHaveCount(0)
  await nav.getByText('분석 도구', { exact: true }).click()
  const tools = nav.getByRole('list', { name: '분석 도구' })
  await expect(tools.getByRole('link')).toHaveCount(5)
  const primaryPaths = await nav
    .getByRole('list', { name: '검토 흐름' })
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname))
  const toolPaths = await tools
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname))
  expect(toolPaths).toEqual(['/crossover', '/hardware', '/experiments', '/catalog', '/report'])
  expect(toolPaths.filter((path) => primaryPaths.includes(path))).toEqual([])
  await page.screenshot({
    path: resolve(
      enterpriseTestArtifactDirectory('main-analysis-navigation'),
      'dw-analysis-nav.png',
    ),
  })
})

test('검토 홈에서 수요·API 적용·최초 기준·비용·브라우저 저장·보고서까지 같은 입력으로 이어진다', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '새 검토 시작', exact: true }).click()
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
  await page
    .getByRole('button', { name: /^.*API.*적용$/ })
    .first()
    .click()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page.getByRole('link', { name: '업무·조건', exact: true }).click()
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
  const input = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  expect(input.baselineSelection).toEqual(input.selection)
  expect(new URL(page.url()).searchParams.has('example')).toBe(false)
  await page.getByRole('link', { name: '비용·개선', exact: true }).click()
  await expect(page.getByRole('region', { name: '선택 조합 합계', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '브라우저 저장·불러오기', exact: true }).click()
  const library = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
  await library.getByRole('textbox', { name: '시나리오 이름', exact: true }).fill('새 검토 완료안')
  await library.getByRole('button', { name: '저장', exact: true }).click()
  await expect(library.getByText("'새 검토 완료안' 시나리오를 저장했다.")).toBeVisible()
  await library.getByRole('button', { name: '닫기', exact: true }).click()
  await page.getByRole('link', { name: '검토·승인', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const final = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  expect(final).toEqual(input)
})

test('새 방문의 검토 홈은 예시 비용 없이 6개 메뉴로 시작하고 직접 분석 진입은 필요한 입력을 안내한다', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: '검토할 안을 선택한다', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('list', { name: '검토 흐름' }).getByRole('listitem')).toHaveCount(6)
  await expect(page.getByRole('group', { name: '필요 예산', exact: true })).toHaveCount(0)
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page.getByRole('button', { name: '새 검토 시작', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '견적 방식', exact: true })).toHaveValue('')
  for (const path of ['/report', '/report/brief', '/mix', '/experiments', '/crossover']) {
    await page.goto(path)
    await expect(page.getByRole('link', { name: '업무·조건 입력', exact: true })).toBeVisible()
    expect(new URL(page.url()).searchParams.has('s')).toBe(false)
    await expect(page.getByRole('group', { name: '필요 예산', exact: true })).toHaveCount(0)
  }
  await page.goto('/models')
  await expect(page.getByRole('table', { name: '모델별 성능과 비용' })).toBeVisible()
  await expect(page.getByRole('button', { name: / · native_api 적용/ })).toHaveCount(0)
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
})
