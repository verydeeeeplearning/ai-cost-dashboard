import { openExample } from '../support/example-page'
import { expect, test, type Page } from '@playwright/test'

const bar = (page: Page) => page.getByRole('banner', { name: '시나리오 정보' })
const library = (page: Page) => page.getByRole('dialog', { name: '시나리오 저장·불러오기' })

async function openLibrary(page: Page) {
  await bar(page).getByRole('button', { name: '브라우저 저장·불러오기' }).click()
  await expect(library(page)).toBeVisible()
}

async function saveAs(page: Page, name: string) {
  await openLibrary(page)
  await library(page).getByRole('textbox', { name: '시나리오 이름' }).fill(name)
  await library(page).getByRole('button', { name: '저장', exact: true }).click()
  await expect(library(page).getByText(`'${name}' 시나리오를 저장했다.`)).toBeVisible()
}

test.describe('시나리오 저장·불러오기', () => {
  test('창 밖 초점에서 Shift+Tab을 누르면, 창의 마지막 요소로 초점이 이동한다', async ({
    page,
  }) => {
    await openExample(page, '/mix')
    await saveAs(page, '초점 순환안')
    await bar(page)
      .getByRole('button', { name: '브라우저 저장·불러오기' })
      .evaluate((button) => (button as HTMLElement).focus())
    await page.keyboard.press('Shift+Tab')
    await expect(library(page).getByRole('button', { name: '삭제', exact: true })).toBeFocused()
  })
  test('직원 수를 바꾼 시나리오를 저장하고, 다른 값으로 바꿔 새로 고친 뒤 불러오면 저장한 값으로 다시 계산한다', async ({
    page,
  }) => {
    await openExample(page, '/mix')
    const total = page.getByTestId('selected-total')
    await expect(total).toHaveText('$1.74M')
    const employees = page.getByLabel('1년차 직원 수', { exact: true })
    // 1년차 직원 수가 3,000명이면 선택 조합 합계는 $1.71M, 9,000명이면 $1.79M이다.
    await employees.fill('3000')
    await expect(total).toHaveText('$1.71M')

    await saveAs(page, '1년차 3천 명')
    await library(page).getByRole('button', { name: '닫기' }).click()
    await employees.fill('9000')
    await expect(total).toHaveText('$1.79M')
    await page.reload()
    await expect(employees).toHaveValue('9000')

    await openLibrary(page)
    await library(page)
      .getByRole('listitem')
      .filter({ hasText: '1년차 3천 명' })
      .getByRole('button', { name: '불러오기' })
      .click()

    await expect(library(page)).toBeHidden()
    await expect(bar(page).getByRole('status', { name: '작업 상태' })).toHaveText(
      "'1년차 3천 명' 시나리오를 불러왔다.",
    )
    await expect(employees).toHaveValue('3000')
    await expect(total).toHaveText('$1.71M')
    // 불러온 시나리오를 주소에 기록하므로 새로 고쳐도 유지한다.
    await page.reload()
    await expect(employees).toHaveValue('3000')
    await expect(total).toHaveText('$1.71M')
  })

  test('저장을 더블 클릭하면 한 번 저장하고, 시나리오를 바꾼 뒤 같은 이름으로 저장하면 바꿀지 묻고, 삭제한 시나리오는 새로 고친 뒤에도 목록에 없다', async ({
    page,
  }) => {
    await openExample(page, '/')
    await expect(bar(page).getByRole('button', { name: 'CSV 내보내기' })).toBeVisible()
    await openLibrary(page)
    await library(page).getByRole('textbox', { name: '시나리오 이름' }).fill('검토안')

    await library(page).getByRole('button', { name: '저장', exact: true }).dblclick()

    await expect(library(page).getByText("'검토안' 시나리오를 저장했다.")).toBeVisible()
    await expect(library(page).getByRole('alert')).toHaveCount(0)
    await expect(library(page).getByRole('listitem')).toHaveCount(1)

    await library(page).getByRole('button', { name: '닫기' }).click()
    await bar(page).getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
    await openLibrary(page)
    await library(page).getByRole('button', { name: '저장', exact: true }).click()
    await expect(library(page).getByRole('alert')).toHaveText(
      "'검토안' 이름의 시나리오가 이미 있다. 저장한 시나리오를 현재 시나리오로 바꿀 수 있다.",
    )
    await library(page).getByRole('button', { name: '바꿔 저장' }).click()
    await expect(
      library(page).getByText("'검토안' 시나리오를 현재 시나리오로 바꿨다."),
    ).toBeVisible()
    await expect(library(page).getByRole('listitem')).toHaveCount(1)

    const item = library(page).getByRole('listitem').filter({ hasText: '검토안' })
    await item.getByRole('button', { name: '삭제', exact: true }).click()
    await item.getByRole('button', { name: '삭제 확인' }).click()
    await expect(library(page).getByText('저장한 시나리오가 없다.')).toBeVisible()

    await page.reload()
    await openLibrary(page)
    await expect(library(page).getByText('저장한 시나리오가 없다.')).toBeVisible()
  })

  test('요약, 전환 지점, 비용 절감 실험 화면에서 저장한 시나리오를 불러오면 불러온 시나리오로 화면을 다시 시작하고, 이어서 실험을 켜도 불러온 값을 유지한다', async ({
    page,
  }) => {
    const nav = page.getByRole('navigation', { name: '화면' })
    const employees = page.getByLabel('1년차 직원 수', { exact: true })
    // 연차 버튼의 이름에는 그 연차의 월 사용량이 들어가므로, 1년차 직원 수가 바뀌면 1년차 버튼의 이름이 바뀐다.
    const yearOnePreset = page
      .getByRole('group', { name: '연차 사용량' })
      .getByRole('button', { name: /^1년차 / })
    // 요약 화면은 추천 조합 기준으로 표시하므로, 불러온 선택 조합의 금액은 계산 기준 안내에서 확인한다.
    const summarySelected = page.getByTestId('summary-basis')
    const experimentsBase = page
      .getByRole('region', { name: '실험 결과 요약' })
      .getByText(/^\$[\d.]+M$/)
      .first()
    const loadSaved = async () => {
      await openLibrary(page)
      await library(page)
        .getByRole('listitem')
        .filter({ hasText: '1년차 3천 명' })
        .getByRole('button', { name: '불러오기' })
        .click()
      await expect(library(page)).toBeHidden()
    }
    // 1년차 직원 수가 3,000명이면 선택 조합 합계는 $1.71M, 9,000명이면 $1.79M이다.
    await openExample(page, '/mix')
    await employees.fill('3000')
    await expect(page.getByTestId('selected-total')).toHaveText('$1.71M')
    await saveAs(page, '1년차 3천 명')
    await library(page).getByRole('button', { name: '닫기' }).click()
    await nav.getByRole('link', { name: '전환 지점' }).click()
    const crossoverAt3000 = await yearOnePreset.textContent()
    await nav.getByRole('link', { name: '비용·개선' }).click()
    await employees.fill('9000')
    await expect(page.getByTestId('selected-total')).toHaveText('$1.79M')

    await nav.getByRole('link', { name: '검토 홈' }).click()
    await expect(summarySelected).toContainText('현재 선택 조합은 $1.79M')
    await loadSaved()
    await expect(summarySelected).toContainText('현재 선택 조합은 $1.71M')

    await nav.getByRole('link', { name: '비용·개선' }).click()
    await employees.fill('9000')
    await nav.getByRole('link', { name: '전환 지점' }).click()
    await expect(yearOnePreset).not.toHaveText(crossoverAt3000 ?? '')
    await loadSaved()
    await expect(yearOnePreset).toHaveText(crossoverAt3000 ?? '')

    await nav.getByRole('link', { name: '비용·개선' }).click()
    await employees.fill('9000')
    await nav.getByRole('link', { name: '비용 절감 실험' }).click()
    await expect(experimentsBase).toHaveText('$1.79M')
    await loadSaved()
    await expect(experimentsBase).toHaveText('$1.71M')
    await page.getByRole('checkbox', { name: '약정 조건 실험 켜기' }).check()
    await nav.getByRole('link', { name: '비용·개선' }).click()
    await expect(employees).toHaveValue('3000')
  })

  test('마지막 항목을 삭제해 초점이 목록 제목에 있을 때 Tab을 누르면 초점이 창 밖으로 나가지 않고 창의 처음 요소로 이동한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openExample(page, '/mix')
    await saveAs(page, 'A안')
    const entry = library(page).getByRole('listitem').filter({ hasText: 'A안' })
    await entry.getByRole('button', { name: '삭제' }).click()
    await entry.getByRole('button', { name: '삭제 확인' }).click()
    await expect(library(page).getByText('저장한 시나리오가 없다.')).toBeVisible()
    await expect(library(page).getByRole('heading', { name: '저장한 시나리오' })).toBeFocused()

    await page.keyboard.press('Tab')

    await expect(library(page).getByRole('button', { name: '닫기' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(library(page)).toBeHidden()
    await expect(page).toHaveURL(/\/mix/)
  })

  test('브라우저 저장소의 읽을 수 없는 항목은 목록에서 제외하고 개수를 알린다', async ({
    page,
  }) => {
    await openExample(page, '/')
    await expect(bar(page).getByRole('button', { name: 'CSV 내보내기' })).toBeVisible()
    await page.evaluate(() => localStorage.setItem('ai-cost-dashboard:scenario:broken', '{'))

    await openLibrary(page)

    await expect(
      library(page).getByText('읽을 수 없는 저장 항목 1개는 목록에서 제외했다.'),
    ).toBeVisible()
    await expect(library(page).getByText('저장한 시나리오가 없다.')).toBeVisible()
  })

  test('공유 링크를 복원할 수 없는 오류 상태에서도 저장한 시나리오를 불러와 계산을 시작한다', async ({
    page,
  }) => {
    await openExample(page, '/')
    await expect(bar(page).getByRole('button', { name: 'CSV 내보내기' })).toBeVisible()
    await saveAs(page, '복구용')
    await library(page).getByRole('button', { name: '닫기' }).click()

    await openExample(page, '/?s=broken$$')
    await expect(bar(page)).toContainText('시나리오를 준비하지 못했다.')
    await openLibrary(page)
    await expect(library(page).getByRole('textbox', { name: '시나리오 이름' })).toHaveCount(0)
    await library(page)
      .getByRole('listitem')
      .filter({ hasText: '복구용' })
      .getByRole('button', { name: '불러오기' })
      .click()

    await expect(bar(page).getByRole('status', { name: '작업 상태' })).toHaveText(
      "'복구용' 시나리오를 불러왔다.",
    )
    await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()
    await expect(bar(page).getByRole('button', { name: 'CSV 내보내기' })).toBeVisible()
  })
})
