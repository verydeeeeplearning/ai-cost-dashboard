import { expect, test, type Locator, type Page } from '@playwright/test'

const WIDE_VIEWPORTS = [
  { name: '1920×1080', width: 1920, height: 1080 },
  { name: '2560×1440', width: 2560, height: 1440 },
  { name: '1440×900', width: 1440, height: 900 },
] as const

const ROUTES: readonly { readonly path: string; readonly ready: (page: Page) => Locator }[] = [
  { path: '/', ready: (page) => page.getByRole('tablist', { name: '결정 질문' }) },
  { path: '/mix', ready: (page) => page.getByTestId('mix-results') },
  { path: '/crossover', ready: (page) => page.getByRole('group', { name: '연차 사용량' }) },
]

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface LayoutMetrics {
  readonly scrollWidth: number
  readonly clientWidth: number
  readonly nav: Box
  readonly bar: Box
  readonly main: Box
  /** 본문의 좌우 여백을 뺀 폭이다. */
  readonly contentWidth: number
  readonly paddingInline: number
  readonly childWidths: readonly number[]
}

/** 공통 틀의 배치를 측정한다. 픽셀 비교 대신 요소의 위치와 폭을 비교한다. */
async function measure(page: Page): Promise<LayoutMetrics> {
  return page.evaluate(() => {
    const box = (element: Element | null): Box => {
      const rect = element?.getBoundingClientRect()
      return {
        left: rect?.left ?? Number.NaN,
        right: rect?.right ?? Number.NaN,
        top: rect?.top ?? Number.NaN,
        width: rect?.width ?? Number.NaN,
        height: rect?.height ?? Number.NaN,
      }
    }
    const main = document.querySelector('main')
    const style = main === null ? undefined : getComputedStyle(main)
    const paddingInline =
      style === undefined
        ? Number.NaN
        : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      nav: box(document.querySelector('nav[aria-label="화면"]')),
      bar: box(document.querySelector('header[aria-label="시나리오 정보"]')),
      main: box(main),
      contentWidth: (main?.clientWidth ?? Number.NaN) - paddingInline,
      paddingInline,
      childWidths: Array.from(main?.children ?? []).map(
        (child) => child.getBoundingClientRect().width,
      ),
    }
  })
}

test.describe('넓은 화면 공통 틀', () => {
  for (const viewport of WIDE_VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${viewport.name} ${route.path}: 가로 넘침 없이 이동 막대 오른쪽의 전체 폭을 사용한다`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await page.goto(route.path)
        await expect(route.ready(page)).toBeVisible()
        await expect(page.getByRole('navigation', { name: '화면' })).toBeVisible()
        await expect(page.getByRole('banner', { name: '시나리오 정보' })).toBeVisible()

        const metrics = await measure(page)

        expect(metrics.scrollWidth).toBe(metrics.clientWidth)
        expect(metrics.nav.left).toBe(0)
        expect(metrics.nav.top).toBe(0)
        expect(metrics.nav.height).toBeCloseTo(viewport.height, 0)
        expect(metrics.bar.left).toBeCloseTo(metrics.nav.right, 0)
        expect(metrics.bar.right).toBeCloseTo(metrics.clientWidth, 0)
        expect(metrics.bar.top).toBe(0)
        expect(metrics.main.left).toBeCloseTo(metrics.nav.right, 0)
        expect(metrics.main.right).toBeCloseTo(metrics.clientWidth, 0)
        expect(metrics.contentWidth).toBeCloseTo(
          metrics.clientWidth - metrics.nav.width - metrics.paddingInline,
          0,
        )
        for (const width of metrics.childWidths) {
          expect(width).toBeCloseTo(metrics.contentWidth, 0)
        }
      })
    }
  }
})

test.describe('좁은 화면', () => {
  for (const route of ROUTES) {
    test(`390×844 ${route.path}: 가로 넘침이 없고 이동 메뉴가 보인다`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(route.path)
      await expect(route.ready(page)).toBeVisible()
      await expect(page.getByRole('navigation', { name: '화면' })).toBeVisible()

      const metrics = await measure(page)

      expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    })
  }
})
