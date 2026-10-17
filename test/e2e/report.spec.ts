import { openExample } from '../support/example-page'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** 문맥 막대에 표시한 현재 시나리오의 계산 실행 ID다. */
const barRunId = (page: Page) =>
  page.getByRole('banner', { name: '시나리오 정보' }).getByText(/^run-[0-9a-f]{16}$/)
const reportArticle = (page: Page) => page.getByRole('article', { name: '비용 검토 보고서' })
const reportActions = (page: Page) => page.getByRole('complementary', { name: '보고서 작업' })

/** 1mm의 CSS 픽셀 수다. */
const MM = 96 / 25.4
/** A4 용지 폭(210mm)이다. */
const SHEET_WIDTH = 210 * MM
/** A4 용지에서 좌우 여백 14mm를 뺀 인쇄 본문 폭(182mm)이다. */
const PRINT_WIDTH = Math.floor(182 * MM)

async function openReport(page: Page, path = '/report') {
  await openExample(page, path)
  await expect(page.getByRole('heading', { level: 1, name: '비용 검토 보고서' })).toBeVisible()
}

/**
 * 기간별 예산(300만·600만·900만 USD)을 입력하고 원화로 표시한 뒤 보고서로 이동한다. 예산 대비 차이가 10억 원 단위의
 * 음수가 되어, 기간별 비용 표가 8열이 되고 열이 가장 넓어지는 조합이다.
 */
async function openReportWithPeriodBudgetsInKrw(page: Page) {
  await openExample(page, '/')
  await expect(page.getByRole('heading', { level: 1, name: '의사결정 요약' })).toBeVisible()
  await page.getByRole('button', { name: '예산 입력' }).click()
  const editor = page.getByRole('form', { name: '예산 입력' })
  await editor.getByRole('radio', { name: '기간별' }).check()
  for (const [period, amount] of [
    ['1년차', '3000000'],
    ['2년차', '6000000'],
    ['3년차', '9000000'],
  ] as const) {
    await editor.getByLabel(`${period} 예산(USD)`).fill(amount)
  }
  await editor.getByRole('button', { name: '적용' }).click()
  await page
    .getByRole('banner', { name: '시나리오 정보' })
    .getByRole('combobox', { name: '표시 통화' })
    .selectOption('KRW')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '검토 보고서' })
    .click()
  await expect(page.getByRole('region', { name: '계산 기준' })).toContainText('KRW, 1 USD')
  const periods = reportArticle(page).getByRole('table', { name: '기간별 비용' })
  await expect(periods.getByRole('columnheader', { name: '예산 대비' })).toBeVisible()
  return periods
}

async function boxOf(page: Page, selector: Parameters<Page['getByRole']>) {
  const box = await page.getByRole(...selector).boundingBox()
  if (box === null) {
    throw new Error(`요소를 찾을 수 없다: ${selector[0]}`)
  }
  return box
}

