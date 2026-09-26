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
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: '비용 검토 보고서' })).toBeVisible()
}

async function boxOf(page: Page, selector: Parameters<Page['getByRole']>) {
  const box = await page.getByRole(...selector).boundingBox()
  if (box === null) {
    throw new Error(`요소를 찾을 수 없다: ${selector[0]}`)
  }
  return box
}

test.describe('검토 보고서 화면', () => {
  test('이동 막대에서 보고서로 이동하면 요약 화면과 같은 계산 실행 ID와 결론 문장을 표시한다', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('tab', { name: '배포 방식 선택' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const record = await barRunId(page).textContent()
    const headline = await page.getByRole('tabpanel').locator('h3').textContent()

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
    // 화면에서는 어두운 색을 사용하고, 금액 옆에 근거 보기 버튼을 둔다.
    expect(await colors()).toEqual({ color: 'rgb(238, 240, 243)', background: 'rgb(22, 25, 30)' })
    await expect(
      reportArticle(page).getByRole('button', { name: '선택 조합 합계 근거 보기' }),
    ).toBeVisible()

    await page.emulateMedia({ media: 'print', colorScheme: 'dark' })

    await expect(page.getByRole('navigation', { name: '화면' })).toBeHidden()
    await expect(page.getByRole('banner', { name: '시나리오 정보' })).toBeHidden()
    await expect(reportActions(page)).toBeHidden()
    await expect(reportArticle(page)).toBeVisible()
    await expect(reportArticle(page).getByRole('button')).toHaveCount(0)
    expect(await colors()).toEqual({ color: 'rgb(18, 21, 25)', background: 'rgb(255, 255, 255)' })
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
        clientWidth: document.documentElement.clientWidth,
        article: article?.getBoundingClientRect().width ?? Number.NaN,
        tables: Array.from(article?.querySelectorAll('table') ?? []).map((table) => ({
          name: table.caption?.textContent ?? '',
          scrollWidth: table.parentElement?.scrollWidth ?? Number.NaN,
          clientWidth: table.parentElement?.clientWidth ?? Number.NaN,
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
    for (const table of metrics.tables) {
      expect(table.scrollWidth, table.name).toBeLessThanOrEqual(table.clientWidth)
    }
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
        page.getByRole('region', { name: '결론' }).getByRole('heading', { level: 3 }).first(),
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
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
  })
})
