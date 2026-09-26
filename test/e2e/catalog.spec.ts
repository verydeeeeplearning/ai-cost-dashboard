import { expect, test, type Page } from '@playwright/test'

const table = (page: Page) => page.getByRole('table', { name: '모델 목록' })
const count = (page: Page) => page.getByRole('status').filter({ hasText: /^모델 \d+개 중/ })

async function openCatalog(page: Page) {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '모델·가격 목록' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: '모델·가격 목록' })).toBeVisible()
  await expect(table(page)).toBeVisible()
}

test.describe('모델·가격 목록 화면', () => {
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

    const unlinked = page.getByRole('region', { name: '모델에 연결하지 않은 이름' })

    await expect(unlinked.getByRole('rowheader')).toHaveText([
      'Sarvam-105B',
      'Qwen3.6',
      'DeepSeek V4',
      'Meta Llama 4 (Scout / Maverick)',
    ])
  })

  test('390×844에서 키보드로 모델을 고르면 화면 아래의 모델 상세 제목으로 초점을 옮긴다', async ({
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
  })
})
