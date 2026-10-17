import { openExample } from '../support/example-page'
import { enterpriseTestArtifactDirectory } from '../support/enterprise-test-storage'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const WIDE_VIEWPORTS = [
  { name: '1920×1080', width: 1920, height: 1080 },
  { name: '2560×1440', width: 2560, height: 1440 },
  { name: '1440×900', width: 1440, height: 900 },
] as const

test('새 검토 흐름은 5해상도·2테마·동작 줄이기에서 가로 넘침과 제목 가림 없이 표시된다', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const directory = enterpriseTestArtifactDirectory('main-layout')
  await mkdir(directory, { recursive: true })
  const screens = [
    ['home', '/', () => page.getByRole('heading', { name: '검토할 안을 선택한다', exact: true })],
    [
      'workloads',
      '/workloads',
      () => page.getByRole('heading', { name: '업무·조건', exact: true }),
    ],
    ['models', '/models', () => page.getByRole('table', { name: '모델별 성능과 비용' })],
    [
      'hardware',
      '/hardware?example=1',
      () => page.getByRole('region', { name: 'GPU 하드웨어 곡선' }),
    ],
    ['cost', '/mix?example=1', () => page.getByTestId('mix-results')],
    [
      'improvements',
      '/experiments?example=1',
      () => page.getByRole('region', { name: '실험 설정' }),
    ],
    ['brief', '/report/brief?example=1', () => page.getByRole('article', { name: '임원 요약' })],
  ] as const
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    for (const [width, height] of [
      [1920, 1080],
      [2560, 1440],
      [1440, 900],
      [1536, 864],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const [name, path, ready] of screens) {
        await page.goto(path)
        await expect(ready()).toBeVisible()
        if (name === 'workloads') {
          await page
            .getByRole('combobox', { name: '견적 방식', exact: true })
            .selectOption('enterprise')
          await page
            .getByRole('textbox', { name: /년차 직원 수/ })
            .first()
            .fill('123')
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
          `${name} ${colorScheme} ${width}`,
        ).toBeLessThanOrEqual(0)
        const heading = page.getByRole('heading', { level: 1 }).first()
        await expect(heading).toBeInViewport()
        expect(
          await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
        ).toBe(true)
        const button = page.getByRole('button').first()
        if (await button.count())
          expect(
            await button.evaluate((element) => getComputedStyle(element).transitionDuration),
          ).toBe('0s')
        await page.screenshot({
          path: resolve(directory, `${name}-${colorScheme}-${width}x${height}.png`),
          fullPage: true,
        })
      }
    }
  }
})

const ROUTES: readonly { readonly path: string; readonly ready: (page: Page) => Locator }[] = [
  { path: '/', ready: (page) => page.getByRole('region', { name: '추천 조합' }) },
  { path: '/mix', ready: (page) => page.getByTestId('mix-results') },
  { path: '/crossover', ready: (page) => page.getByRole('group', { name: '연차 사용량' }) },
  {
    path: '/hardware',
    ready: (page) => page.getByRole('region', { name: 'GPU 하드웨어 곡선' }),
  },
  { path: '/models', ready: (page) => page.getByRole('table', { name: '모델별 성능과 비용' }) },
  { path: '/experiments', ready: (page) => page.getByRole('region', { name: '실험 설정' }) },
  { path: '/catalog', ready: (page) => page.getByRole('table', { name: '모델 목록' }) },
  {
    path: '/report',
    ready: (page) => page.getByRole('heading', { level: 1, name: '비용 검토 보고서' }),
  },
  {
    path: '/report/brief',
    ready: (page) => page.getByRole('heading', { level: 1, name: '임원 요약' }),
  },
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
  readonly utility: Box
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
    const bar = document.querySelector('header[aria-label="시나리오 정보"]')
    const style = main === null ? undefined : getComputedStyle(main)
    const paddingInline =
      style === undefined
        ? Number.NaN
        : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.getBoundingClientRect().width,
      nav: box(document.querySelector('nav[aria-label="화면"]')),
      utility: box(bar?.previousElementSibling ?? null),
      bar: box(bar),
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
        await openExample(page, route.path)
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
        expect(metrics.utility.top).toBe(0)
        expect(metrics.utility.left).toBeCloseTo(metrics.nav.right, 0)
        expect(metrics.utility.right).toBeCloseTo(metrics.clientWidth, 0)
        expect(metrics.bar.top).toBeCloseTo(metrics.utility.top + metrics.utility.height, 0)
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
      await openExample(page, route.path)
      await expect(route.ready(page)).toBeVisible()
      await expect(page.getByRole('navigation', { name: '화면' })).toBeVisible()

      const metrics = await measure(page)

      expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    })
  }
})

test.describe('요약 화면 배치', () => {
  test('1920×1080 첫 화면에 핵심 지표와 결론 문장이 보이고, 같은 행의 카드 높이가 같다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    await expect(page.getByRole('region', { name: '핵심 지표' })).toBeVisible()
    await expect(
      page.getByRole('region', { name: '결론', exact: true }).locator('h3'),
    ).toBeVisible()

    const layout = await page.evaluate(() => {
      const bottom = (element: Element | null) => element?.getBoundingClientRect().bottom ?? NaN
      const rows = Array.from(document.querySelectorAll('[data-layout-row]')).map((row) => {
        const box = row.getBoundingClientRect()
        return {
          top: box.top,
          bottom: box.bottom,
          heights: Array.from(row.children).map((child) => child.getBoundingClientRect().height),
        }
      })
      return {
        kpiBottom: bottom(document.querySelector('[aria-label="핵심 지표"]')),
        headlineBottom: bottom(document.querySelector('[aria-label="결론"] h3')),
        rows,
      }
    })

    expect(layout.kpiBottom).toBeLessThanOrEqual(1080)
    expect(layout.headlineBottom).toBeLessThanOrEqual(1080)
    expect(layout.rows.length).toBeGreaterThanOrEqual(3)
    for (const row of layout.rows) {
      expect(Math.max(...row.heights) - Math.min(...row.heights)).toBeLessThanOrEqual(1)
    }
    for (const [index, row] of layout.rows.slice(1).entries()) {
      const previous = layout.rows[index]
      expect(row.top - (previous?.bottom ?? row.top)).toBeLessThan(200)
    }
  })
})

