import { openExample } from '../support/example-page'
import { enterpriseTestArtifactDirectory } from '../support/enterprise-test-storage'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// 모델 성능 비교 화면을 번들 자료(Epoch AI 스냅숏 epoch-2026-09-30, 기준정보 2026-06 워크북)와 기본 시나리오로
// 검증한다. 기본 시나리오의 생산성·운영 업무는 Open API · Basic을 선택했고, 요청 1건은 입력 800토큰, 출력 1,200토큰이다.

const table = (page: Page) => page.getByRole('table', { name: '모델별 성능과 비용' })
const modelRow = (page: Page, name: string) =>
  table(page)
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name, exact: true }) })

test.describe('모델 성능 비교', () => {
  test('수요 없는 초안에서 GPQA를 선택하면 빈 그래프 대신 입력 안내와 후보 표를 표시한다', async ({
    page,
  }) => {
    await page.goto('/models')
    await expect(table(page)).toBeVisible()
    await page.getByLabel('성능 지표', { exact: true }).selectOption('gpqa_diamond')
    const empty = page.getByRole('region', { name: '그래프 표시 조건' })
    await expect(empty).toContainText(
      '업무의 요청당 입력·출력 토큰이 없어 혼합 단가를 계산할 수 없다.',
    )
    await expect(empty.getByRole('link', { name: '업무 수요 입력' })).toHaveAttribute(
      'href',
      '/workloads',
    )
    await expect(
      page.getByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' }),
    ).toHaveCount(0)
    await expect(table(page).getByRole('row')).not.toHaveCount(1)
    await page.screenshot({
      path: resolve(enterpriseTestArtifactDirectory('main-model-empty'), 'dw-graph-empty.png'),
    })
    await empty.getByRole('button', { name: '표로 보기' }).click()
    await expect(page.getByRole('radio', { name: '표', exact: true })).toBeChecked()
    await expect(empty).toHaveCount(0)
    await expect(table(page)).toBeVisible()
  })
  test('같은 경로의 뒤로 가기와 앞으로 가기는 mp의 지표·보기·정렬을 복원한다', async ({ page }) => {
    const first = JSON.stringify({
      settings: { metric: 'gpqa_diamond', weights: 'open' },
      view: 'table',
      sort: 'blended',
    })
    await openExample(page, `/models?mp=${encodeURIComponent(first)}`)
    await expect(page.getByLabel('성능 지표')).toHaveValue('gpqa_diamond')
    const second = JSON.stringify({ settings: { metric: 'eci' }, view: 'table', sort: 'score' })
    await page.evaluate((value) => {
      const url = new URL(location.href)
      url.searchParams.set('mp', value)
      history.pushState(history.state, '', url)
      dispatchEvent(new PopStateEvent('popstate'))
    }, second)
    await expect(page.getByLabel('성능 지표')).toHaveValue('eci')
    await page.goBack()
    await expect(page.getByLabel('성능 지표')).toHaveValue('gpqa_diamond')
    await expect(page.getByLabel('공개 여부')).toHaveValue('open')
    await expect(page.getByRole('radio', { name: '표', exact: true })).toBeChecked()
    await page.goForward()
    await expect(page.getByLabel('성능 지표')).toHaveValue('eci')
  })
  test('모델을 사용하는 API 대안을 적용하면, 업무별 조합 화면에서 해당 업무의 선택이 바뀐다', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/models')
    await expect(table(page)).toBeVisible()
    await expect(page.locator('[role="img"][data-status="ready"]')).toBeVisible()
    const chart = page.getByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' })
    await expect(chart.locator('svg')).toBeVisible()
    await chart.screenshot({
      path: resolve(enterpriseTestArtifactDirectory('main-model-ready'), 'dw-graph-ready.png'),
    })

    // Act
    await modelRow(page, 'Claude Sonnet 4.6')
      .getByRole('button', { name: 'Closed API · Balanced 적용' })
      .click()

    // Assert
    await expect(
      page.getByText(
        '생산성·운영 업무에 Closed API · Balanced를 적용했다. 업무별 조합 화면에서 비용을 다시 확인해야 한다.',
      ),
    ).toBeVisible()
    await expect(modelRow(page, 'Claude Sonnet 4.6')).toContainText('선택한 대안의 모델')
    await page.getByRole('link', { name: '업무별 조합에서 확인' }).click()
    await expect(
      page.getByRole('button', { name: /^생산성·운영 · Closed API · Balanced:/ }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  test('공유 주소의 화면 상태(지표, 공개 여부, 보기 방식, 정렬)를 복원한다', async ({ page }) => {
    // Arrange
    const state = JSON.stringify({
      settings: { metric: 'gpqa_diamond', weights: 'open' },
      view: 'table',
      sort: 'blended',
    })

    // Act
    await openExample(page, `/models?mp=${encodeURIComponent(state)}`)

    // Assert
    await expect(table(page)).toBeVisible()
    await expect(page.getByLabel('성능 지표')).toHaveValue('gpqa_diamond')
    await expect(page.getByLabel('공개 여부')).toHaveValue('open')
    await expect(page.getByRole('radio', { name: '표' })).toBeChecked()
    await expect(
      page.getByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' }),
    ).toHaveCount(0)
    await expect(
      table(page).getByRole('columnheader', { name: '혼합 단가(100만 토큰당)' }),
    ).toHaveAttribute('aria-sort', 'ascending')
    const rows = table(page).getByRole('row')
    await expect(rows.nth(1)).not.toContainText('비공개')
    await expect(
      page.getByText('성능 자료: Epoch AI, ‘Capabilities & benchmarking’', { exact: false }),
    ).toBeVisible()
  })
})
