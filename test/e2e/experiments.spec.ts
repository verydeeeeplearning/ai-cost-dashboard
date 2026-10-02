import { openExample } from '../support/example-page'
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const settings = (page: Page) => page.getByRole('region', { name: '실험 설정' })
const card = (page: Page, name: string) => settings(page).getByRole('region', { name })
const totals = (page: Page) => page.getByRole('region', { name: '실험 결과 요약' })

async function openExperiments(page: Page) {
  await openExample(page, '/')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '비용 절감 실험' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: '비용 절감 실험' })).toBeVisible()
  await expect(settings(page)).toBeVisible()
}

test.describe('비용 절감 실험 화면', () => {
  test('문맥 개선을 채택한 뒤 새로 고침·브라우저 저장·보고·JSON/CSV가 같은 금액을 사용한다', async ({
    page,
  }) => {
    await openExperiments(page)
    const before = JSON.parse(
      Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
    ).scenario
    await card(page, '컨텍스트 조정')
      .getByRole('checkbox', { name: '컨텍스트 조정 실험 켜기' })
      .check()
    await card(page, '컨텍스트 조정')
      .getByRole('textbox', { name: '입력 토큰 감소율(%)' })
      .fill('20')
    const adopt = page
      .getByRole('region', { name: '개선안 채택' })
      .getByRole('button', { name: '개선안 채택', exact: true })
    await expect(adopt).toBeEnabled()
    await adopt.click()
    await expect(page.getByText('채택한 규칙을 원본 수요에 한 번 적용한 현재안이다.')).toBeVisible()
    await page.reload()
    await expect(page.getByText('채택한 규칙을 원본 수요에 한 번 적용한 현재안이다.')).toBeVisible()
    const adopted = JSON.parse(
      Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
    ).scenario
    expect(adopted.periods).toEqual(before.periods)
    expect(adopted.workloads).toEqual(before.workloads)
    expect(adopted.baselineSelection).toEqual(before.baselineSelection)
    expect(adopted.adoptedImprovements.contextReduction.reduction).toBe('0.2')
    await page.getByRole('button', { name: '브라우저 저장·불러오기', exact: true }).click()
    const library = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
    await library
      .getByRole('textbox', { name: '시나리오 이름', exact: true })
      .fill('채택한 문맥 비교안')
    await library.getByRole('button', { name: '저장', exact: true }).click()
    await expect(library.getByText("'채택한 문맥 비교안' 시나리오를 저장했다.")).toBeVisible()
    await library.getByRole('button', { name: '닫기', exact: true }).click()
    await page.getByRole('link', { name: '검토·승인', exact: true }).click()
    await page.getByRole('link', { name: '전체 보고서 보기', exact: true }).click()
    await expect(page.getByRole('heading', { name: '채택한 개선 규칙' })).toBeVisible()
    const jsonDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: 'JSON 내보내기', exact: true }).click()
    const json = await jsonDownload
    const document = JSON.parse(await readFile((await json.path())!, 'utf8'))
    const csvDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: 'CSV 내보내기', exact: true }).click()
    const csv = await csvDownload
    const content = await readFile((await csv.path())!, 'utf8')
    expect(document.version).toBe(2)
    expect(document.scenario.adoptedImprovements).toEqual(adopted.adoptedImprovements)
    expect(content).toContain(
      `,${document.selected.cumulative.amount},${document.selected.cumulative.currency},`,
    )
  })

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
      page
        .getByRole('region', { name: '실험 효과', exact: true })
        .getByRole('group', { name: /누적 기준으로/ }),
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
    const chart = page.getByRole('region', { name: '실험 효과', exact: true })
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
    // 약정 조건 실험은 온디맨드 단가(Infra TCO!Y51)로 다시 계산한다.
    await expect(experiment).toContainText('Infra TCO!Y51')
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
    await page.keyboard.press('Escape')

    // GPU 대안을 선택한 업무는 리서치·의사결정이다. 기준 시나리오는 1년 예약 단가(Infra TCO!AA51)를, 약정 조건 실험은
    // 온디맨드 단가(Infra TCO!Y51)를 사용한다.
    await page
      .getByRole('table', { name: '업무별 실험 효과' })
      .getByRole('button', { name: '리서치·의사결정 실험별 금액 근거 보기' })
      .click()
    const research = page.getByRole('dialog', { name: '리서치·의사결정 실험별 금액 근거' })
    const priceRow = (section: string) =>
      research
        .getByRole('region', { name: new RegExp(`^${section} · 1년차`) })
        .getByRole('row', { name: /^GPU 단가/ })
    await expect(priceRow('기준 시나리오')).toContainText('Infra TCO!AA51')
    await expect(priceRow('약정 조건')).toContainText('Infra TCO!Y51')
  })

  test('가동률을 바꾼 GPU 운영 조건 실험의 근거는 환산한 처리량을 계산값으로 표시하고, 환산 전 처리량과 두 가동률의 원본 위치를 표시한다', async ({
    page,
  }) => {
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }).check()
    const gpu = card(page, 'GPU 운영 조건')
    await gpu.getByLabel('목표 가동률(%)').fill('90')
    await expect(gpu.getByText('계산함')).toBeVisible()

    await page
      .getByRole('table', { name: '업무별 실험 효과' })
      .getByRole('button', { name: '리서치·의사결정 실험별 금액 근거 보기' })
      .click()

    // 워크북 처리량 2,000,000,000(Infra TCO!AD49, 가동률 75%)을 목표 가동률 90%로 환산하면 2,400,000,000이다.
    const section = page
      .getByRole('dialog', { name: '리서치·의사결정 실험별 금액 근거' })
      .getByRole('region', { name: /^GPU 운영 조건 · 1년차/ })
    const row = (name: RegExp) => section.getByRole('row', { name })
    await expect(row(/^GPU당 월 처리량/)).toContainText('2,400,000,000')
    await expect(row(/^GPU당 월 처리량/)).toContainText('계산값')
    await expect(row(/^환산 전 GPU당 월 처리량/)).toContainText('2,000,000,000')
    await expect(row(/^환산 전 GPU당 월 처리량/)).toContainText('Infra TCO!AD49')
    await expect(row(/^기준 가동률/)).toContainText('Infra TCO!AD49')
    await expect(row(/^목표 가동률/)).toContainText('사용자 입력')
    await expect(row(/^여유율/)).toContainText('Infra TCO!AE36')
  })

  test('390×844의 근거 창에서도 셀 위치의 공백 없는 부분(시트!셀)은 두 줄로 나뉘지 않고, 값 열의 숫자와 단위는 각각 한 줄에 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExperiments(page)
    await settings(page).getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }).check()
    const gpu = card(page, 'GPU 운영 조건')
    await gpu.getByLabel('목표 가동률(%)').fill('90')
    await expect(gpu.getByText('계산함')).toBeVisible()
    await page
      .getByRole('table', { name: '업무별 실험 효과' })
      .getByRole('button', { name: '리서치·의사결정 실험별 금액 근거 보기' })
      .click()
    const dialog = page.getByRole('dialog', { name: '리서치·의사결정 실험별 금액 근거' })
    await expect(dialog).toBeVisible()

    // 값 열의 긴 숫자와 단위가 출처 열의 폭을 줄이면, 'TCO!AE3'과 '6'처럼 셀 위치가 중간에서 나뉜다. 시트 이름의
    // 공백('Infra TCO')에서 줄을 바꾸는 것은 허용하므로, 공백이 없는 '시트!셀' 부분만 검사한다. 또한 검사한 부분이
    // 0개이면 열 제목이나 구조가 바뀌어 검사 대상이 없어진 것이므로 실패하게 한다.
    const sources = await dialog.evaluate((node) => {
      const result: string[] = []
      let checked = 0
      for (const table of Array.from(node.querySelectorAll('table'))) {
        const headers = Array.from(table.querySelectorAll('thead th'))
        const column = headers.findIndex((header) => header.textContent === '출처')
        if (column < 0) continue
        for (const row of Array.from(table.querySelectorAll('tbody tr'))) {
          const cell = row.children[column]
          const text = cell?.firstChild
          if (text === null || text === undefined || text.nodeType !== Node.TEXT_NODE) continue
          for (const token of (text.textContent ?? '').matchAll(
            /[^\s!]+![A-Z]+\d+(:[A-Z]+\d+)?/g,
          )) {
            const range = document.createRange()
            range.setStart(text, token.index)
            range.setEnd(text, token.index + token[0].length)
            const lines = new Set(
              Array.from(range.getClientRects(), (rect) => Math.round(rect.top)),
            )
            checked += 1
            if (lines.size > 1) result.push(token[0])
          }
        }
      }
      return { checked, broken: result }
    })
    expect(sources.checked).toBeGreaterThan(0)
    expect(sources.broken).toEqual([])

    // 값 열은 숫자와 단위 사이에서만 줄을 바꾸므로, 숫자 부분과 단위 부분은 각각 한 줄이다. 또한 검사한 부분이 0개이면
    // 속성 이름이나 구조가 바뀌어 검사 대상이 없어진 것이므로 실패하게 한다.
    const units = await dialog.evaluate((node) => {
      const parts = Array.from(node.querySelectorAll('td[data-wrap="unit"] > span'))
      return {
        checked: parts.length,
        split: parts.flatMap((part) => {
          const lines = new Set(Array.from(part.getClientRects(), (rect) => Math.round(rect.top)))
          return lines.size > 1 ? [part.textContent ?? ''] : []
        }),
      }
    })
    expect(units.checked).toBeGreaterThan(0)
    expect(units.split).toEqual([])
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