test.describe('조합 화면 배치', () => {
  test('1920×1080에서 열 제목은 2줄 이하이고, 모델 이름은 잘리지 않으며, 합계 패널이 첫 화면에 보인다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/mix')
    await expect(page.getByRole('table', { name: '업무별 배포 방식 조합' })).toBeVisible()
    await expect(page.getByTestId('selected-total')).toBeVisible()

    const layout = await page.evaluate(() => {
      const names = Array.from(document.querySelectorAll('[data-option-name]')).map((element) => {
        const style = getComputedStyle(element)
        return {
          text: element.textContent,
          lines: Math.round(element.getBoundingClientRect().height / parseFloat(style.lineHeight)),
        }
      })
      const models = Array.from(document.querySelectorAll('[data-model-line]')).map((element) => ({
        text: element.textContent,
        clipped: element.scrollWidth > element.clientWidth,
      }))
      const total = document.querySelector('[data-testid="selected-total"]')
      return {
        names,
        models,
        totalBottom: total?.getBoundingClientRect().bottom ?? NaN,
      }
    })

    expect(layout.names.length).toBeGreaterThan(0)
    for (const name of layout.names) {
      expect(name.lines, name.text ?? '').toBeLessThanOrEqual(2)
    }
    expect(layout.models.length).toBeGreaterThan(0)
    expect(layout.models.filter((model) => model.clipped)).toEqual([])
    expect(layout.totalBottom).toBeLessThanOrEqual(1080)
  })

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1536, height: 864 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 조건 표는 가로로 넘치지 않아 월 토큰 수요 열이 모두 보이고, 입력 칸의 값은 잘리지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
      await expect(table).toBeVisible()

      const layout = await conditionLayout(table)

      expect(layout.overflow).toBeLessThanOrEqual(1)
      expect(layout.inputs).toBeGreaterThan(0)
      expect(layout.clipped).toEqual([])
    })
  }

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 한 업무의 수요 가정 5개를 모두 바꿔 되돌리기 버튼과 기준값 설명을 표시해도 조건 표는 넘치지 않고, 되돌리기 버튼은 입력 칸 아래에 표시한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
      await expect(table).toBeVisible()

      await editDemandProfile(table)

      const input = table.getByLabel('생산성·운영 월 근무일', { exact: true })
      const reset = table.getByRole('button', { name: '생산성·운영 월 근무일 기준값으로 되돌리기' })
      const [layout, inputBox, resetBox] = await Promise.all([
        conditionLayout(table),
        input.boundingBox(),
        reset.boundingBox(),
      ])

      expect(layout.overflow).toBeLessThanOrEqual(1)
      expect(layout.clipped).toEqual([])
      expect(resetBox?.y ?? Number.NaN).toBeGreaterThanOrEqual(
        (inputBox?.y ?? Number.NaN) + (inputBox?.height ?? Number.NaN),
      )
    })
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 한 업무의 수요 가정 5개를 모두 바꿔 기준값 설명을 표시해도 페이지는 가로로 넘치지 않고, 조건 표는 표 영역 안에서만 가로로 스크롤한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
      await expect(table).toBeVisible()

      await editDemandProfile(table)

      const [layout, pageOverflow] = await Promise.all([
        conditionLayout(table),
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
      ])

      expect(layout.overflow).toBeGreaterThan(0)
      expect(pageOverflow).toBeLessThanOrEqual(1)
    })
  }

  // 1366×768은 조건 표가 최소 폭(약 1,107px)으로 배치되어 좁은 입력 칸이 모두 최소 폭(47px)이다. 반면 1440×900은 표의
  // 여유 폭 약 23px을 모든 열에 배분하므로, 좁은 입력 칸이 최소 폭보다 넓다(약 49.3px).
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 좁은 입력 칸은 32768처럼 5자인 값을 자르지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
      await expect(table).toBeVisible()

      // 좁은 입력 칸의 항목마다 입력 규칙이 허용하는 긴 5자 값을 입력한다. 예를 들어 응답 출력 토큰과 1인당 일 요청 수는
      // 5자리 정수일 수 있다. 입력한 값에 따라 표의 남는 폭이 열마다 1px 안팎으로 달라지므로, 값을 1개 입력할 때마다
      // 확인한다.
      for (const [field, value] of [
        ['응답 출력 토큰', '32768'],
        ['1인당 일 요청 수', '12000'],
        ['배수', '1.125'],
        ['1년차 참여율(%)', '12.25'],
        ['월 근무일', '22.75'],
        ['응답 완료 시간(초)', '120.5'],
      ] as const) {
        await table.getByLabel(`생산성·운영 ${field}`, { exact: true }).fill(value)

        const layout = await conditionLayout(table)

        expect(layout.clipped, field).toEqual([])
      }
    })
  }

  test('1366×768에서 좁은 입력 칸의 내용 폭은 40px 이상이므로, 숫자 폭이 넓은 Pretendard에서도 5자리 값을 자르지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openExample(page, '/mix')
    const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
    await expect(table).toBeVisible()

    // 13px 5자리 값(예를 들어 32768)의 글자 폭은 맑은 고딕 35.81px, Noto Sans KR 36.08px, Arial 36.16px이고, 글꼴 목록의
    // 첫 번째 글꼴인 Pretendard는 39.94px이다. 따라서 Pretendard가 설치된 환경에서도 5자리 값을 말줄임표로 표시하지
    // 않도록, 내용 폭을 40px 이상으로 유지한다.
    const widths = await table.locator('input[data-size="compact"]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node)
        const edges = [
          'borderLeftWidth',
          'borderRightWidth',
          'paddingLeft',
          'paddingRight',
        ] as const
        return edges.reduce(
          (width, edge) => width - Number.parseFloat(style[edge]),
          node.getBoundingClientRect().width,
        )
      }),
    )

    expect(widths.length).toBeGreaterThan(0)
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(40)
  })

  test('1366×768에서 입력 칸이 값을 모두 표시하지 못하면 말줄임표로 잘린 사실을 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openExample(page, '/mix')
    const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
    await expect(table).toBeVisible()

    // 응답 출력 토큰의 최댓값 100000(글자 폭 42.97px)은 좁은 입력 칸의 내용 폭(41px)보다 넓고, 요청당 입력 토큰
    // 1234567(50.13px)은 기본 입력 칸의 내용 폭(최소 44px)보다 넓다. 말줄임표가 없으면 100000의 마지막 숫자가 일부
    // 가려진다.
    const values = [
      ['응답 출력 토큰', '100000'],
      ['응답 완료 시간(초)', '60'],
      ['요청당 입력 토큰', '1234567'],
    ] as const
    for (const [field, value] of values) {
      await table.getByLabel(`생산성·운영 ${field}`, { exact: true }).fill(value)
    }
    await table.getByLabel('생산성·운영 요청당 입력 토큰', { exact: true }).blur()

    for (const field of ['응답 출력 토큰', '요청당 입력 토큰']) {
      const input = await table
        .getByLabel(`생산성·운영 ${field}`, { exact: true })
        .evaluate((node: HTMLInputElement) => ({
          clipped: node.scrollWidth > node.clientWidth,
          textOverflow: getComputedStyle(node).textOverflow,
        }))
      expect(input, field).toEqual({ clipped: true, textOverflow: 'ellipsis' })
    }
  })

  // 조건 표는 표 영역의 폭을 채우므로, 표 영역이 조건 표의 최소 폭보다 넓으면, 브라우저가 남는 폭을 열마다 한 줄 폭에
  // 따라 배분한다. 따라서 셀의 오류 문구와 설명 줄이 열의 한 줄 폭에 반영되면, 문구를 표시할 때 열 폭이 달라지고, 열을
  // 공유하는 모든 행의 입력 칸이 좌우로 이동한다. 예를 들어 응답 속도 목표의 오류 문구(한 줄 폭 약 177~190px)와 기준
  // 등급 설명(약 144px)은 열의 다른 내용보다 한 줄 폭이 길다. 또한 문구를 최소 폭으로 표시하면, 줄 수가 크게 늘어나므로,
  // 문구가 셀의 폭을 채우는지도 확인한다.
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 응답 속도 목표의 오류 문구와 기준 등급 설명을 표시해도, 조건 표의 열 폭이 바뀌지 않아, 입력 칸이 이동하지 않고, 문구는 셀의 폭을 채운다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
      await expect(table).toBeVisible()
      const controlLefts = () =>
        table
          .getByRole('row')
          .filter({ hasText: '생산성·운영' })
          .locator('input, select')
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left))
      const before = await controlLefts()

      await table.getByLabel('생산성·운영 응답 출력 토큰', { exact: true }).fill('0')
      await table.getByLabel('생산성·운영 응답 완료 시간(초)', { exact: true }).fill('0')
      await table.getByLabel('생산성·운영 요구 품질 등급', { exact: true }).selectOption('')
      await expect(table.getByText('0보다 크고 100,000 이하로 입력한다')).toBeVisible()
      await expect(table.getByText('0보다 크고 3,600 이하로 입력한다')).toBeVisible()
      await expect(table.getByText(/^기준정보 기본값: /)).toBeVisible()

      const after = await controlLefts()
      expect(after).toHaveLength(before.length)
      const shifts = after.map((left, index) => Math.abs(left - (before[index] ?? Number.NaN)))
      expect(Math.max(...shifts)).toBeLessThan(0.5)

      // 설명 문단은 설명 줄 안에 있으므로, 입력 항목(셀의 첫 요소)에 직접 속한 오류 문구와 설명 줄의 폭을 비교한다.
      const texts = await table
        .getByRole('row')
        .filter({ hasText: '생산성·운영' })
        .locator('[aria-describedby]')
        .evaluateAll((controls) =>
          controls.flatMap((control) => {
            const field = control.closest('td')?.firstElementChild ?? null
            const fieldWidth = field?.getBoundingClientRect().width ?? Number.NaN
            return (control.getAttribute('aria-describedby') ?? '').split(' ').map((id) => {
              let block = document.getElementById(id)
              while (block !== null && block.parentElement !== field) {
                block = block.parentElement
              }
              return { id, width: block?.getBoundingClientRect().width ?? 0, fieldWidth }
            })
          }),
        )
      expect(texts).toHaveLength(3)
      for (const text of texts) {
        expect(text.width, text.id).toBeGreaterThanOrEqual(text.fieldWidth - 0.5)
      }
    })
  }

  // 반면 긴 숫자는 줄을 바꿀 수 없으므로, 응답 속도 설명의 최소 폭이 좁은 입력 칸보다 넓을 수 있다. 예를 들어 출력
  // 토큰 100,000개를 0.0001초에 완료하는 목표의 설명은 '응답 속도 1,000,000,000 토큰/초'이다. 따라서 설명 줄의 최소
  // 폭이 열 폭 계산에 반영되어, 설명이 셀 밖으로 넘치지 않는지 확인한다.
  test('1920×1080에서 응답 속도 설명의 숫자가 좁은 입력 칸보다 넓으면, 열이 넓어져 설명을 셀 안에 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/mix')
    const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
    await table.getByLabel('생산성·운영 응답 출력 토큰', { exact: true }).fill('100000')
    await table.getByLabel('생산성·운영 응답 완료 시간(초)', { exact: true }).fill('0.0001')
    const note = table.getByText('응답 속도 1,000,000,000 토큰/초')
    await expect(note).toBeVisible()

    const overflow = await note.evaluate((node) => {
      const cell = node.closest('td')
      if (cell === null) {
        return Number.NaN
      }
      const style = getComputedStyle(cell)
      const contentRight =
        cell.getBoundingClientRect().right -
        parseFloat(style.paddingRight) -
        parseFloat(style.borderRightWidth)
      return node.getBoundingClientRect().right - contentRight
    })
    expect(overflow).toBeLessThanOrEqual(0.5)
  })

  // 2160×1215는 기준 폭이 640px이면 알림이 안내와 같은 줄에 배치되어 안내가 약 660px 폭 4줄로 좁아지는 창 폭이다.
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 2160, height: 1215 },
    { width: 2560, height: 1440 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 조합 표 안내는 숨긴 대안 알림 때문에 좁아지지 않아, 720px 이상의 폭에서 3줄 이하로 표시한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      await expect(page.getByRole('status').filter({ hasText: '숨겼다' })).toBeVisible()

      const hint = await page.getByText(/^선택 시 합계가 같거나 낮고/).evaluate((node) => {
        const rect = node.getBoundingClientRect()
        return {
          width: rect.width,
          lines: Math.round(rect.height / parseFloat(getComputedStyle(node).lineHeight)),
        }
      })

      expect(hint.width).toBeGreaterThanOrEqual(720)
      expect(hint.lines).toBeLessThanOrEqual(3)
    })
  }
})

/** 생산성·운영 업무의 수요 가정 5개를 모두 기준값과 다른 값으로 바꾸고, 되돌리기 버튼 5개가 표시될 때까지 기다린다. */
async function editDemandProfile(table: Locator) {
  for (const [field, value] of [
    ['1인당 일 요청 수', '12'],
    ['요청당 입력 토큰', '900'],
    ['요청당 출력 토큰', '1300'],
    ['배수', '1.3'],
    ['월 근무일', '21'],
  ] as const) {
    await table.getByLabel(`생산성·운영 ${field}`, { exact: true }).fill(value)
  }
  await expect(table.getByRole('button', { name: /기준값으로 되돌리기$/ })).toHaveCount(5)
}

// 스크롤 막대 환경의 조건 표 묶음은 스크롤 막대를 숨기지 않는 프로젝트(chromium-scrollbar)에서만 실행한다. 예를 들어
// Windows의 기본 설정처럼 페이지의 세로 스크롤 막대가 본문 폭을 차지하면, 조건 표 영역은 스크롤 막대 폭만큼 좁아진다.
test.describe('스크롤 막대가 본문 폭을 차지하는 환경의 조건 표', { tag: '@scrollbar' }, () => {
  /** 1440×900 조합 화면에 17px 세로 스크롤 막대를 적용하고, 조건 표를 반환한다. */
  async function conditionTableWithScrollbar(page: Page) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openExample(page, '/mix')
    const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
    await expect(table).toBeVisible()
    // 운영체제와 관계없이 넓은 스크롤 막대(17px)를 적용한다.
    // 토큰의 scrollbar-color가 있으면 Chromium이 ::-webkit-scrollbar 규칙을 무시하므로, 이 시험에서만 해제한다.
    await page.addStyleTag({
      content: 'html { scrollbar-color: auto; } ::-webkit-scrollbar { width: 17px; height: 17px; }',
    })
    await expect
      .poll(() => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth))
      .toBe(17)
    return table
  }

  test('1440×900에서 17px 세로 스크롤 막대가 본문 폭을 줄여도, 조건 표는 가로로 넘치지 않고, 수요 가정 5개를 바꾸거나 참여율 오류 3개를 표시해도, 넘치지 않는다', async ({
    page,
  }) => {
    const table = await conditionTableWithScrollbar(page)

    const initial = await conditionLayout(table)
    recordConditionSlack('기본 상태', initial)
    expect(initial.overflow).toBe(0)

    await editDemandProfile(table)

    const layout = await conditionLayout(table)
    recordConditionSlack('수요 가정 5개 변경', layout)
    expect(layout.overflow).toBe(0)
    expect(layout.clipped).toEqual([])

    // 참여율 오류 문구는 입력 칸 아래에 표시된다. 따라서 오류 문구의 끊을 수 없는 부분이 좁은 입력 칸보다 넓으면,
    // 오류가 있는 참여율 열마다 조건 표가 넓어진다.
    for (const year of ['1년차', '2년차', '3년차']) {
      await table.getByLabel(`데이터 분석 ${year} 참여율(%)`, { exact: true }).fill('120')
    }
    await expect(table.getByText(/100% 사이로 입력한다$/)).toHaveCount(3)

    const withErrors = await conditionLayout(table)
    recordConditionSlack('참여율 오류 3개', withErrors)
    expect(withErrors.overflow).toBe(0)
  })

  test('1440×900에서 17px 세로 스크롤 막대가 있어도, 월 토큰 수요가 네 자리 T로 표시되는 큰 수요 가정의 조건 표는 가로로 넘치지 않는다', async ({
    page,
  }) => {
    const table = await conditionTableWithScrollbar(page)

    // 월 토큰 수요는 세 자리 유효숫자로 줄여 표시하므로, 약 1경 미만은 '7420T'처럼 5자 이하다. 반면 약 1경 이상은
    // '15,800T'처럼 7자 이상이므로, 월 토큰 수요 열이 넓어져, 조건 표는 표 영역 안에서 가로로 스크롤할 수 있다. 또한
    // 기본 상태에서도 월 토큰 수요 열마다 5자 값(예를 들어 '34.8B')이 있다. 따라서 큰 수요 가정 테스트는 네 자리 T의
    // 표기('7420T')가 5자로 유지되어, 월 토큰 수요 열을 넓히지 않는지 확인한다.
    await table.getByLabel('리서치·의사결정 1인당 일 요청 수', { exact: true }).fill('99999')
    await table.getByLabel('리서치·의사결정 배수', { exact: true }).fill('5')
    const research = table.getByRole('row').filter({ hasText: '리서치·의사결정' })
    await expect(research.getByRole('cell').last()).toHaveText('7420T')

    const layout = await conditionLayout(table)
    recordConditionSlack('네 자리 T 수요', layout)
    expect(layout.overflow).toBe(0)
  })
})