test.describe('검토 보고서 화면', () => {
  test('JSON 내보내기를 16ms 간격으로 두 번 눌러도 파일은 1개만 내려받는다', async ({ page }) => {
    await openReport(page)
    const downloads: string[] = []
    page.on('download', (download) => downloads.push(download.suggestedFilename()))
    const button = reportActions(page).getByRole('button', { name: 'JSON 내보내기' })
    await button.click()
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await page.waitForTimeout(16)
    await button.click({ force: true })
    await expect(button).toHaveAttribute('aria-disabled', 'false')
    expect(downloads).toHaveLength(1)
  })
  test('이동 막대에서 보고서로 이동하면 요약 화면과 같은 계산 실행 ID와 결론 문장을 표시한다', async ({
    page,
  }) => {
    await openExample(page, '/')
    await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()
    const record = await barRunId(page).textContent()
    // 보고서는 확정한 선택 조합 기준이므로, 요약 화면도 선택 조합 기준으로 전환해 결론을 비교한다.
    await page
      .getByRole('group', { name: '표시 기준' })
      .getByRole('button', { name: '선택 조합', exact: true })
      .click()
    const headline = await page
      .getByRole('region', { name: '결론', exact: true })
      .locator('h3')
      .textContent()

    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '검토 보고서' })
      .click()

    await expect(page).toHaveURL(/\/report\?s=/)
    await expect(reportArticle(page)).toBeVisible()
    await expect(page.getByRole('region', { name: '계산 기준' })).toContainText(record ?? '')
    await expect(page.getByRole('group', { name: '배포 방식 선택' })).toContainText(headline ?? '')
    await expect(barRunId(page)).toHaveText(record ?? '')
  })

  test('요약 화면에서 추천 조합으로 바꾸면 보고서가 요약 화면과 같은 결론 문장과 필요 예산을 표시한다', async ({
    page,
  }) => {
    await openExample(page, '/')
    const basis = page.getByTestId('summary-basis')
    await expect(basis).toContainText('추천 조합 기준으로 표시한다')
    const conclusion = page.getByRole('region', { name: '결론', exact: true }).locator('h3')

    await page
      .getByRole('region', { name: '추천 조합' })
      .getByRole('button', { name: '추천 조합으로 바꾸기' })
      .click()

    await expect(basis).toBeEmpty()
    await expect(conclusion).toContainText('업무별로 선택한 배포 방식 조합의')
    await expect(conclusion).toContainText('$1.53M')
    const headline = await conclusion.textContent()
    const record = await barRunId(page).textContent()
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '검토 보고서' })
      .click()

    await expect(reportArticle(page)).toBeVisible()
    await expect(page.getByRole('group', { name: '배포 방식 선택' })).toContainText(headline ?? '')
    await expect(barRunId(page)).toHaveText(record ?? '')
  })

  test('JSON 내보내기는 화면의 계산 실행 ID로 이름 붙인 결과 문서를 내려받고 파일 이름을 알린다', async ({
    page,
  }) => {
    await openReport(page)
    const record = await barRunId(page).textContent()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      reportActions(page).getByRole('button', { name: 'JSON 내보내기' }).click(),
    ])

    expect(download.suggestedFilename()).toBe(`ai-cost-${record}.json`)
    const document = JSON.parse(await readFile(await download.path(), 'utf8')) as {
      readonly format: string
      readonly version: number
      readonly record: { readonly runId: string }
      readonly selected: { readonly cumulative: { readonly status: string } }
    }
    expect(document.format).toBe('ai-cost-dashboard/result')
    expect(document.version).toBe(1)
    expect(document.record.runId).toBe(record)
    expect(document.selected.cumulative.status).toBe('calculated')
    await expect(reportActions(page).getByRole('status')).toHaveText(
      `ai-cost-${record}.json 파일을 내려받았다.`,
    )
  })

  test('인쇄할 때는 이동 막대, 문맥 막대, 보고서 작업 영역을 숨기고, 어두운 화면 설정에서도 밝은 색으로 인쇄한다', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await openReport(page)
    const colors = () =>
      page.evaluate(() => {
        const article = document.querySelector('article')
        const style = article === null ? undefined : getComputedStyle(article)
        return { color: style?.color, background: style?.backgroundColor }
      })
    const palette = () =>
      page.evaluate(() => {
        const probe = document.createElement('span')
        probe.style.color = 'var(--ink)'
        probe.style.backgroundColor = 'var(--surface)'
        document.body.appendChild(probe)
        const style = getComputedStyle(probe)
        const expected = { color: style.color, background: style.backgroundColor }
        probe.remove()
        return expected
      })
    // 화면에서는 어두운 색을 사용하고, 금액 옆에 근거 보기 버튼을 둔다.
    expect(await colors()).toEqual(await palette())
    await expect(
      reportArticle(page).getByRole('button', { name: '선택 조합 합계 근거 보기' }),
    ).toBeVisible()

    await page.emulateMedia({ media: 'print', colorScheme: 'dark' })

    await expect(page.getByRole('navigation', { name: '화면' })).toBeHidden()
    await expect(page.getByRole('banner', { name: '시나리오 정보' })).toBeHidden()
    await expect(reportActions(page)).toBeHidden()
    await expect(reportArticle(page)).toBeVisible()
    await expect(reportArticle(page).getByRole('button')).toHaveCount(0)
    const printColors = await colors()
    expect(printColors).toEqual(await palette())
    expect(printColors.background).toBe('rgb(255, 255, 255)')
    // 표 머리글의 배경색도 인쇄하도록 배경 인쇄를 요청한다. 인쇄 매체 에뮬레이션은 @page 여백을 적용하지 않으므로,
    // 용지 여백(14mm)은 A4 본문 폭 검사로만 확인한다.
    expect(
      await reportArticle(page).evaluate((node) =>
        getComputedStyle(node).getPropertyValue('print-color-adjust'),
      ),
    ).toBe('exact')
  })

  test('근거 창을 연 채 브라우저 인쇄 명령을 실행해도 근거 창과 배경을 인쇄하지 않고 보고서만 인쇄한다', async ({
    page,
  }) => {
    await openReport(page)
    await reportArticle(page).getByRole('button', { name: '선택 조합 합계 근거 보기' }).click()
    const drawer = page.getByRole('dialog', { name: '선택 조합 합계 근거' })
    await expect(drawer).toBeVisible()

    await page.emulateMedia({ media: 'print' })

    // 근거 창은 배경 요소 안에 있으므로, 배경을 인쇄하지 않으면 근거 창도 인쇄하지 않는다.
    await expect(drawer).toBeHidden()
    const hidden = page.getByRole('dialog', { name: '선택 조합 합계 근거', includeHidden: true })
    expect(
      await hidden.evaluate((node) => getComputedStyle(node.parentElement ?? node).display),
    ).toBe('none')
    await expect(reportArticle(page)).toBeVisible()

    // 인쇄 규칙은 창을 닫지 않으므로, 화면으로 돌아오면 근거 창을 계속 볼 수 있다.
    await page.emulateMedia({ media: 'screen' })
    await expect(drawer).toBeVisible()
  })

  test('보고서가 아닌 화면을 인쇄하면 문맥 막대의 계산 기록을 인쇄하고, 작업 버튼과 이동 막대는 인쇄하지 않는다', async ({
    page,
  }) => {
    await openExample(page, '/')
    await expect(page.getByRole('heading', { level: 1, name: '의사결정 요약' })).toBeVisible()
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect(barRunId(page)).toBeVisible()

    await page.emulateMedia({ media: 'print' })

    await expect(bar).toBeVisible()
    await expect(barRunId(page)).toBeVisible()
    await expect(bar).toContainText('가격 기준')
    await expect(bar.getByRole('button', { name: '브라우저 저장·불러오기' })).toBeHidden()
    await expect(page.getByRole('navigation', { name: '화면' })).toBeHidden()
  })

  test('원화로 표시해 A4 인쇄 본문 폭(182mm)으로 인쇄해도 보고서와 표가 본문 폭을 넘지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: PRINT_WIDTH, height: 1000 })
    await openReport(page)
    await page
      .getByRole('banner', { name: '시나리오 정보' })
      .getByRole('combobox', { name: '표시 통화' })
      .selectOption('KRW')
    await expect(page.getByRole('region', { name: '계산 기준' })).toContainText('KRW, 1 USD')

    await page.emulateMedia({ media: 'print' })

    const metrics = await page.evaluate(() => {
      const article = document.querySelector('article')
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.getBoundingClientRect().width,
        article: article?.getBoundingClientRect().width ?? Number.NaN,
        articleRight: article?.getBoundingClientRect().right ?? Number.NaN,
        tables: Array.from(article?.querySelectorAll('table') ?? []).map((table) => ({
          name: table.caption?.textContent ?? '',
          right: table.getBoundingClientRect().right,
        })),
      }
    })
    expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    expect(metrics.article).toBeLessThanOrEqual(PRINT_WIDTH)
    expect(metrics.tables.map(({ name }) => name)).toEqual([
      '기간별 비용',
      '업무별 선택',
      '확인이 필요한 가정',
    ])
    // 인쇄에서는 표 영역이 넘친 부분을 자르지 않으므로, 표 영역의 스크롤 폭이 아니라 표의 오른쪽 끝을 확인한다.
    for (const table of metrics.tables) {
      expect(table.right, table.name).toBeLessThanOrEqual(metrics.articleRight)
    }
  })

  test('원화 표시와 기간별 예산으로 기간별 비용 표가 8열이 되어도 인쇄 본문 폭(182mm) 안에 모든 금액을 인쇄한다', async ({
    page,
  }) => {
    const periods = await openReportWithPeriodBudgetsInKrw(page)
    // 화면의 보고서 용지도 인쇄와 같은 폭이므로, 표를 가로로 스크롤하지 않고 모든 열을 표시한다.
    expect(
      await periods.locator('xpath=..').evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(0)

    await page.setViewportSize({ width: PRINT_WIDTH, height: 1000 })
    await page.emulateMedia({ media: 'print' })

    // 인쇄에서는 표 영역이 넘친 부분을 자르지 않으므로, 표의 오른쪽 끝이 보고서 본문 안에 있는지 확인한다.
    const metrics = await periods.evaluate((table) => ({
      tableRight: table.getBoundingClientRect().right,
      articleRight: table.closest('article')?.getBoundingClientRect().right ?? Number.NaN,
    }))
    expect(metrics.tableRight).toBeLessThanOrEqual(metrics.articleRight)
  })

  test('390×844에서 기간별 비용 표의 음수 금액은 부호와 숫자를 같은 줄에 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const periods = await openReportWithPeriodBudgetsInKrw(page)

    // 부호가 앞 줄에 남으면 금액을 양수로 읽을 수 있으므로, 부호가 있는 금액은 모두 한 줄이어야 한다.
    const signed = await periods.evaluate((table) =>
      Array.from(table.querySelectorAll('tbody td'))
        .filter((cell) => /^[-+]/.test(cell.textContent ?? ''))
        .map((cell) => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          const lines = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)))
          return { text: cell.textContent ?? '', lines: lines.size }
        }),
    )
    expect(signed.length).toBeGreaterThanOrEqual(3)
    expect(signed.filter(({ lines }) => lines > 1)).toEqual([])
  })

  test('핵심 지표와 업무 행의 근거 보기에서 금액의 산식, 입력값, 원본 위치를 확인한다', async ({
    page,
  }) => {
    await openReport(page)
    const record = await barRunId(page).textContent()

    await reportArticle(page).getByRole('button', { name: '기준안 대비 차이 근거 보기' }).click()

    const difference = page.getByRole('dialog', { name: '기준안 대비 차이 근거' })
    await expect(difference).toContainText('차이 = 선택 조합 누적 금액 − 기준안 누적 금액')
    await expect(difference).toContainText('선택 조합 1년차~3년차 누적')
    await expect(difference).toContainText(record ?? '')
    await page.keyboard.press('Escape')
    await expect(difference).toBeHidden()

    await reportArticle(page)
      .getByRole('button', { name: '생산성·운영 · Open API · Basic 금액 근거 보기' })
      .click()

    const workload = page.getByRole('dialog', { name: '생산성·운영 · Open API · Basic 금액 근거' })
    await expect(workload.getByRole('heading', { name: '업무 토큰 수요' }).first()).toBeVisible()
    await expect(workload.getByRole('heading', { name: 'API 토큰 비용' }).first()).toBeVisible()
    await expect(workload).toContainText('Tokenomics Summary!C6')
  })

  test('목차 링크를 누르면 해당 절 제목을 문맥 막대 아래에 표시한다', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openReport(page)

    await reportActions(page)
      .getByRole('navigation', { name: '보고서 목차' })
      .getByRole('link', { name: '확인이 필요한 가정' })
      .click()

    await expect(page).toHaveURL(/#report-assumptions$/)
    const bar = await boxOf(page, ['banner', { name: '시나리오 정보' }])
    const heading = await boxOf(page, ['heading', { level: 2, name: '확인이 필요한 가정' }])
    const gap = heading.y - (bar.y + bar.height)
    expect(gap).toBeGreaterThanOrEqual(15)
    expect(gap).toBeLessThanOrEqual(17)
  })

  test('390×844에서는 문맥 막대를 고정하지 않으므로, 목차 링크를 누르면 절 제목을 화면 위쪽 16px 아래에 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openReport(page)

    await reportActions(page)
      .getByRole('navigation', { name: '보고서 목차' })
      .getByRole('link', { name: '확인이 필요한 가정' })
      .click()

    await expect(page).toHaveURL(/#report-assumptions$/)
    const heading = await boxOf(page, ['heading', { level: 2, name: '확인이 필요한 가정' }])
    expect(heading.y).toBeGreaterThanOrEqual(15)
    expect(heading.y).toBeLessThanOrEqual(17)
  })
})

