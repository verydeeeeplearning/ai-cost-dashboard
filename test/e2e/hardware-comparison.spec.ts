import { openExample } from '../support/example-page'
import { expect, test, type Locator, type Page } from '@playwright/test'

// GPU 하드웨어 비교 화면의 조작을 번들 자료(InferenceX 스냅숏 inferencex-2026-09-29, GPU 가격 목록 2026-10)와 워크북
// 기본 시나리오로 검증한다. 기본 조건은 생산성·운영 업무, Qwen-3.5, 1k/1k, FP8이고, 운영점은 모든 측정 하드웨어의
// 측정 범위에 포함되는 가장 낮은 응답 속도(37토큰/초)다.

const chart = (page: Page) => page.locator('[role="img"][data-status="ready"]')
const values = (page: Page, point: number) =>
  page.getByRole('region', { name: `운영점 ${point}토큰/초에서 읽은 값` })
const row = (page: Page, hardwareId: string) => page.locator(`li[data-hardware="${hardwareId}"]`)
const metricButton = (page: Page, name: string) =>
  page.getByRole('group', { name: '세로축 지표' }).getByRole('button', { name })
const chartText = (page: Page, text: string | RegExp) =>
  chart(page).locator('svg text', { hasText: text })
const legendButton = (page: Page, name: string) =>
  page
    .getByRole('group', { name: '그래프에 표시할 하드웨어' })
    .getByRole('button', { name, exact: true })

async function openHardware(page: Page, path = '/hardware') {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openExample(page, path)
  await expect(chart(page)).toBeVisible()
}

/** 주소의 hw 값(화면 상태)이다. 기본 상태이면, 빈 객체다. */
function hardwareState(page: Page): Record<string, unknown> {
  const text = new URL(page.url()).searchParams.get('hw')
  return text === null ? {} : (JSON.parse(text) as Record<string, unknown>)
}

/** 주소에 기록한 운영점이다. 기본 운영점을 사용하면, 값이 없다. */
function recordedPoint(page: Page): string | undefined {
  return (hardwareState(page).settings as { operatingPoint?: string } | undefined)?.operatingPoint
}

/** 운영점 값 행의 가격 설정 영역을 연다. */
async function openPriceSettings(target: Locator) {
  await target.getByText('가격과 임대 단위').click()
}

/** 그래프의 측정점 기호 중심 좌표다. 기호는 7픽셀 크기의 SVG 경로이고, 그래프 위쪽 90픽셀(구간 띠와 운영점 표시)은 제외한다. */
async function symbolCenters(page: Page): Promise<(readonly [number, number])[]> {
  return chart(page).evaluate((element) => {
    const top = element.getBoundingClientRect().top + 90
    return Array.from(element.querySelectorAll('svg path'))
      .map((path) => path.getBoundingClientRect())
      .filter((box) => box.width >= 5 && box.width <= 12 && box.height >= 5 && box.height <= 12)
      .filter((box) => box.top > top)
      .map((box) => [box.x + box.width / 2, box.y + box.height / 2] as const)
  })
}