test.describe('카드 안 문단의 글자 규칙', () => {
  test('1920×1080 조합 화면에서 조건 표의 오류, 기준값 설명, 표 안내, 단가 조건 설명과 조합 표의 안내, 숨긴 대안 알림은 카드 본문 규칙이 아니라 자기 글자 크기와 색으로 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/mix')
    const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
    await table.getByLabel('생산성·운영 배수', { exact: true }).fill('1.3')
    await table.getByLabel('데이터 분석 배수', { exact: true }).fill('-1')

    const error = table.getByText('0보다 큰 숫자로 입력한다')
    await expect(error).toBeVisible()
    expect(await textStyle(error, '--crit-ink')).toEqual(
      await expectedTokenStyle(page, '--text-sm'),
    )
    // 두 업무의 배수 기준값이 모두 1.1이므로, 오류가 없는 생산성·운영 행의 설명을 확인한다.
    const productivity = table.getByRole('row').filter({ hasText: '생산성·운영' })
    expect(await textStyle(productivity.getByText('기준값 1.1'), '--accent-ink')).toEqual(
      await expectedTokenStyle(page, '--text-sm'),
    )
    expect(
      await textStyle(page.getByText(/^수요 가정의 기준값은 워크북 값이다/), '--muted'),
    ).toEqual(await expectedTokenStyle(page, '--text-sm'))
    expect(await textStyle(page.getByText(/^선택 시 합계가 같거나 낮고/), '--muted')).toEqual(
      await expectedTokenStyle(page, '--text-sm'),
    )
    expect(
      await textStyle(page.getByRole('status').filter({ hasText: '숨겼다' }), '--ink-2'),
    ).toEqual(await expectedTokenStyle(page, '--text-sm'))
    expect(
      await textStyle(page.getByText(/^모든 GPU 임대 대안에 같은 단가 조건을 적용한다/), '--muted'),
    ).toEqual(await expectedTokenStyle(page, '--text-sm'))
  })

  test('1920×1080 요약 화면의 민감도 차트 설명과 값은 카드 본문 규칙이 아니라 자기 글자 크기와 색으로 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    const note = page.getByText(/^가정을 낮음 값과 높음 값으로 바꿔/)
    await expect(note).toBeVisible()

    // 차트 설명은 본문 크기로, 값 줄은 ACP 보조 정보 토큰 크기로 표시한다.
    expect(await textStyle(note, '--muted')).toEqual(expectedStyle('16px'))
    expect(await textStyle(page.getByText(/^낮음 값 /).first(), '--ink-2')).toEqual(
      await expectedTokenStyle(page, '--text-sm'),
    )
  })

  test('1920×1080 요약 화면에서 카드 안의 클래스 없는 문단은 카드 문단의 기본 규칙으로 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    const paragraph = page
      .getByRole('region', { name: '결론이 달라지는 조건' })
      .locator('p:not([class])')
      .first()
    await expect(paragraph).toBeVisible()

    // 카드 안 설명 문장은 본문 크기(16px)로 표시한다.
    expect(await textStyle(paragraph, '--ink-2')).toEqual(expectedStyle('16px'))
    expect(
      await paragraph.evaluate((node) => {
        const style = getComputedStyle(node)
        return { lineHeight: style.lineHeight, margin: style.margin }
      }),
    ).toEqual({ lineHeight: '25.6px', margin: '0px' })
  })
})

/**
 * 요소의 글자 크기와 색을 읽고, 색은 CSS 변수의 계산 값과 같은지 함께 돌려준다. 카드의 기본 문단 규칙이 요소의 규칙보다
 * 우선하면 글자 크기가 카드 본문 크기(13.5px)가 되고 색이 본문 색이 된다.
 */
function textStyle(locator: Locator, colorVariable: string) {
  return locator.evaluate((node, variable) => {
    const probe = document.createElement('span')
    probe.style.color = `var(${variable})`
    node.appendChild(probe)
    const expected = getComputedStyle(probe).color
    probe.remove()
    const style = getComputedStyle(node)
    return { fontSize: style.fontSize, colorMatches: style.color === expected }
  }, colorVariable)
}

function expectedStyle(fontSize: string) {
  return { fontSize, colorMatches: true }
}

/** 카드의 실제 글자 규칙과 독립적으로 공통 ACP 크기 토큰을 읽는다. */
async function expectedTokenStyle(page: Page, variable: '--text-sm') {
  const fontSize = await page.evaluate(
    (token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim(),
    variable,
  )
  return expectedStyle(fontSize)
}

/**
 * 조건 표 영역의 가로 넘침(px)과, 값이 잘린 입력 칸의 이름을 측정한다. 입력 칸의 scrollWidth와 clientWidth는
 * 정수이므로, 1px 미만의 넘침을 구분하지 못하지만, 브라우저는 1px 미만의 넘침에도 말줄임표를 표시한다. 따라서 입력
 * 칸과 같은 글꼴로 값의 글자 폭을 측정해, 입력 칸의 내용 폭과 비교한다. 또한 표 영역의 내용 폭(available)과 조건 표의
 * 최소 폭(minWidth)을 함께 측정한다. 최소 폭은 조건 표의 너비를 min-content로 바꿔 측정하고, 같은 동기 실행
 * 안에서 너비를 원래 값으로 되돌린다. 따라서 너비 변경은 화면의 배치에 반영되지 않는다.
 */
function conditionLayout(table: Locator) {
  return table.evaluate((node) => {
    const wrap = node.parentElement as HTMLElement
    const width = node.style.width
    node.style.width = 'min-content'
    const minWidth = node.getBoundingClientRect().width
    node.style.width = width
    const wrapStyle = getComputedStyle(wrap)
    const available =
      wrap.clientWidth -
      Number.parseFloat(wrapStyle.paddingLeft) -
      Number.parseFloat(wrapStyle.paddingRight)
    const inputs = Array.from(node.querySelectorAll('input')).filter((input) => input.value !== '')
    const clipped = (input: HTMLInputElement) => {
      const style = getComputedStyle(input)
      const probe = document.createElement('span')
      probe.textContent = input.value
      probe.style.cssText = [
        'position: absolute',
        'visibility: hidden',
        'white-space: pre',
        `font-family: ${style.fontFamily}`,
        `font-size: ${style.fontSize}`,
        `font-weight: ${style.fontWeight}`,
        `font-variant-numeric: ${style.fontVariantNumeric}`,
        `letter-spacing: ${style.letterSpacing}`,
      ].join(';')
      document.body.append(probe)
      const textWidth = probe.getBoundingClientRect().width
      probe.remove()
      const edges = ['borderLeftWidth', 'borderRightWidth', 'paddingLeft', 'paddingRight'] as const
      const contentWidth = edges.reduce(
        (width, edge) => width - Number.parseFloat(style[edge]),
        input.getBoundingClientRect().width,
      )
      return textWidth > contentWidth
    }
    return {
      overflow: wrap.scrollWidth - wrap.clientWidth,
      clipped: inputs.filter(clipped).map((input) => input.getAttribute('aria-label') ?? input.id),
      inputs: inputs.length,
      available,
      minWidth,
    }
  })
}

/**
 * 조건 표 영역의 여유 폭(표 영역의 내용 폭에서 조건 표의 최소 폭을 차감한 값)을 Playwright 테스트 annotation과 표준
 * 출력에 기록한다. 글꼴 폭은 운영체제마다 다르므로, 기록한 여유 폭으로 원격 실행 환경(Linux)의 값과 Windows 검토
 * 환경의 측정값을 비교할 수 있다.
 */
function recordConditionSlack(
  state: string,
  layout: { readonly available: number; readonly minWidth: number },
) {
  const description =
    `${state}: 여유 ${(layout.available - layout.minWidth).toFixed(1)}px, ` +
    `표 영역 ${layout.available.toFixed(1)}px, 최소 폭 ${layout.minWidth.toFixed(1)}px`
  test.info().annotations.push({ type: '조건 표 여유', description })
  console.log(`[조건 표 여유] ${description}`)
}

test.describe('문맥 막대 배치', () => {
  test('1920×1080에서 환율 입력 오류를 표시해도 문맥 막대 높이가 바뀌지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
    const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
    await expect(rate).toBeVisible()
    const heightOf = () => bar.evaluate((node) => node.getBoundingClientRect().height)
    const before = await heightOf()

    await rate.fill('0')
    await rate.press('Enter')

    await expect(bar.getByText('환율은 0보다 큰 숫자로 입력한다.')).toBeVisible()
    expect(await heightOf()).toBe(before)
  })
})