test.describe('검토 보고서 화면 배치', () => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1536, height: 864 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 A4 폭의 보고서 오른쪽에 보고서 작업 영역을 두고, 보고서를 내려 보는 동안 작업 영역을 문맥 막대 아래에 고정한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openReport(page)

      const sheet = await boxOf(page, ['article', { name: '비용 검토 보고서' }])
      const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
      expect(sheet.width).toBeCloseTo(SHEET_WIDTH, 0)
      expect(actions.x).toBeGreaterThanOrEqual(sheet.x + sheet.width + 23)
      expect(actions.y).toBeCloseTo(sheet.y, 0)
      await expect(reportActions(page).getByRole('button', { name: '인쇄' })).toBeInViewport()
      await expect(
        page
          .getByRole('region', { name: '결론', exact: true })
          .getByRole('heading', { level: 3 })
          .first(),
      ).toBeInViewport()

      await page.evaluate(() => window.scrollTo(0, 1200))

      const bar = await boxOf(page, ['banner', { name: '시나리오 정보' }])
      const fixed = await boxOf(page, ['complementary', { name: '보고서 작업' }])
      const gap = fixed.y - (bar.y + bar.height)
      expect(gap).toBeGreaterThanOrEqual(15)
      expect(gap).toBeLessThanOrEqual(17)
      expect(fixed.y + fixed.height).toBeLessThanOrEqual(viewport.height)
    })
  }

  test('1440×560처럼 낮은 화면에서는 고정한 보고서 작업 영역을 화면 안에 두고, 영역 안에서 스크롤해 목차의 마지막 항목을 볼 수 있다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 560 })
    await openReport(page)

    await page.evaluate(() => window.scrollTo(0, 1200))

    // 막대의 실제 높이를 고정 위치에 반영할 때까지 기다린다. 간격은 높이를 올림하므로 15~17px이다.
    const stuck = async () => {
      const bar = await boxOf(page, ['banner', { name: '시나리오 정보' }])
      const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
      const gap = actions.y - (bar.y + bar.height)
      return gap >= 15 && gap <= 17
    }
    await expect.poll(stuck).toBe(true)
    const fixed = await boxOf(page, ['complementary', { name: '보고서 작업' }])
    expect(fixed.y + fixed.height).toBeLessThanOrEqual(560)

    const last = reportActions(page)
      .getByRole('navigation', { name: '보고서 목차' })
      .getByRole('link', { name: '확인 사항' })
    await last.scrollIntoViewIfNeeded()

    await expect(last).toBeInViewport({ ratio: 1 })
    const [area, link] = await Promise.all([
      boxOf(page, ['complementary', { name: '보고서 작업' }]),
      last.boundingBox(),
    ])
    expect((link?.y ?? 0) + (link?.height ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
      area.y + area.height,
    )
    expect(await stuck()).toBe(true)
  })

  test('390×844에서 보고서 작업 영역을 보고서 위에 두고, 가로 넘침 없이 인쇄와 내보내기 버튼을 첫 화면에 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openReport(page)

    const sheet = await boxOf(page, ['article', { name: '비용 검토 보고서' }])
    const actions = await boxOf(page, ['complementary', { name: '보고서 작업' }])
    expect(actions.y + actions.height).toBeLessThanOrEqual(sheet.y)
    await expect(
      reportActions(page).getByRole('button', { name: 'JSON 내보내기' }),
    ).toBeInViewport()
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.getBoundingClientRect().width,
    )
    expect(overflow).toBe(0)
  })

  test('임원 요약은 결론, 필요 예산, 절감액을 표시하고, A4 용지 1쪽으로 인쇄된다', async ({
    page,
  }) => {
    // Arrange
    await openReport(page)
    await reportActions(page).getByRole('link', { name: '임원 요약 1쪽 보기' }).click()
    const brief = page.getByRole('article', { name: '임원 요약' })
    await expect(brief).toBeVisible()

    // Act
    await page.emulateMedia({ media: 'print' })
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })

    // Assert
    await expect(brief.getByRole('region', { name: '결론', exact: true })).toBeVisible()
    await expect(brief.getByRole('region', { name: '필요 예산' })).toContainText('$')
    await expect(brief.getByRole('region', { name: '절감액' })).toBeVisible()
    await expect(brief).toContainText('가격 확인일')
    await expect(page.getByRole('complementary', { name: '임원 요약 작업' })).toBeHidden()
    const pages = pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []
    expect(pages).toHaveLength(1)
  })

  test('임원 요약에서 전체 보고서로 돌아가면 같은 계산 실행 ID의 보고서를 연다', async ({
    page,
  }) => {
    // Arrange
    await openReport(page)
    const record = await barRunId(page).textContent()
    await reportActions(page).getByRole('link', { name: '임원 요약 1쪽 보기' }).click()
    await expect(page.getByRole('article', { name: '임원 요약' })).toContainText(record ?? '')

    // Act
    await page
      .getByRole('complementary', { name: '임원 요약 작업' })
      .getByRole('link', { name: '전체 보고서 보기' })
      .click()

    // Assert
    await expect(reportArticle(page)).toBeVisible()
    await expect(barRunId(page)).toHaveText(record ?? '')
  })
})