test.describe('GPU 하드웨어 비교 화면', () => {
  test('뒤로 가기와 앞으로 가기는 도착 주소의 GPU 운영점을 복원한다', async ({ page }) => {
    await openHardware(
      page,
      `/hardware?${new URLSearchParams({ hw: JSON.stringify({ settings: { operatingPoint: '40' } }) })}`,
    )
    await expect(values(page, 40)).toBeVisible()
    await page.evaluate(() => {
      const url = new URL(location.href)
      url.searchParams.set('hw', JSON.stringify({ settings: { operatingPoint: '50' } }))
      history.pushState(history.state, '', url)
      dispatchEvent(new PopStateEvent('popstate'))
    })
    await expect(values(page, 50)).toBeVisible()
    await page.goBack()
    await expect(values(page, 40)).toBeVisible()
    await page.goForward()
    await expect(values(page, 50)).toBeVisible()
  })
  test('메뉴에서 이동하면, 곡선 그래프와 운영점 값을 패널 1개에 표시하고, 같은 등급 API 기준을 함께 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: 'GPU 하드웨어 비교' })
      .click()

    await expect(page.getByRole('heading', { level: 1, name: 'GPU 하드웨어 비교' })).toBeVisible()
    const panel = page.getByRole('region', { name: 'GPU 하드웨어 곡선' })
    await expect(panel.locator('[role="img"][data-status="ready"]')).toBeVisible()
    await expect(panel.getByRole('region', { name: '운영점 37토큰/초에서 읽은 값' })).toBeVisible()
    await expect(values(page, 37)).toContainText(
      '같은 등급 API 중 가장 낮은 월 비용: Open API · Balanced $19,863.36/월',
    )
    await expect(values(page, 37).locator('li[data-hardware]').first()).toHaveAttribute(
      'data-hardware',
      'gb300',
    )
    await expect(page.getByRole('region', { name: '비교 결론' })).toHaveText(
      '이 조건에서는 Open API · Balanced의 월 비용이 가장 낮다. 가장 낮은 측정 하드웨어 GB300 NVL72보다 월 $31,019.04 낮다.',
    )
    await expect(
      page.getByRole('list', { name: '추정값 대안' }).locator('li[data-hardware]'),
    ).toHaveCount(1)
    await expect(row(page, 'gb300')).toContainText('GPU 4개$50,882.40/월')
    await expect(row(page, 'a100')).toContainText('추정 처리량')
    await expect(chartText(page, 'GPU당 처리량(토큰/초)')).toBeVisible()
    await expect(chartText(page, '최저 비용')).toBeVisible()
    await expect(page.getByRole('list', { name: '응답 속도 구간별 최저 비용' })).toContainText(
      '31.7~54.4 GB300 NVL72',
    )
  })

  test('세로축 지표를 바꾸면, 축 이름과 눌린 버튼이 바뀌고, 주소에 지표를 기록한다', async ({
    page,
  }) => {
    await openHardware(page)
    await expect(metricButton(page, 'GPU당 처리량')).toHaveAttribute('aria-pressed', 'true')

    await metricButton(page, '1M 토큰당 비용').click()

    await expect(metricButton(page, '1M 토큰당 비용')).toHaveAttribute('aria-pressed', 'true')
    await expect(metricButton(page, 'GPU당 처리량')).toHaveAttribute('aria-pressed', 'false')
    await expect(chartText(page, '1M 토큰당 GPU 비용(USD, 가동률 100%)')).toBeVisible()
    await expect.poll(() => hardwareState(page).metric).toBe('costPerMillion')

    await metricButton(page, '$1당 토큰').click()

    await expect(chartText(page, '$1당 토큰(가동률 100%)')).toBeVisible()
    await expect.poll(() => hardwareState(page).metric).toBe('tokensPerDollar')
  })

  test('운영점을 이동하면, 운영점 값의 제목, 값, 순서가 바뀌고, 측정 범위 밖 하드웨어는 계산하지 않는다', async ({
    page,
  }) => {
    await openHardware(page)

    await page.getByLabel('운영점(토큰/초)').fill('60')

    await expect(values(page, 60)).toBeVisible()
    await expect(values(page, 60).locator('li[data-hardware]').first()).toHaveAttribute(
      'data-hardware',
      'b200',
    )
    await expect(row(page, 'b200')).toContainText('GPU 6개$53,817/월')

    await page.getByLabel('운영점(토큰/초)').fill('100')

    await expect(values(page, 100)).toBeVisible()
    await expect(row(page, 'mi300x')).toHaveAttribute('data-status', 'out_of_range')
    await expect(row(page, 'mi300x')).toContainText('측정 범위 밖(33.9~71.6토큰/초)')
    await expect(row(page, 'mi300x')).not.toContainText('/월')
    await expect(row(page, 'a100')).toContainText('GPU 21개$56,379.30/월')

    await page.getByRole('slider', { name: '운영점 조절' }).focus()
    await page.keyboard.press('ArrowRight')

    await expect(values(page, 101)).toBeVisible()
    await expect.poll(() => recordedPoint(page)).toBe('101')
  })

  test('그래프를 누르면, 누른 위치의 응답 속도로 운영점을 이동한다', async ({ page }) => {
    await openHardware(page)
    const box = await chart(page).boundingBox()
    if (box === null) throw new Error('그래프 영역이 없다.')

    // 그림 영역의 가로 중앙(왼쪽 여백 72픽셀, 오른쪽 여백 32픽셀)을 누른다.
    await page.mouse.click(box.x + 72 + (box.width - 104) / 2, box.y + box.height / 2)

    await expect.poll(() => Number(recordedPoint(page) ?? '0')).toBeGreaterThan(37)
    await expect(values(page, Number(recordedPoint(page)))).toBeVisible()
  })

  test('범례 버튼을 키보드로 누르면, 하드웨어 곡선을 숨기고, 주소에 기록하며, 다시 누르면, 곡선을 표시한다', async ({
    page,
  }) => {
    await openHardware(page)
    const h100 = legendButton(page, 'H100')
    await expect(h100).toHaveAttribute('aria-pressed', 'true')
    const lines = await chart(page).locator('svg path').count()

    await h100.focus()
    await page.keyboard.press('Enter')

    await expect(h100).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => hardwareState(page).hidden).toEqual(['h100'])
    await expect.poll(() => chart(page).locator('svg path').count()).toBeLessThan(lines)

    await page.keyboard.press('Space')

    await expect(h100).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => hardwareState(page).hidden).toBeUndefined()
  })

  test('측정점에 마우스를 올리면, 하드웨어, 구성, 측정일과 측정 실행 기록 링크를 표시한다', async ({
    page,
  }) => {
    await openHardware(page)
    // 그래프 아래쪽은 첫 화면 밖에 있으므로, 화면 안의 측정점에 마우스를 올리도록 그래프를 화면 가운데로 옮긴다.
    await chart(page).evaluate((node) => node.scrollIntoView({ block: 'center' }))
    const symbols = await symbolCenters(page)
    expect(symbols.length).toBeGreaterThan(10)
    const [x, y] = symbols[Math.floor(symbols.length / 2)] ?? [0, 0]

    await page.mouse.move(x, y)

    const link = page.getByRole('link', { name: '측정 실행 기록' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/SemiAnalysisAI\/InferenceX\/actions\/runs\/\d+/,
    )
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link.locator('..')).toContainText('측정일')
    await expect(link.locator('..')).toContainText(
      '측정 출처: SemiAnalysis InferenceX™ · 2026-09-29 조회',
    )
    await expect(link.locator('..')).toContainText(
      /가격 출처: (공개 임대 가격|조직 견적|참고 추정가)/,
    )
  })

  test('운영점 값의 모든 행은 처리량의 측정 출처와 가격 출처를 함께 표시한다', async ({ page }) => {
    await openHardware(page)
    const rows = values(page, 37).locator('li[data-hardware]')
    await expect(rows).toHaveCount(10)

    for (const item of await rows.all()) {
      await expect(item).toContainText(
        /측정 출처: SemiAnalysis InferenceX™ · 측정일 \d{4}-\d{2}-\d{2}|처리량 출처: 추정값/,
      )
      await expect(item).toContainText(/공개 임대 가격|조직 견적|참고 추정가|가격 설정에서/)
    }
    await expect(row(page, 'a100')).toContainText('처리량 출처: 추정값(공개 벤치마크 측정 없음)')
  })

  test('조직 견적을 입력하거나 참고 추정가 항목을 선택하면, 가격 출처와 월 비용을 다시 계산한다', async ({
    page,
  }) => {
    await openHardware(page)
    const b200 = row(page, 'b200')
    await expect(b200).toContainText('GPU 8개$64,256/월')
    await expect(b200).toContainText('공개 임대 가격 · Nebius')
    await openPriceSettings(b200)
    // 공개 온디맨드 가격이 있으면, 참고 추정가 적용은 가격을 바꾸지 않으므로, 선택을 제공하지 않는다.
    await expect(b200.getByLabel('B200 참고 추정가 적용')).toHaveCount(0)

    await b200.getByLabel('B200 조직 견적(USD/GPU·시간)').fill('3.7')

    await expect(b200).toContainText('GPU 8개$44,108/월')
    await expect(b200).toContainText('조직 견적')

    await b200.getByLabel('B200 조직 견적(USD/GPU·시간)').fill('')
    await b200.getByLabel('B200 가격').selectOption('semianalysis-b200-rental-estimate')

    await expect(b200).toContainText('참고 추정가 기준')
    await expect(b200).toContainText('$44,108/월')
    await expect
      .poll(() => hardwareState(page).settings)
      .toMatchObject({ hardware: { b200: { entryId: 'semianalysis-b200-rental-estimate' } } })
  })

  test('가격 지역을 아시아로 바꾸면, 서울·도쿄·싱가포르와 지역 공통 가격의 중앙값으로 다시 계산하고, 공유 링크가 복원한다(아시아 가격 4단계)', async ({
    page,
  }) => {
    await openHardware(page)
    const conditions = page.getByRole('region', { name: '비교 조건' })
    const b200 = row(page, 'b200')
    await expect(b200).toContainText('공개 임대 가격 · Nebius')
    await expect(conditions).toContainText('대부분 미국 지역 가격이다')

    await conditions.getByLabel('가격 지역').selectOption('asia')

    // B200의 아시아 범위 공개 온디맨드 가격은 OCI(지역 공통) 1건이다.
    await expect(b200).toContainText('공개 임대 가격 · Oracle OCI')
    await expect(conditions).toContainText('서울·도쿄·싱가포르 지역과 모든 지역 공통 가격(OCI)')
    await expect.poll(() => hardwareState(page).settings).toMatchObject({ priceRegion: 'asia' })
    await openPriceSettings(row(page, 'h100'))
    await expect(row(page, 'h100').getByLabel('H100 가격')).toContainText(
      'AWS p5.48xlarge (ap-northeast-1) · 도쿄',
    )

    await page.reload()
    await expect(chart(page)).toBeVisible()
    await expect(
      page.getByRole('region', { name: '비교 조건' }).getByLabel('가격 지역'),
    ).toHaveValue('asia')
    await expect(row(page, 'b200')).toContainText('공개 임대 가격 · Oracle OCI')
  })

  test('근거 보기에서 운영점 값의 산식, 측정 실행 기록, 가격 출처, InferenceX 출처를 확인한다', async ({
    page,
  }) => {
    await openHardware(page)

    await page.getByRole('button', { name: 'B200 운영점 값 근거 보기' }).click()

    const dialog = page.getByRole('dialog', { name: 'B200 운영점 값 근거' })
    await expect(dialog).toContainText('운영점 37토큰/초의 월 비용')
    await expect(dialog.getByRole('region', { name: '측정과 가격 출처' })).toContainText(
      'SemiAnalysis InferenceX™ · 2026-09-29 조회 · 스냅숏 inferencex-2026-09-29',
    )
    await expect(dialog.getByRole('link', { name: '측정 실행 기록' })).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/SemiAnalysisAI\/InferenceX\/actions\/runs\/\d+/,
    )
    await expect(dialog.getByRole('link', { name: '가격 출처' })).toHaveAttribute(
      'href',
      /^https:\/\//,
    )
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('공유 링크는 지표, 운영점, 숨긴 하드웨어, 조직 견적을 복원한다', async ({
    page,
    context,
  }) => {
    await openHardware(page)
    await metricButton(page, '1M 토큰당 비용').click()
    await page.getByLabel('운영점(토큰/초)').fill('45')
    await expect(values(page, 45)).toBeVisible()
    await legendButton(page, 'H100').click()
    await openPriceSettings(row(page, 'b200'))
    await row(page, 'b200').getByLabel('B200 조직 견적(USD/GPU·시간)').fill('3.7')
    await expect(row(page, 'b200')).toContainText('조직 견적')
    await expect.poll(() => hardwareState(page).hidden).toEqual(['h100'])

    await page.getByRole('button', { name: '공유 링크 만들기' }).click()
    const link = await page.getByRole('textbox', { name: '공유 링크' }).inputValue()
    const shared = await context.newPage()
    await openHardware(shared, link)

    await expect(metricButton(shared, '1M 토큰당 비용')).toHaveAttribute('aria-pressed', 'true')
    await expect(values(shared, 45)).toBeVisible()
    await expect(row(shared, 'b200')).toContainText('조직 견적')
    await openPriceSettings(row(shared, 'b200'))
    await expect(row(shared, 'b200').getByLabel('B200 조직 견적(USD/GPU·시간)')).toHaveValue('3.7')
    expect(hardwareState(shared).hidden).toEqual(['h100'])
  })

  test('공유 링크에 기록한 곡선이 최신 스냅숏에 없으면, 계산 실패를 표시하고, 기본 시나리오로 시작하면, 비교 조건도 초기화한다', async ({
    page,
  }) => {
    // 스냅숏을 갱신하면, 곡선 ID의 측정일이 바뀌므로, 갱신 전 공유 링크에 기록한 곡선은 최신 스냅숏에 없다.
    const stale = JSON.stringify({
      metric: 'costPerMillion',
      settings: {
        operatingPoint: '45',
        hardware: {
          b200: {
            curveId:
              '["qwen3.5","b200","sglang","fp8","none",false,"fixed",1024,1024,"2000-01-01"]',
          },
        },
      },
    })
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, `/hardware?hw=${encodeURIComponent(stale)}`)
    const failure = page.getByRole('alert').filter({ hasText: '하드웨어 비교를 계산할 수 없다' })
    await expect(failure).toContainText('하드웨어의 같은 조건 곡선이 아니다')

    await failure.getByRole('button', { name: '기본 시나리오로 시작' }).click()
    await expect(chart(page)).toBeVisible()
    await expect(metricButton(page, 'GPU당 처리량')).toHaveAttribute('aria-pressed', 'true')
    await expect(values(page, 37)).toBeVisible()
    await expect(failure).toHaveCount(0)
    expect(hardwareState(page)).toEqual({})
  })
})