test.describe('환율 입력 오류의 배치', () => {
  // 입력 칸 옆 표시의 문구 폭이 상태마다 다르면, 문맥 막대 항목이 줄 경계에 가까운 폭에서 막대의 줄 수가 바뀐다.
  // 1024px 이상의 폭은 2A-5단계 3차 검토에서 거부 전후의 막대 높이가 바뀐 폭이다. 1024px 미만에서는 오류 문구를 흐름
  // 안에 표시하므로 막대 높이는 늘어나지만, 362px처럼 줄 경계에 가까운 폭에서도 입력 칸은 다른 줄로 옮겨지지 않아야 한다.
  for (const { width, userRate } of [
    { width: 1060, userRate: false },
    { width: 1190, userRate: false },
    { width: 1640, userRate: false },
    { width: 1860, userRate: false },
    { width: 1045, userRate: true },
    { width: 1180, userRate: true },
    { width: 1625, userRate: true },
    { width: 1845, userRate: true },
    { width: 362, userRate: false },
    { width: 362, userRate: true },
  ]) {
    const fixedBar = width >= 1024
    test(`${width}×900에서 ${userRate ? '사용자 입력' : '기준정보'} 환율 상태의 입력을 거부해도 ${fixedBar ? '문맥 막대 높이와 ' : ''}입력 칸 위치가 바뀌지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
      const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
      if (userRate) {
        await rate.fill('1400')
        await rate.press('Enter')
        await expect(bar.getByText('사용자 입력', { exact: true })).toBeVisible()
      }
      // 계산 중 표시는 계산 실행 ID보다 좁으므로, 실행 ID가 확정된 뒤 측정한다.
      await expect(bar.getByText(/^run-[0-9a-f]{16}$/)).toBeVisible()
      const measure = () =>
        Promise.all([
          bar.evaluate((node) => node.getBoundingClientRect().height),
          rate.boundingBox(),
        ])
      const [heightBefore, boxBefore] = await measure()

      await rate.fill('abc')
      await rate.press('Enter')
      await expect(rate).toHaveAttribute('aria-invalid', 'true')

      const [heightAfter, boxAfter] = await measure()
      if (fixedBar) {
        expect(heightAfter).toBe(heightBefore)
      }
      expect(boxAfter?.x).toBe(boxBefore?.x)
      expect(boxAfter?.y).toBe(boxBefore?.y)
    })
  }

  // 입력 칸 옆 표시는 문구 3개를 한 격자 칸에 겹치고 현재 문구만 보인다. 특정 폭의 줄 경계에 의존하지 않고 원인을 직접
  // 확인하므로, 글꼴이 달라 줄 경계가 옮겨진 환경에서도 격자나 숨김 규칙이 빠지는 회귀를 발견한다.
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 입력 칸 옆 표시는 상태와 관계없이 폭과 높이가 같고, 세 문구를 같은 줄에 겹쳐 현재 문구 하나만 입력 칸 오른쪽 6px 뒤에 보인다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
      const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
      const tagOf = () =>
        bar.evaluate((header) => {
          const tag = header.querySelector('[data-rate-label]')?.parentElement
          const input = header.querySelector('input[aria-label="환율 (KRW/USD)"]')
          const visible = Array.from(tag?.children ?? []).filter(
            (label) => getComputedStyle(label).visibility === 'visible',
          )
          return {
            width: tag?.getBoundingClientRect().width ?? Number.NaN,
            height: tag?.getBoundingClientRect().height ?? Number.NaN,
            tops: Array.from(tag?.children ?? []).map((label) =>
              Math.round(label.getBoundingClientRect().top),
            ),
            lineHeight: visible[0]?.getBoundingClientRect().height ?? Number.NaN,
            visible: visible.map((label) => label.textContent),
            gap:
              (visible[0]?.getBoundingClientRect().left ?? Number.NaN) -
              (input?.getBoundingClientRect().right ?? Number.NaN),
          }
        })
      await expect(bar.getByText(/^run-[0-9a-f]{16}$/)).toBeVisible()
      const reference = await tagOf()

      await rate.fill('1400')
      await rate.press('Enter')
      await expect(bar.getByText(/^run-[0-9a-f]{16}$/)).toBeVisible()
      const user = await tagOf()

      await rate.fill('abc')
      await rate.press('Enter')
      await expect(rate).toHaveAttribute('aria-invalid', 'true')
      const rejected = await tagOf()

      expect(reference.visible).toEqual([expect.stringMatching(/ 기준$/)])
      expect(user.visible).toEqual(['사용자 입력'])
      expect(rejected.visible).toEqual(['적용하지 않음'])
      expect(user.width).toBe(reference.width)
      expect(rejected.width).toBe(reference.width)
      for (const state of [reference, user, rejected]) {
        expect(state.gap).toBeCloseTo(6, 0)
        // 세 문구가 한 격자 칸에 겹치면 위 끝이 같고, 표시의 높이는 문구 한 줄의 높이다.
        expect(state.tops).toHaveLength(3)
        expect(new Set(state.tops).size).toBe(1)
        expect(state.height).toBeCloseTo(state.lineHeight, 0)
      }
    })
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 환율 입력 오류를 흐름 안에 표시해 문맥 막대의 다른 항목을 가리지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
      const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
      await rate.fill('abc')
      await rate.press('Enter')
      const error = bar.getByText('환율은 0보다 큰 숫자로 입력한다.')
      await expect(error).toBeVisible()

      const overlaps = await error.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const barNode = node.closest('header')
        const others = Array.from(barNode?.querySelectorAll('button, dd, select, a') ?? []).filter(
          (other) => !other.contains(node) && !node.contains(other),
        )
        return others
          .map((other) => ({ text: other.textContent, rect: other.getBoundingClientRect() }))
          .filter(
            ({ rect }) =>
              rect.width > 0 &&
              rect.left < box.right &&
              box.left < rect.right &&
              rect.top < box.bottom &&
              box.top < rect.bottom,
          )
          .map(({ text }) => text)
      })
      expect(overlaps).toEqual([])
    })
  }

  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 환율 입력 오류는 입력 칸에 초점이 있을 때만 겹쳐 표시하고, 초점을 옮기면 입력 칸의 오류 표시만 남긴다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
      const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
      await rate.fill('abc')
      await rate.press('Enter')
      const error = bar.getByText('환율은 0보다 큰 숫자로 입력한다.')
      await expect(error).toBeVisible()

      await rate.press('Tab')

      // 초점을 옮기면 오류 상자를 화면에서 숨기고, 입력 칸 옆의 표시와 보조 기술의 설명으로 거부 상태를 남긴다.
      const box = await error.boundingBox()
      expect(box?.width ?? 0).toBeLessThanOrEqual(1)
      expect(box?.height ?? 0).toBeLessThanOrEqual(1)
      await expect(bar.getByText('적용하지 않음')).toBeVisible()
      await expect(rate).toHaveAttribute('aria-invalid', 'true')
      await expect(rate).toHaveValue('abc')
    })

    test(`${viewport.width}×${viewport.height}에서 Enter 없이 잘못된 환율을 입력하고 칸을 벗어나도 거부 사실을 표시하고 알린다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')
      const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
      await rate.fill('abc')

      await rate.press('Tab')

      await expect(bar.getByRole('alert')).toHaveText('환율은 0보다 큰 숫자로 입력한다.')
      await expect(bar.getByText('적용하지 않음')).toBeVisible()
      await expect(rate).toHaveAccessibleDescription(/환율은 0보다 큰 숫자로 입력한다\./)
    })
  }
})

test.describe('조합 표 가로 스크롤', () => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 대안 열이 많아 표를 가로로 스크롤해도 업무 열은 왼쪽에 고정되어 보인다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      await page
        .getByRole('combobox', { name: '견적 방식' })
        .selectOption({ label: '업무 단위 견적' })
      await page.getByRole('checkbox', { name: '우위 대안만 표시' }).uncheck()
      const table = page.getByRole('table', { name: '업무별 배포 방식 조합' })
      await expect(table.getByRole('columnheader', { name: /Grok Business/ })).toBeVisible()

      const layout = await table.evaluate((element) => {
        const wrap = element.parentElement
        if (wrap === null) {
          return undefined
        }
        const scrollable = wrap.scrollWidth > wrap.clientWidth
        wrap.scrollLeft = wrap.scrollWidth
        const wrapLeft = wrap.getBoundingClientRect().left
        const headers = Array.from(element.querySelectorAll('tr > th:first-child')).map(
          (cell) => cell.getBoundingClientRect().left - wrapLeft,
        )
        return { scrollable, scrolled: wrap.scrollLeft > 0, headers }
      })

      expect(layout?.scrollable).toBe(true)
      expect(layout?.scrolled).toBe(true)
      expect(layout?.headers.length).toBeGreaterThan(1)
      for (const left of layout?.headers ?? []) {
        expect(left).toBeGreaterThanOrEqual(0)
      }
    })
  }

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 가로로 스크롤한 표에서 Shift+Tab으로 초점을 옮겨도 초점 요소가 업무 열에 가려지지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      await page
        .getByRole('combobox', { name: '견적 방식' })
        .selectOption({ label: '업무 단위 견적' })
      await page.getByRole('checkbox', { name: '우위 대안만 표시' }).uncheck()
      const table = page.getByRole('table', { name: '업무별 배포 방식 조합' })
      const row = table
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: /이메일 초안\(외부 발송\)/ }) })
      const buttons = row.locator('td button')
      const count = await buttons.count()
      expect(count).toBeGreaterThan(2)

      // 행의 마지막 버튼에서 Shift+Tab으로 첫 버튼까지 돌아오며, 초점을 받은 버튼이 업무 열과 오른쪽 간격 아래에
      // 들어가지 않았는지 확인한다.
      await buttons.last().focus()
      for (let step = 1; step < count; step += 1) {
        await page.keyboard.press('Shift+Tab')
        const overlap = await page.evaluate(() => {
          const focused = document.activeElement
          const sticky = focused?.closest('tr')?.querySelector('th')
          if (focused === null || sticky === null || sticky === undefined) {
            return Number.NaN
          }
          const covered = sticky.getBoundingClientRect().right + 5
          return Math.max(0, covered - focused.getBoundingClientRect().left)
        })
        expect(overlap).toBeLessThanOrEqual(1)
      }
    })
  }

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 머리글 버튼으로 거슬러 이동하거나 행을 따라 앞으로 이동해도 초점 요소가 가려지거나 표 밖으로 벗어나지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      await page
        .getByRole('combobox', { name: '견적 방식' })
        .selectOption({ label: '업무 단위 견적' })
      await page.getByRole('checkbox', { name: '우위 대안만 표시' }).uncheck()
      const table = page.getByRole('table', { name: '업무별 배포 방식 조합' })
      // 초점 요소가 업무 열(오른쪽 간격 포함)에 가려진 폭과 표의 오른쪽 끝을 벗어난 폭의 합이다.
      const hiddenWidth = () =>
        page.evaluate(() => {
          const focused = document.activeElement
          const wrap = focused?.closest('table')?.parentElement
          if (!(focused instanceof HTMLElement) || wrap === null || wrap === undefined) {
            return Number.NaN
          }
          const sticky = focused.closest('tr')?.querySelector('th')
          const area = wrap.getBoundingClientRect()
          const box = focused.getBoundingClientRect()
          const coveredLeft =
            sticky === null || sticky === undefined
              ? area.left
              : sticky.getBoundingClientRect().right + 5
          return (
            Math.max(0, coveredLeft - box.left) +
            Math.max(0, box.right - (area.left + wrap.clientWidth))
          )
        })

      const headerButtons = await table.locator('thead button').count()
      expect(headerButtons).toBeGreaterThan(2)
      await table.locator('tbody tr').first().locator('td button').first().focus()
      for (let step = 0; step < headerButtons; step += 1) {
        await page.keyboard.press('Shift+Tab')
        expect(await hiddenWidth()).toBeLessThanOrEqual(1)
      }

      const second = table.locator('tbody tr').nth(1).locator('td button')
      const count = await second.count()
      await second.first().focus()
      for (let step = 0; step < count + 1; step += 1) {
        await page.keyboard.press('Tab')
        expect(await hiddenWidth()).toBeLessThanOrEqual(1)
      }
    })
  }
})

