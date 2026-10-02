import { openExample } from '../support/example-page'
import { expect, test, type Page } from '@playwright/test'

const table = (page: Page) => page.getByRole('table', { name: '모델 목록' })
const count = (page: Page) => page.getByRole('status').filter({ hasText: /^모델 \d+개 중/ })

async function openCatalog(page: Page) {
  await openExample(page, '/')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '모델·가격 목록' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: '모델·가격 목록' })).toBeVisible()
  await expect(table(page)).toBeVisible()
}

/** 모델 목록 데이터 파일에만 있는 문자열이다. 다른 화면의 스크립트에는 없다. */
const CATALOG_MARKER = 'AI Source Model Cost Data Colle!B10:G10'

test.describe('모델·가격 목록 화면', () => {
  test('목록 파일을 불러오지 못한 뒤 키보드로 다시 불러오면 모델 목록 표로 초점을 옮기고, 표의 위쪽 끝을 문맥 막대 아래에 둔다', async ({
    page,
  }) => {
    // Arrange: 목록 데이터 파일 요청을 막는다. 스크립트 파일을 불러오지 못하면 브라우저가 자동으로 다시 요청하므로,
    // 다시 불러오기를 누를 때까지 모두 막는다.
    await page.setViewportSize({ width: 1440, height: 900 })
    let blocking = true
    await page.route(
      (url) => url.pathname.startsWith('/_next/static/chunks/') && url.pathname.endsWith('.js'),
      async (route) => {
        const response = await route.fetch()
        const body = await response.text()
        if (blocking && body.includes(CATALOG_MARKER)) {
          await route.abort()
          return
        }
        await route.fulfill({ response, body })
      },
    )
    await openExample(page, '/catalog')
    const retry = page.getByRole('button', { name: '다시 불러오기' })
    await expect(retry).toBeVisible()

    // Act
    blocking = false
    await retry.focus()
    await page.keyboard.press('Enter')

    // Assert: 표는 화면보다 길므로 브라우저가 표를 화면 위쪽으로 스크롤한다. 표 이름과 열 제목이 고정된 문맥 막대에
    // 가려지지 않아야 한다.
    await expect(table(page)).toBeFocused()
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect
      .poll(async () => {
        const [barBox, tableBox] = await Promise.all([bar.boundingBox(), table(page).boundingBox()])
        return (tableBox?.y ?? Number.NaN) - ((barBox?.y ?? 0) + (barBox?.height ?? Number.NaN))
      })
      .toBeGreaterThanOrEqual(0)
    // 테스트가 끝난 뒤 처리 중인 요청 가로채기가 실패로 기록되지 않도록 해제한다.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('모델 단가표의 모델 34개를 표시하고, 공급 채널 필터로 좁혔다가 전체로 되돌린다', async ({
    page,
  }) => {
    await openCatalog(page)
    await expect(count(page)).toHaveText('모델 34개 중 34개 표시 · 단가 기록 불일치 7개')
    const channel = page.getByRole('group', { name: '공급 채널' })

    await channel.getByRole('button', { name: 'GPU', exact: true }).click()

    await expect(channel.getByRole('button', { name: 'GPU', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(count(page)).toHaveText(/^모델 34개 중 2개 표시/)
    await expect(table(page).getByRole('button', { name: 'Nemotron 3 Super' })).toBeVisible()
    await expect(table(page).getByRole('button', { name: 'Llama 4 Scout' })).toBeVisible()

    await channel.getByRole('button', { name: '전체' }).click()

    await expect(count(page)).toHaveText(/^모델 34개 중 34개 표시/)
  })

  test('모델을 고르면 채널별 단가와 단가 기록 불일치, 공통 지표를 표시하고, 전환 지점 화면으로 이동할 수 있다', async ({
    page,
  }) => {
    await openCatalog(page)

    await table(page).getByRole('button', { name: 'Nemotron 3 Ultra' }).click()

    const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })
    await expect(detail.getByRole('note')).toContainText(
      '단가 기록 불일치: 워크북 시트의 토큰 단가 기록 3건이 서로 다르다.',
    )
    const prices = detail.getByRole('table', { name: '채널별 단가 비교' })
    for (const [record, price] of [
      ['모델 단가표', '입력 $5 · 출력 $2.50'],
      ['비용 분석표', '입력 $0.60 · 출력 $3.60'],
      ['모델 조사표', '입력 $0.50 · 출력 $2.50'],
    ] as const) {
      await expect(prices.getByRole('row').filter({ hasText: record })).toContainText(price)
    }
    await expect(detail.getByRole('table', { name: '공통 지표' })).toBeVisible()

    await detail.getByRole('link', { name: '전환 지점 화면에서 비교' }).click()

    await expect(page.getByRole('heading', { name: '사용량별 전환 지점' })).toBeVisible()
    await expect(page).toHaveURL(/\/crossover\?s=/)
  })

  test('모델 단가표와 이름이 다른 기록 4개는 모델에 합치지 않고 따로 표시한다', async ({
    page,
  }) => {
    await openCatalog(page)

    const unlinked = page.getByRole('region', { name: '모델에 연결하지 않은 이름', exact: true })

    await expect(unlinked.getByRole('rowheader')).toHaveText([
      'Sarvam-105B',
      'Qwen3.6',
      'DeepSeek V4',
      'Meta Llama 4 (Scout / Maverick)',
    ])
  })

  test('390×844에서 키보드로 모델을 고르면 화면 아래의 모델 상세 제목으로 초점을 옮기고, 목록으로 돌아가 같은 모델을 다시 골라도 옮긴다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openCatalog(page)
    const button = table(page).getByRole('button', { name: 'Llama 4 Scout' })
    await button.focus()

    await page.keyboard.press('Enter')

    const heading = page.getByRole('heading', { level: 2, name: 'Llama 4 Scout' })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()

    await button.focus()
    await expect(heading).not.toBeInViewport()
    await page.keyboard.press('Enter')

    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()
  })

  test('모델 목록 데이터는 모델·가격 목록 화면으로 이동할 때만 받고, 요약 화면의 스크립트에는 포함하지 않는다', async ({
    page,
  }) => {
    // 모델 목록 JSON에만 있는 원문 문장(Claude Haiku 4.5의 적합한 용도)이다.
    const catalogText = 'Quick answers, summaries, and simple extraction'
    const scripts: Promise<string>[] = []
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') {
        scripts.push(response.text().catch(() => ''))
      }
    })
    const catalogLoaded = async () =>
      (await Promise.all(scripts)).some((body) => body.includes(catalogText))

    await openExample(page, '/')
    await expect(page.getByRole('heading', { level: 1, name: '의사결정 요약' })).toBeVisible()
    const catalogLink = page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '모델·가격 목록' })
    await expect(catalogLink).toHaveAttribute('href', /\?s=/)

    expect(await catalogLoaded()).toBe(false)

    await catalogLink.click()
    await expect(table(page)).toBeVisible()

    expect(await catalogLoaded()).toBe(true)
  })
})