/** 전환 지점 화면의 분석 조건, 차트, 순위와 비교 결과 영역의 위치와 곡선 끝 이름표의 위쪽 위치다. */
function crossoverAreas(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect()
      return {
        left: rect?.left ?? Number.NaN,
        right: rect?.right ?? Number.NaN,
        top: rect?.top ?? Number.NaN,
        bottom: rect?.bottom ?? Number.NaN,
        width: rect?.width ?? Number.NaN,
      }
    }
    const main = document.querySelector('main')
    const style = main === null ? undefined : getComputedStyle(main)
    const padding =
      style === undefined
        ? Number.NaN
        : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
    return {
      contentWidth: (main?.clientWidth ?? Number.NaN) - padding,
      header: box('main header'),
      banner: box('[role="note"][aria-label="처리량 출처"]'),
      controls: box('[data-area="controls"]'),
      chart: box('[data-area="chart"]'),
      verdict: box('[data-area="verdict"]'),
      labels: Array.from(document.querySelectorAll('[data-end-label]')).map(
        (label) => label.getBoundingClientRect().top,
      ),
    }
  })
}

test.describe('전환 지점 화면 배치', () => {
  test('1920×1080에서 분석 조건, 차트, 순위와 비교 결과가 한 행에 있고 차트 폭은 본문 폭의 50% 이상이다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/crossover')
    await expect(page.getByRole('region', { name: '비교 결과' })).toBeVisible()

    const layout = await crossoverAreas(page)

    // 제목과 처리량 출처 안내 사이에 빈 줄을 두지 않는다.
    expect(layout.banner.top - layout.header.bottom).toBeLessThanOrEqual(24)
    expect(Math.abs(layout.chart.top - layout.controls.top)).toBeLessThanOrEqual(1)
    expect(Math.abs(layout.verdict.top - layout.controls.top)).toBeLessThanOrEqual(1)
    expect(layout.controls.right).toBeLessThanOrEqual(layout.chart.left)
    expect(layout.chart.right).toBeLessThanOrEqual(layout.verdict.left)
    expect(layout.chart.width / layout.contentWidth).toBeGreaterThanOrEqual(0.5)
    expect(layout.verdict.bottom).toBeLessThanOrEqual(1080)
    const tops = layout.labels.toSorted((left, right) => left - right)
    expect(tops.length).toBeGreaterThan(1)
    for (const [index, top] of tops.slice(1).entries()) {
      expect(top - (tops[index] ?? top)).toBeGreaterThanOrEqual(14)
    }
  })

  test('1440×900에서 분석 조건을 위에 두고 차트와 순위·비교 결과를 한 행에 두어, 비교 결과 문장이 첫 화면에 보인다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openExample(page, '/crossover')
    const verdict = page.getByRole('region', { name: '비교 결과' })
    await expect(verdict).toBeVisible()

    const layout = await crossoverAreas(page)
    const headline = await verdict.locator('p').first().boundingBox()

    expect(layout.controls.bottom).toBeLessThanOrEqual(layout.chart.top)
    expect(Math.abs(layout.verdict.top - layout.chart.top)).toBeLessThanOrEqual(1)
    expect(layout.chart.right).toBeLessThanOrEqual(layout.verdict.left)
    expect(headline).not.toBeNull()
    expect((headline?.y ?? Number.POSITIVE_INFINITY) + (headline?.height ?? 0)).toBeLessThanOrEqual(
      900,
    )
  })
})

/** 비용 절감 실험 화면의 지표, 실험 설정, 실험 효과 영역과 효과 차트의 위치다. */
function experimentsAreas(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element | null) => {
      const rect = element?.getBoundingClientRect()
      return {
        left: rect?.left ?? Number.NaN,
        right: rect?.right ?? Number.NaN,
        top: rect?.top ?? Number.NaN,
        bottom: rect?.bottom ?? Number.NaN,
        width: rect?.width ?? Number.NaN,
      }
    }
    const main = document.querySelector('main')
    const style = main === null ? undefined : getComputedStyle(main)
    const padding =
      style === undefined
        ? Number.NaN
        : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
    return {
      contentWidth: (main?.clientWidth ?? Number.NaN) - padding,
      totals: box(document.querySelector('[aria-label="실험 결과 요약"]')),
      settings: box(document.querySelector('[data-area="settings"]')),
      effects: box(document.querySelector('[data-area="effects"]')),
      chart: box(document.querySelector('[data-area="effects"] figure')),
    }
  })
}

test.describe('비용 절감 실험 화면 배치', () => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1536, height: 864 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 실험 설정과 실험 효과를 한 행에 두고, 지표와 효과 차트가 첫 화면에 보인다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/experiments')
      await expect(page.getByRole('region', { name: '실험 효과', exact: true })).toBeVisible()

      const layout = await experimentsAreas(page)

      expect(layout.totals.bottom).toBeLessThanOrEqual(layout.settings.top)
      expect(Math.abs(layout.effects.top - layout.settings.top)).toBeLessThanOrEqual(1)
      expect(layout.settings.right).toBeLessThanOrEqual(layout.effects.left)
      expect(layout.effects.width / layout.contentWidth).toBeGreaterThanOrEqual(0.5)
      expect(layout.chart.top).toBeLessThan(viewport.height)
    })
  }

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1536, height: 864 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 실험 설정을 내려 보는 동안 실험 효과를 문맥 막대 아래에 고정하고 화면 안에 둔다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/experiments')
      const settings = page.getByRole('region', { name: '실험 설정' })
      for (const name of ['모델 구성', '컨텍스트 조정', '캐시 사용', '배치 처리', '약정 조건']) {
        await settings.getByRole('checkbox', { name: `${name} 실험 켜기` }).check()
      }
      const effects = page.locator('[data-area="effects"]')
      await expect(effects).toHaveCSS('position', 'sticky')

      await page.evaluate(() => window.scrollTo(0, 900))
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900)

      const [bar, box] = await Promise.all([
        page.getByRole('banner', { name: '시나리오 정보' }).boundingBox(),
        effects.boundingBox(),
      ])
      const gap = (box?.y ?? Number.NaN) - ((bar?.y ?? Number.NaN) + (bar?.height ?? Number.NaN))
      // 고정 위치는 문맥 막대의 실제 높이(--bar-offset) + 24px이다. 높이를 올림하므로 24~25px이다.
      expect(gap).toBeGreaterThanOrEqual(23)
      expect(gap).toBeLessThanOrEqual(25)
      expect((box?.y ?? 0) + (box?.height ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
        viewport.height,
      )
    })
  }

  test('390×844에서 실험 설정 다음에 실험 효과를 둔다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/experiments')
    await expect(page.getByRole('region', { name: '실험 효과', exact: true })).toBeAttached()

    const layout = await experimentsAreas(page)

    expect(layout.effects.top).toBeGreaterThanOrEqual(layout.settings.bottom)
    expect(layout.settings.width).toBeCloseTo(layout.contentWidth, 0)
  })

  test('1920×1080에서 실험을 계산하지 않으면 업무별 실험 효과 표를 실험 효과 영역 폭만큼 늘리지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/experiments')
    const table = page.getByRole('table', { name: '업무별 실험 효과' })
    await expect(table).toHaveAttribute('data-compact', 'true')

    const [box, chart] = await Promise.all([
      table.boundingBox(),
      page.locator('[data-area="effects"] figure').boundingBox(),
    ])

    // 열이 2개인 표의 최소 폭은 480px이다. 금액 글자 폭을 고려해 560px까지 허용하고, 표는 차트와 같은 왼쪽 끝에 둔다.
    expect(box?.width ?? Number.NaN).toBeLessThanOrEqual(560)
    expect(box?.width ?? Number.NaN).toBeLessThan((chart?.width ?? 0) * 0.6)
    expect(box?.x ?? Number.NaN).toBeCloseTo(chart?.x ?? Number.NaN, 0)
  })

  test('390×844에서 실험 4개를 계산해도 효과 차트의 눈금 글자가 겹치지 않고, 차트와 업무별 표 설명이 화면 폭을 넘지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/experiments')
    const settings = page.getByRole('region', { name: '실험 설정' })
    const card = (name: string) => settings.getByRole('region', { name })
    for (const name of ['모델 구성', '컨텍스트 조정', '약정 조건', 'GPU 운영 조건']) {
      await settings.getByRole('checkbox', { name: `${name} 실험 켜기` }).check()
    }
    await card('모델 구성').getByLabel('하위 대안').selectOption({ index: 1 })
    await card('모델 구성').getByLabel('상위 모델 비중(%)').fill('30')
    await card('컨텍스트 조정').getByLabel('입력 토큰 감소율(%)').fill('20')
    await card('약정 조건').getByLabel('새 단가 조건').selectOption('on_demand')
    await card('GPU 운영 조건').getByLabel('목표 가동률(%)').fill('90')
    await expect(settings.getByText('계산함', { exact: true })).toHaveCount(4)
    const chart = page.getByRole('group', { name: /누적 기준으로/ })
    await expect(chart.locator('[data-row]')).toHaveCount(6)

    const metrics = await chart.evaluate((svg) => {
      const labels = [...svg.querySelectorAll('[data-axis="x"] text')].map((text) => {
        const box = text.getBoundingClientRect()
        return { left: box.left, right: box.right }
      })
      const box = svg.getBoundingClientRect()
      const root = document.documentElement
      return {
        labels: labels.sort((a, b) => a.left - b.left),
        svgLeft: box.left,
        svgRight: box.right,
        clientWidth: root.getBoundingClientRect().width,
        scrollWidth: root.scrollWidth,
      }
    })

    expect(metrics.labels.length).toBeGreaterThanOrEqual(2)
    for (let index = 1; index < metrics.labels.length; index += 1) {
      expect(metrics.labels[index]?.left ?? Number.NaN).toBeGreaterThan(
        metrics.labels[index - 1]?.right ?? Number.NaN,
      )
    }
    expect(metrics.labels[0]?.left ?? Number.NaN).toBeGreaterThanOrEqual(metrics.svgLeft)
    expect(metrics.labels.at(-1)?.right ?? Number.NaN).toBeLessThanOrEqual(metrics.svgRight)
    expect(metrics.svgRight).toBeLessThanOrEqual(metrics.clientWidth)
    expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    // 업무별 표는 가로로 스크롤할 수 있지만, 표 아래 설명 문장은 화면 폭 안에서 줄을 바꿔 전부 보여야 한다.
    const note = page.getByText(/^금액은 기간 누적이다\./)
    const noteBox = await note.boundingBox()
    expect((noteBox?.x ?? Number.NaN) + (noteBox?.width ?? Number.NaN)).toBeLessThanOrEqual(
      metrics.clientWidth,
    )
  })
})

test.describe('모델·가격 목록 화면 배치', () => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1536, height: 864 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 모델 목록과 모델 상세를 한 행에 두고, 목록을 내려 보는 동안 모델 상세를 문맥 막대 아래에 고정한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/catalog')
      const list = page.getByRole('table', { name: '모델 목록' })
      await list.getByRole('button', { name: 'Nemotron 3 Ultra' }).click()
      const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })
      await expect(detail).toHaveCSS('position', 'sticky')
      const [listBox, detailBox] = await Promise.all([list.boundingBox(), detail.boundingBox()])

      // 모델 상세는 모델 목록 오른쪽에 있고, 목록보다 좁지만 상세 표를 읽을 수 있는 폭(460px 이상)이다.
      expect(detailBox?.x ?? Number.NaN).toBeGreaterThanOrEqual(
        (listBox?.x ?? Number.NaN) + (listBox?.width ?? Number.NaN),
      )
      expect(detailBox?.width ?? Number.NaN).toBeGreaterThanOrEqual(459)
      expect(detailBox?.width ?? Number.NaN).toBeLessThanOrEqual(listBox?.width ?? Number.NaN)

      // 상세 폭이 좁으므로 공통 지표는 채널별 단가 표 아래에 둔다.
      const [pricesBox, metricsBox] = await Promise.all([
        detail.getByRole('table', { name: '채널별 단가 비교' }).boundingBox(),
        detail.getByRole('table', { name: '공통 지표' }).boundingBox(),
      ])
      expect(metricsBox?.y ?? Number.NaN).toBeGreaterThanOrEqual(
        (pricesBox?.y ?? Number.NaN) + (pricesBox?.height ?? Number.NaN),
      )

      await page.evaluate(() => window.scrollTo(0, 800))
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
      const [bar, stuck] = await Promise.all([
        page.getByRole('banner', { name: '시나리오 정보' }).boundingBox(),
        detail.boundingBox(),
      ])
      const gap = (stuck?.y ?? Number.NaN) - ((bar?.y ?? Number.NaN) + (bar?.height ?? Number.NaN))

      // 고정 위치는 문맥 막대의 실제 높이(--bar-offset) + 16px이다. 높이를 올림하므로 15~17px이다.
      expect(gap).toBeGreaterThanOrEqual(15)
      expect(gap).toBeLessThanOrEqual(17)
      expect((stuck?.y ?? 0) + (stuck?.height ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
        viewport.height,
      )
    })
  }

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 모델에 연결하지 않은 이름은 모델 목록과 모델 상세 아래의 전체 폭에 두어, 표의 모든 열을 가로 스크롤 없이 표시한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/catalog')
      const list = page.getByRole('table', { name: '모델 목록' })
      await expect(list).toBeVisible()
      const detail = page.getByRole('region', { name: 'Claude Haiku 4.5' })
      const section = page.getByRole('region', { name: '모델에 연결하지 않은 이름', exact: true })
      const names = section.getByRole('table', { name: '모델에 연결하지 않은 이름', exact: true })

      const [listBox, detailBox, sectionBox] = await Promise.all([
        list.boundingBox(),
        detail.boundingBox(),
        section.boundingBox(),
      ])
      const overflow = await names
        .locator('xpath=..')
        .evaluate((node) => node.scrollWidth - node.clientWidth)

      expect(sectionBox?.x ?? Number.NaN).toBeLessThanOrEqual(listBox?.x ?? Number.NaN)
      expect(
        (sectionBox?.x ?? Number.NaN) + (sectionBox?.width ?? Number.NaN),
      ).toBeGreaterThanOrEqual((detailBox?.x ?? Number.NaN) + (detailBox?.width ?? Number.NaN) - 1)
      expect(sectionBox?.y ?? Number.NaN).toBeGreaterThan(
        (listBox?.y ?? Number.NaN) + (listBox?.height ?? Number.NaN),
      )
      expect(overflow).toBeLessThanOrEqual(1)

      // 원본 위치 열은 공백에서만 줄을 바꾸므로, 셀 범위('Analysis!G53:H53' 등)가 두 줄로 나뉘지 않는다.
      const brokenRefs = await names.evaluate((table) => {
        const headers = Array.from(table.querySelectorAll('thead th'))
        const column = headers.findIndex((header) => header.textContent === '원본 위치')
        const broken: string[] = []
        for (const row of Array.from(table.querySelectorAll('tbody tr'))) {
          const cell = row.children[column]
          if (cell === undefined) continue
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            for (const token of (node.textContent ?? '').matchAll(/\S+/g)) {
              const range = document.createRange()
              range.setStart(node, token.index)
              range.setEnd(node, token.index + token[0].length)
              const lines = new Set(
                Array.from(range.getClientRects(), (rect) => Math.round(rect.top)),
              )
              if (lines.size > 1) broken.push(token[0])
            }
          }
        }
        return { column, broken }
      })
      expect(brokenRefs.column).toBeGreaterThanOrEqual(0)
      expect(brokenRefs.broken).toEqual([])
    })
  }

  test('2560×1440에서 모델 상세가 넓으면 채널별 단가와 공통 지표를 두 열로 나란히 표시하고, 상세 전체를 화면 안에 둔다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2560, height: 1440 })
    await openExample(page, '/catalog')
    await page
      .getByRole('table', { name: '모델 목록' })
      .getByRole('button', { name: 'Nemotron 3 Ultra' })
      .click()
    const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })
    await expect(detail).toHaveCSS('position', 'sticky')

    const [detailBox, pricesBox, metricsBox] = await Promise.all([
      detail.boundingBox(),
      detail.getByRole('table', { name: '채널별 단가 비교' }).boundingBox(),
      detail.getByRole('table', { name: '공통 지표' }).boundingBox(),
    ])

    // 공통 지표는 채널별 단가 표의 오른쪽 열에 있으므로, 단가 표는 상세 폭의 절반 이하다.
    expect(metricsBox?.x ?? Number.NaN).toBeGreaterThanOrEqual(
      (pricesBox?.x ?? Number.NaN) + (pricesBox?.width ?? Number.NaN),
    )
    expect(metricsBox?.y ?? Number.NaN).toBeLessThan(
      (pricesBox?.y ?? Number.NaN) + (pricesBox?.height ?? Number.NaN),
    )
    expect(pricesBox?.width ?? Number.NaN).toBeLessThanOrEqual((detailBox?.width ?? 0) / 2)
    expect(
      (detailBox?.y ?? 0) + (detailBox?.height ?? Number.POSITIVE_INFINITY),
    ).toBeLessThanOrEqual(1440)
  })

  test('1280×800에서 모델 상세가 모델 목록 아래의 전체 폭을 사용하면 채널별 단가와 공통 지표를 두 열로 나란히 표시한다', async ({
    page,
  }) => {
    // 결과 영역이 1,080px보다 좁아 모델 상세는 목록 아래에 오고 폭이 약 1,000px이다. 두 열 배치는 결과 영역이 아니라
    // 모델 상세 자신의 폭으로 정하므로, 한 열의 표에서 기록과 단가 사이가 지나치게 벌어지지 않는다.
    await page.setViewportSize({ width: 1280, height: 800 })
    await openExample(page, '/catalog')
    const list = page.getByRole('table', { name: '모델 목록' })
    await list.getByRole('button', { name: 'Nemotron 3 Ultra' }).click()
    const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })

    const [listBox, detailBox, pricesBox, metricsBox] = await Promise.all([
      list.boundingBox(),
      detail.boundingBox(),
      detail.getByRole('table', { name: '채널별 단가 비교' }).boundingBox(),
      detail.getByRole('table', { name: '공통 지표' }).boundingBox(),
    ])

    expect(detailBox?.y ?? Number.NaN).toBeGreaterThan(
      (listBox?.y ?? Number.NaN) + (listBox?.height ?? Number.NaN),
    )
    expect(metricsBox?.x ?? Number.NaN).toBeGreaterThanOrEqual(
      (pricesBox?.x ?? Number.NaN) + (pricesBox?.width ?? Number.NaN),
    )
    expect(pricesBox?.width ?? Number.NaN).toBeLessThanOrEqual((detailBox?.width ?? 0) / 2)
  })

  for (const viewport of [
    { width: 2880, height: 1620 },
    { width: 3840, height: 2160 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서도 모델 상세는 두 열로만 나누어, 채널별 단가와 공통 지표가 상세의 안쪽 폭을 절반씩 사용한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/catalog')
      await page
        .getByRole('table', { name: '모델 목록' })
        .getByRole('button', { name: 'Nemotron 3 Ultra' })
        .click()
      const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })
      await expect(detail).toHaveCSS('position', 'sticky')

      const [inner, pricesBox, metricsBox] = await Promise.all([
        detail.evaluate((node) => {
          const style = getComputedStyle(node)
          const paddingLeft = Number.parseFloat(style.paddingLeft)
          return {
            tracks: style.gridTemplateColumns.split(' ').length,
            left: node.getBoundingClientRect().left + node.clientLeft + paddingLeft,
            width: node.clientWidth - paddingLeft - Number.parseFloat(style.paddingRight),
          }
        }),
        detail.getByRole('table', { name: '채널별 단가 비교' }).boundingBox(),
        detail.getByRole('table', { name: '공통 지표' }).boundingBox(),
      ])

      // 열이 2개이므로 채널별 단가 표는 안쪽 폭의 절반(열 간격 24px 제외)을 사용하고, 두 번째 열인 공통 지표 표는
      // 안쪽의 오른쪽 끝까지 사용한다.
      expect(inner.tracks).toBe(2)
      expect(Math.abs((pricesBox?.x ?? Number.NaN) - inner.left)).toBeLessThanOrEqual(1)
      expect(pricesBox?.width ?? Number.NaN).toBeGreaterThanOrEqual((inner.width - 24) / 2 - 1)
      expect(
        (metricsBox?.x ?? Number.NaN) + (metricsBox?.width ?? Number.NaN),
      ).toBeGreaterThanOrEqual(inner.left + inner.width - 1)
    })
  }

  test('390×844에서 모델 목록, 모델 상세, 연결하지 않은 이름의 순서로 두고, 목록 표는 표 영역 안에서만 가로로 스크롤한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/catalog')
    const list = page.getByRole('table', { name: '모델 목록' })
    await list.getByRole('button', { name: 'Nemotron 3 Ultra' }).click()
    const detail = page.getByRole('region', { name: 'Nemotron 3 Ultra' })
    await expect(detail).toBeVisible()

    const metrics = await page.evaluate(() => {
      const root = document.documentElement
      return { scrollWidth: root.scrollWidth, clientWidth: root.getBoundingClientRect().width }
    })
    const [listBox, detailBox, sectionBox] = await Promise.all([
      list.boundingBox(),
      detail.boundingBox(),
      page.getByRole('region', { name: '모델에 연결하지 않은 이름', exact: true }).boundingBox(),
    ])

    expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    expect(detailBox?.y ?? Number.NaN).toBeGreaterThan(listBox?.y ?? Number.NaN)
    expect(sectionBox?.y ?? Number.NaN).toBeGreaterThan(detailBox?.y ?? Number.NaN)
    await expect(detail).not.toHaveCSS('position', 'sticky')
  })
})

test.describe('시나리오 저장·불러오기 배치', () => {
  test('1920×1080에서 저장·불러오기 버튼을 추가해도 문맥 막대는 한 줄이다', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect(bar.getByRole('button', { name: '브라우저 저장·불러오기' })).toBeVisible()
    await expect(bar).not.toContainText('계산하는 중')
    await expect(bar).not.toContainText('확인하는 중')

    const height = await bar.evaluate((node) => node.getBoundingClientRect().height)

    // 기준 안내판은 이름표 아래에 값을 두므로, 한 줄 막대의 높이는 약 69px이다. 줄이 바뀌면 100px을 넘는다.
    expect(height).toBeLessThanOrEqual(70)
  })

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 저장·불러오기 창을 화면 오른쪽에 열고, 가로 넘침 없이 이름 칸과 목록 제목을 첫 화면에 표시한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('button', { name: '브라우저 저장·불러오기' }).click()
      const dialog = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
      await expect(dialog.getByText('저장한 시나리오가 없다.')).toBeVisible()

      const metrics = await dialog.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const root = document.documentElement
        return {
          right: box.right,
          width: box.width,
          top: box.top,
          height: box.height,
          clientWidth: root.getBoundingClientRect().width,
          clientHeight: root.clientHeight,
          scrollWidth: root.scrollWidth,
          drawerScrollWidth: node.scrollWidth,
          drawerClientWidth: node.clientWidth,
        }
      })

      expect(metrics.right).toBeCloseTo(metrics.clientWidth, 0)
      expect(metrics.width).toBeCloseTo(Math.min(560, metrics.clientWidth), 0)
      expect(metrics.top).toBe(0)
      expect(metrics.height).toBeCloseTo(metrics.clientHeight, 0)
      expect(metrics.scrollWidth).toBe(metrics.clientWidth)
      expect(metrics.drawerScrollWidth).toBe(metrics.drawerClientWidth)
      await expect(dialog.getByRole('textbox', { name: '시나리오 이름' })).toBeInViewport()
      await expect(dialog.getByRole('heading', { name: '저장한 시나리오' })).toBeInViewport()
    })
  }

  test('1920×1080에서 저장한 시나리오를 불러와 작업 알림을 표시해도 문맥 막대는 한 줄이고, 알림은 막대 아래에 겹쳐 표시한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await openExample(page, '/')
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect(bar).not.toContainText('계산하는 중')

    await saveAndLoad(page, '검토안')

    const status = bar.getByRole('status', { name: '작업 상태' })
    await expect(status).toHaveText("'검토안' 시나리오를 불러왔다.")
    const [barBox, statusBox] = await Promise.all([bar.boundingBox(), status.boundingBox()])
    // 기준 안내판은 이름표 아래에 값을 두므로, 한 줄 막대의 높이는 약 69px이다. 줄이 바뀌면 100px을 넘는다.
    expect(barBox?.height ?? Number.NaN).toBeLessThanOrEqual(70)
    expect(statusBox?.y ?? Number.NaN).toBeGreaterThanOrEqual(
      (barBox?.y ?? Number.NaN) + (barBox?.height ?? Number.NaN),
    )
  })

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1366, height: 768 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 공유 링크를 만들고 시나리오를 불러온 뒤에도 실험 효과를 문맥 막대 아래에 고정한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/experiments')
      const bar = page.getByRole('banner', { name: '시나리오 정보' })
      await bar.getByRole('button', { name: '공유 링크 만들기' }).click()
      await expect(bar.getByRole('status', { name: '작업 상태' })).not.toBeEmpty()
      await page.keyboard.press('Escape')
      await saveAndLoad(page, '실험 검토안')
      await expect(bar.getByRole('status', { name: '작업 상태' })).toHaveText(
        "'실험 검토안' 시나리오를 불러왔다.",
      )

      const gap = await stickyEffectsGap(page)

      // 고정 위치는 막대의 실제 높이 + 24px이다. 높이를 올림하므로 23~25px이다.
      expect(gap).toBeGreaterThanOrEqual(23)
      expect(gap).toBeLessThanOrEqual(25)
    })
  }

  test('1440×900에서 문맥 막대가 높아지면 실험 효과의 고정 위치도 막대의 실제 높이를 따른다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openExample(page, '/experiments')
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect(bar).not.toContainText('계산하는 중')
    // 예를 들어 브라우저 확대나 긴 기준정보 이름으로 막대가 여러 줄이 된 경우를 막대의 아래 여백으로 재현한다.
    await bar.evaluate((node) => {
      node.style.paddingBottom = '48px'
    })
    await expect
      .poll(() => bar.evaluate((node) => node.getBoundingClientRect().height))
      .toBeGreaterThan(100)

    const gap = await stickyEffectsGap(page)

    expect(gap).toBeGreaterThanOrEqual(23)
    expect(gap).toBeLessThanOrEqual(25)
  })

  test('390×844에서 공백 없는 100자 이름으로 저장, 같은 이름 안내, 삭제 확인, 불러오기를 해도 가로 넘침이 없다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/')
    const name = 'A'.repeat(100)
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    const dialog = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
    const overflow = () =>
      dialog.evaluate((node) => ({
        drawer: node.scrollWidth - node.clientWidth,
        page:
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      }))
    await bar.getByRole('button', { name: '브라우저 저장·불러오기' }).click()
    await dialog.getByRole('textbox', { name: '시나리오 이름' }).fill(name)
    await dialog.getByRole('button', { name: '저장', exact: true }).click()
    await expect(dialog.getByText(`'${name}' 시나리오를 저장했다.`)).toBeVisible()
    expect(await overflow()).toEqual({ drawer: 0, page: 0 })

    // 창을 다시 열면 이름 칸에 마지막으로 저장한 이름을 채우므로, 저장하면 같은 이름 안내를 표시한다.
    await dialog.getByRole('button', { name: '닫기' }).click()
    await bar.getByRole('button', { name: '브라우저 저장·불러오기' }).click()
    await dialog.getByRole('button', { name: '저장', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('이름의 시나리오가 이미 있다.')
    expect(await overflow()).toEqual({ drawer: 0, page: 0 })
    await dialog.getByRole('button', { name: '취소' }).click()

    const entry = dialog.getByRole('listitem').filter({ hasText: name })
    await entry.getByRole('button', { name: '삭제' }).click()
    await expect(entry.getByRole('alert')).toContainText('시나리오를 삭제한다.')
    expect(await overflow()).toEqual({ drawer: 0, page: 0 })
    await entry.getByRole('button', { name: '취소' }).click()

    await entry.getByRole('button', { name: '불러오기' }).click()
    await expect(dialog).toBeHidden()
    const status = bar.getByRole('status', { name: '작업 상태' })
    await expect(status).toHaveText(`'${name}' 시나리오를 불러왔다.`)
    const metrics = await status.evaluate((node) => ({
      right: node.getBoundingClientRect().right,
      clientWidth: document.documentElement.getBoundingClientRect().width,
      scrollWidth: document.documentElement.scrollWidth,
    }))
    expect(metrics.right).toBeLessThanOrEqual(metrics.clientWidth)
    expect(metrics.scrollWidth).toBe(metrics.clientWidth)
    // 좁은 화면의 막대는 고정하지 않지만 알림의 위치 기준이므로, 알림은 막대 아래 끝에서 약 8px 아래에 표시한다.
    // 막대의 아래 테두리(1px) 때문에 측정한 간격은 7px이다. 따라서 글꼴이나 배율에 따른 소수점 이하의 배치 반올림을
    // 허용하도록 범위를 6.5~9px로 둔다.
    const [barBox, statusBox] = await Promise.all([bar.boundingBox(), status.boundingBox()])
    const gap =
      (statusBox?.y ?? Number.NaN) - ((barBox?.y ?? Number.NaN) + (barBox?.height ?? Number.NaN))
    expect(gap).toBeGreaterThanOrEqual(6.5)
    expect(gap).toBeLessThanOrEqual(9)
  })

  test('1024×768에서 작업 알림을 표시한 동안에도 알림 묶음의 빈 영역 아래에 있는 버튼을 누를 수 있다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await openExample(page, '/')
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await expect(bar).not.toContainText('계산하는 중')
    await bar.getByRole('button', { name: '공유 링크 만들기' }).click()
    await page.keyboard.press('Escape')
    const status = bar.getByRole('status', { name: '작업 상태' })
    await expect(status).not.toBeEmpty()
    const help = page.getByRole('button', { name: '화면 설명' })
    const [overlay, helpBox] = await Promise.all([
      status.evaluate((node) => {
        const rect = node.parentElement?.getBoundingClientRect()
        return {
          left: rect?.left ?? Number.NaN,
          right: rect?.right ?? Number.NaN,
          top: rect?.top ?? Number.NaN,
          bottom: rect?.bottom ?? Number.NaN,
        }
      }),
      help.boundingBox(),
    ])
    const button = helpBox ?? { x: Number.NaN, y: Number.NaN, width: 0, height: 0 }
    const left = Math.max(button.x, overlay.left)
    const right = Math.min(button.x + button.width, overlay.right)
    const top = Math.max(button.y, overlay.top)
    const bottom = Math.min(button.y + button.height, overlay.bottom)
    // 버튼의 일부가 알림 묶음 안, 오른쪽에 붙은 짧은 알림의 왼쪽 빈 영역 아래에 있다.
    expect(right - left).toBeGreaterThan(4)
    expect(bottom - top).toBeGreaterThan(4)

    // 알림은 8초 뒤 지워지며 묶음이 줄어드므로, 알림이 있는 동안 누를 수 있는지 확인하도록 누름 대기 시간을 줄인다.
    await help.click({
      position: { x: (left + right) / 2 - button.x, y: (top + bottom) / 2 - button.y },
      timeout: 2000,
    })

    await expect(help).toHaveAttribute('aria-expanded', 'true')
    await expect(status).not.toBeEmpty()
  })
})

test.describe('조합 화면 합계 패널 고정', () => {
  // 합계 패널은 1780px 이상에서 고정한다. 2560×1440은 조합 화면 전체가 한 화면에 들어가 내려 볼 수 없으므로 제외한다.
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1800, height: 1000 },
  ]) {
    test(`${viewport.width}×${viewport.height}에서 조합 표를 내려 보는 동안 선택 조합 합계를 문맥 막대 아래에 고정한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      await expect(page.getByTestId('selected-total')).toBeVisible()
      const summary = page.locator('[data-area="mix-summary"]')
      await expect(summary).toHaveCSS('position', 'sticky')

      // 합계 패널이 열의 끝에 닿기 전 위치까지 내린다. 열의 끝에 닿으면 고정 영역도 함께 올라가는 것이 정상이다.
      await page.evaluate(() => window.scrollTo(0, 600))
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
      const [bar, box] = await Promise.all([
        page.getByRole('banner', { name: '시나리오 정보' }).boundingBox(),
        summary.boundingBox(),
      ])
      const gap = (box?.y ?? Number.NaN) - ((bar?.y ?? Number.NaN) + (bar?.height ?? Number.NaN))

      // 고정 위치는 문맥 막대의 실제 높이(--bar-offset) + 16px이다. 높이를 올림하므로 15~17px이다.
      expect(gap).toBeGreaterThanOrEqual(15)
      expect(gap).toBeLessThanOrEqual(17)
      expect((box?.y ?? 0) + (box?.height ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
        viewport.height,
      )
    })
  }
})

/** 저장·불러오기 창에서 현재 시나리오를 이름을 붙여 저장한 뒤 같은 항목을 불러온다. */
async function saveAndLoad(page: Page, name: string) {
  const bar = page.getByRole('banner', { name: '시나리오 정보' })
  const dialog = page.getByRole('dialog', { name: '시나리오 저장·불러오기' })
  await bar.getByRole('button', { name: '브라우저 저장·불러오기' }).click()
  await dialog.getByRole('textbox', { name: '시나리오 이름' }).fill(name)
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await expect(dialog.getByText(`'${name}' 시나리오를 저장했다.`)).toBeVisible()
  await dialog
    .getByRole('listitem')
    .filter({ hasText: name })
    .getByRole('button', { name: '불러오기' })
    .click()
  await expect(dialog).toBeHidden()
}

/**
 * 실험 5개를 켜고 실험 설정을 내려 본 뒤, 문맥 막대 아래 끝과 고정된 실험 효과 영역 위 끝의 간격을 잰다. 음수이면
 * 실험 효과 영역이 막대에 가려진다.
 */
async function stickyEffectsGap(page: Page): Promise<number> {
  const settings = page.getByRole('region', { name: '실험 설정' })
  for (const name of ['모델 구성', '컨텍스트 조정', '캐시 사용', '배치 처리', '약정 조건']) {
    await settings.getByRole('checkbox', { name: `${name} 실험 켜기` }).check()
  }
  const effects = page.locator('[data-area="effects"]')
  await expect(effects).toHaveCSS('position', 'sticky')
  await page.evaluate(() => window.scrollTo(0, 900))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  const [bar, box] = await Promise.all([
    page.getByRole('banner', { name: '시나리오 정보' }).boundingBox(),
    effects.boundingBox(),
  ])
  return (box?.y ?? Number.NaN) - ((bar?.y ?? Number.NaN) + (bar?.height ?? Number.NaN))
}

test.describe('가로 스크롤 영역의 키보드 초점', () => {
  for (const target of [
    { path: '/report', ready: '비용 검토 보고서', region: '기간별 비용 표', table: '기간별 비용' },
  ]) {
    test(`390×844 ${target.path}: 넘치는 표 영역은 초점을 받아 방향키로 스크롤하고, 1920×1080에서 넘치지 않으면 초점이 벗어난 뒤 초점 순서에서 빠진다`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await openExample(page, target.path)
      await expect(page.getByRole('heading', { level: 1, name: target.ready })).toBeVisible()
      const region = page.getByRole('region', { name: target.region })
      await expect(region).toHaveAttribute('tabindex', '0')

      await region.focus()
      await page.keyboard.press('ArrowRight')

      await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)

      await page.setViewportSize({ width: 1920, height: 1080 })

      // 초점이 있는 동안에는 영역을 유지해 초점이 문서 본문으로 이동하지 않는다.
      await expect(page.getByRole('table', { name: target.table })).toBeVisible()
      await expect(region).toBeFocused()

      await page.keyboard.press('Tab')

      await expect(page.getByRole('region', { name: target.region })).toHaveCount(0)
    })
  }

  test('390×844에서 넘치던 표 영역에 초점이 없으면, 1920×1080으로 넓히자마자 영역 폭의 변화로 초점 순서에서 뺀다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/report')
    await expect(page.getByRole('heading', { level: 1, name: '비용 검토 보고서' })).toBeVisible()
    await expect(page.getByRole('region', { name: '기간별 비용 표' })).toHaveAttribute(
      'tabindex',
      '0',
    )

    await page.setViewportSize({ width: 1920, height: 1080 })

    // 초점을 옮기지 않으므로, 영역 폭의 변화를 감지해 다시 확인해야 영역에서 빠진다.
    await expect(page.getByRole('table', { name: '기간별 비용' })).toBeVisible()
    await expect(page.getByRole('region', { name: '기간별 비용 표' })).toHaveCount(0)
  })

  test('390×844 /: 요약 화면의 기간별 예상 비용 표와 확인이 필요한 가정 표는 이름표가 있는 목록으로 바꿔, 가로로 넘치지 않고 스크롤 영역을 추가하지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/')
    await expect(page.getByRole('heading', { level: 1, name: '의사결정 요약' })).toBeVisible()

    for (const name of ['기간별 예상 비용', '확인이 필요한 가정']) {
      const table = page.getByRole('table', { name })
      await expect(table).toBeAttached()
      expect(await table.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await expect(page.getByRole('region', { name: `${name} 표` })).toHaveCount(0)
    }
  })

  test('390×844 /crossover: 차트를 표 보기로 바꾸면 넘치는 영역을 표 영역 이름으로 초점 순서에 추가한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/crossover')
    await expect(page.getByRole('heading', { name: '사용량별 전환 지점' })).toBeVisible()
    const chart = page.getByRole('region', { name: '월 토큰 사용량에 따른 대안별 월 비용 차트' })
    await expect(chart).toHaveCount(0)

    await page
      .getByRole('group', { name: '차트 보기 방식' })
      .getByRole('button', { name: '표', exact: true })
      .click()

    const region = page.getByRole('region', { name: '월 토큰 사용량에 따른 대안별 월 비용 표' })
    await expect(region).toHaveAttribute('tabindex', '0')
    await region.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  })

  test('390×844 /catalog: 넘치는 부분에 초점을 받을 요소가 없는 표를 초점 순서에 추가하므로, 첫 열에만 모델 버튼이 있는 모델 목록 표도 추가한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openExample(page, '/catalog')
    await expect(page.getByRole('table', { name: '모델 목록' })).toBeVisible()
    await expect(
      page.getByRole('region', { name: '모델에 연결하지 않은 이름 표' }),
    ).toHaveAttribute('tabindex', '0')

    // 모델 버튼은 첫 열에만 있으므로, 버튼으로 초점을 옮겨도 오른쪽 열이 보이지 않는다.
    const list = page.getByRole('region', { name: '모델 목록 표' })
    await expect(list).toHaveAttribute('tabindex', '0')
    await list.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => list.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  })

  // 1240×800은 마지막 입력 칸이 처음 보이는 폭의 경계를 넘어 일부만 보이므로, 입력 칸으로 초점을 옮기면 입력 칸이
  // 보이는 만큼만 스크롤하고 오른쪽의 월 토큰 수요 열은 보이지 않는다. 반면 1366×768은 입력 칸이 모두 처음 보이는 폭
  // 안에 있다.
  for (const viewport of [
    { width: 1240, height: 800 },
    { width: 1366, height: 768 },
  ]) {
    test(`${viewport.width}×${viewport.height} /mix: 입력 칸 오른쪽에 계산 열이 있는 조건 표는 입력 칸으로 초점을 옮겨도 계산 열이 보이지 않으므로, 초점을 받아 방향키로 끝까지 스크롤한다`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await openExample(page, '/mix')
      const region = page.getByRole('region', { name: '업무 조건과 수요 가정 표' })
      await expect(region).toHaveAttribute('tabindex', '0')

      await region.focus()
      await waitForScrollEnd(page)
      // 방향키 1번에 약 40px 스크롤하므로, 넘치는 폭을 모두 지나도록 여러 번 누른다.
      for (let press = 0; press < 6; press += 1) {
        await page.keyboard.press('ArrowRight')
      }

      // 오른쪽 끝의 월 토큰 수요 열까지 보이도록 최대 위치까지 스크롤한다.
      await expect
        .poll(() =>
          region.evaluate((node) => node.scrollWidth - node.clientWidth - node.scrollLeft),
        )
        .toBeLessThanOrEqual(1)
    })
  }

  test('390×844 /report, /experiments: 행마다 첫 열에만 근거 보기 버튼이 있는 표는 넘치면 초점을 받아 방향키로 스크롤한다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const scrolls = async (name: string) => {
      const region = page.getByRole('region', { name, exact: true })
      await expect(region).toHaveAttribute('tabindex', '0')
      await region.focus()
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
    }

    await openExample(page, '/report')
    await expect(page.getByRole('heading', { level: 1, name: '비용 검토 보고서' })).toBeVisible()
    await scrolls('업무별 선택 표')

    await openExample(page, '/experiments')
    await expect(page.getByRole('heading', { level: 1, name: '비용 절감 실험' })).toBeVisible()
    const settings = page.getByRole('region', { name: '실험 설정' })
    await settings.getByRole('checkbox', { name: '약정 조건 실험 켜기' }).check()
    const commitment = settings.getByRole('region', { name: '약정 조건' })
    await commitment.getByLabel('새 단가 조건').selectOption('on_demand')
    await expect(commitment.getByText('계산함')).toBeVisible()
    await scrolls('업무별 실험 효과 표')

    await page
      .getByRole('region', { name: '실험 효과', exact: true })
      .getByRole('button', { name: '표', exact: true })
      .click()
    await scrolls('실험별 비용 절감액 표')
  })
})

/**
 * 페이지의 세로 스크롤 위치가 100ms 동안 바뀌지 않을 때까지 기다린다. 영역에 초점을 옮긴 직후 누른 방향키가 늦게
 * 반영되는 경우를 관찰했으므로(예를 들어 약 0.8초 뒤 한 번에 반영), 초점 이동에 따른 페이지 스크롤이 끝난 뒤 방향키를
 * 누른다. 페이지가 스크롤하지 않으면 약 100ms 뒤에 끝난다.
 */
async function waitForScrollEnd(page: Page) {
  let previous = Number.NaN
  await expect
    .poll(
      async () => {
        const current = await page.evaluate(() => window.scrollY)
        const settled = current === previous
        previous = current
        return settled
      },
      { intervals: [100] },
    )
    .toBe(true)
}

test.describe('기본 접근성과 오류 화면', () => {
  test('첫 Tab 초점은 본문으로 이동 링크이고, 링크를 누르면 다음 Tab에서 본문 첫 버튼에 도달한다', async ({
    page,
  }) => {
    await openExample(page, '/', false)
    await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()

    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: '본문으로 이동' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')

    const focusedInMain = await page.evaluate(
      () => document.activeElement?.closest('main') !== null,
    )
    expect(focusedInMain).toBe(true)
  })

  test('없는 경로는 한국어 안내와 의사결정 요약 이동 링크를 표시한다', async ({ page }) => {
    const response = await openExample(page, '/no-such-screen')

    expect(response?.status()).toBe(404)
    await expect(
      page.getByRole('heading', { level: 1, name: '요청한 화면을 찾을 수 없다' }),
    ).toBeVisible()
    await page.getByRole('link', { name: '의사결정 요약으로 이동' }).click()
    await expect(page).toHaveURL((url) => url.pathname === '/')
  })
})
