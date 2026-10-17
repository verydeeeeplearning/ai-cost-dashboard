import { test, expect } from '@playwright/test'
import { uiuxHostileFixture } from '../../support/uiux-hostile-fixture'
import { decisionWaterfallChart } from '@/application/enterprise/mappers/decision-analysis-chart'

test.use({ hasTouch: true })
const amount = (value: string) => {
  const [whole, fraction] = value.split('.')
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`
}

for (const width of [320, 390]) {
  test(`J09 ${width}px 원래 그래프의 겹침·표 touch·키보드·큰 원값을 표시 stub으로 확인합니다`, async ({
    page,
    request,
  }, testInfo) => {
    const bootstrapResponse = await request.get('/__fixture/bootstrap')
    expect(bootstrapResponse.status()).toBe(200)
    const bootstrap = await bootstrapResponse.json()
    expect(bootstrap.syntheticAuth).toBe(true)
    expect(bootstrap.customerIntegration).toBe(false)
    const fixture = await uiuxHostileFixture(undefined, bootstrap.scope)
    const { caseId, evaluationRunId, organizationId, dataMode } = fixture.workspace.context
    expect(dataMode).toBe('demo')
    expect(fixture.status.context).toEqual({ organizationId, dataMode, caseId, evaluationRunId })
    for (const job of fixture.jobs) {
      expect(job.organizationId).toBe(organizationId)
      expect(job.dataMode).toBe(dataMode)
      expect(job.input.caseId).toBe(caseId)
      expect(job.input.evaluationRunId).toBe(evaluationRunId)
      expect(job.input.evaluationFingerprint).toBe(fixture.workspace.basis.fingerprint)
    }
    const base = `/api/organizations/${organizationId}/enterprise`
    const viewPath = `${base}/views/decision-cases/${caseId}`
    const viewQuery = new URLSearchParams({ dataMode: 'demo', evaluationRunId })
    const reads: string[] = []
    const writes: string[] = []
    page.on('request', (incoming) => {
      if (incoming.method() !== 'GET') writes.push(new URL(incoming.url()).pathname)
    })
    await page.route(
      (url) => url.pathname === viewPath,
      async (route) => {
        expect(route.request().method()).toBe('GET')
        expect(new URL(route.request().url()).searchParams.get('evaluationRunId')).toBe(
          evaluationRunId,
        )
        reads.push('workflow-workspace-display-stub')
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fixture.workspace),
        })
      },
    )
    await page.route(
      (url) => url.pathname === `${base}/decision-cases/${caseId}`,
      async (route) => {
        expect(route.request().method()).toBe('GET')
        expect(new URL(route.request().url()).searchParams.get('dataMode')).toBe(dataMode)
        reads.push('record-case-display-stub')
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fixture.workspace.decisionCase),
        })
      },
    )
    for (const [path, value] of [
      ['review-requests', fixture.reviewRequests],
      ['analysis-models', fixture.laborOptions],
      ['model-costs', fixture.modelCosts],
    ] as const) {
      await page.route(
        (url) => url.pathname === `${base}/decision-cases/${caseId}/${path}`,
        async (route) => {
          expect(route.request().method()).toBe('GET')
          reads.push(`${path}-display-stub`)
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(value),
          })
        },
      )
    }
    await page.route(
      (url) => url.pathname === `${base}/decision-cases/${caseId}/analysis-jobs`,
      async (route) => {
        expect(route.request().method()).toBe('GET')
        expect(new URL(route.request().url()).searchParams.get('evaluationRunId')).toBe(
          evaluationRunId,
        )
        reads.push('status')
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fixture.status),
        })
      },
    )
    for (const job of fixture.jobs) {
      await page.route(
        (url) => url.pathname === `${base}/analysis-jobs/${job.jobId}`,
        async (route) => {
          expect(route.request().method()).toBe('GET')
          reads.push(job.jobId)
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(job),
          })
        },
      )
    }
    await page.setViewportSize({ width, height: 844 })
    await page.goto(`/enterprise/${organizationId}/decision-cases/${caseId}/workspace?${viewQuery}`)
    await page.locator('summary').filter({ hasText: '비용 변화·선택이 바뀌는 조건' }).click()
    const figure = page.getByRole('group', { name: '수요별 전환 조건 표시 방식', exact: true })
    await expect(figure).toBeVisible()
    const svg = page.getByRole('group', { name: '수요별 고정 비용 곡선', exact: true })
    await expect(svg).toBeVisible()
    const dots = svg.locator('g[role="button"][data-value="100000"]')
    const geometry = await dots.evaluateAll((elements) =>
      elements.map((element) => {
        const circle = element.querySelector('circle')!
        const rect = element.getBoundingClientRect()
        return {
          name: element.getAttribute('aria-label'),
          cx: Number(circle.getAttribute('cx')),
          cy: Number(circle.getAttribute('cy')),
          width: rect.width,
          height: rect.height,
        }
      }),
    )
    expect(geometry).toHaveLength(3)
    expect(geometry[0]!.cx).toBe(geometry[1]!.cx)
    expect(geometry[0]!.cy).toBe(geometry[1]!.cy)
    expect(Math.abs(geometry[2]!.cy - geometry[0]!.cy)).toBeLessThan(1)
    await figure.getByRole('button', { name: '표로 보기', exact: true }).tap()
    const table = page.getByRole('table', { name: '수요별 고정 비용 표', exact: true })
    const point = fixture.sensitivity.result.points.find(
      (candidate) => candidate.value === '100000' && candidate.kind === 'scenario',
    )
    expect(point).toBeDefined()
    const measurements: { name: string; width: number; height: number }[] = []
    for (const index of [0, 1]) {
      const name = fixture.names[index]!
      const row = table
        .getByRole('row')
        .filter({ has: page.getByRole('cell', { name: `대안 ${name}`, exact: true }) })
        .filter({ has: page.getByRole('rowheader', { name: '수요 100,000', exact: true }) })
      await expect(row).toHaveCount(1)
      const nameCell = row.getByRole('cell', { name: `대안 ${name}`, exact: true })
      await expect(nameCell).toBeVisible()
      await expect(nameCell).toHaveText(name)
      const button = row.getByRole('button', { name: '근거 보기', exact: true })
      await button.scrollIntoViewIfNeeded()
      const box = await button.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
      measurements.push({ name, width: box!.width, height: box!.height })
      await button.tap()
      const drawer = page.getByRole('dialog', { name: `${name} · 수요 100,000 근거`, exact: true })
      await expect(drawer).toBeVisible()
      await expect(
        drawer.getByText(fixture.sensitivity.fingerprint, { exact: true }),
      ).toBeAttached()
      await expect(drawer.getByText(point!.inputManifestHash, { exact: true })).toBeAttached()
      const cost = point!.alternatives.find(
        (alternative) => alternative.id === fixture.ids[index],
      )!.cost
      expect(cost.status).toBe('calculated')
      if (cost.status !== 'calculated') throw new Error('겹침 대안 원값이 계산되지 않았습니다.')
      await expect(drawer).toContainText(`${amount(cost.value.amount)} ${cost.value.currency}`)
      await drawer.getByRole('button', { name: '닫기', exact: true }).click()
      await expect(button).toBeFocused()
    }
    await figure.getByRole('button', { name: '그래프로 보기', exact: true }).click()
    for (const [index, key] of [
      [0, 'Enter'],
      [1, 'Space'],
    ] as const) {
      const name = fixture.names[index]!
      const dot = svg.getByRole('button', { name: `${name} 수요 100,000 비용 근거`, exact: true })
      await dot.scrollIntoViewIfNeeded()
      await dot.focus()
      await expect(dot).toHaveAttribute('aria-describedby', /.+/)
      await dot.press(key)
      const drawer = page.getByRole('dialog', { name: `${name} · 수요 100,000 근거`, exact: true })
      await expect(drawer).toBeVisible()
      await expect(drawer.getByText(point!.inputManifestHash, { exact: true })).toBeAttached()
      await drawer.press('Escape')
      await expect(dot).toBeFocused()
    }
    await figure.getByRole('button', { name: '표로 보기', exact: true }).click()
    const unknown = table
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: `대안 ${fixture.names[2]}`, exact: true }) })
      .filter({ has: page.getByRole('rowheader', { name: '수요 200,000', exact: true }) })
    await expect(unknown).toHaveCount(1)
    await expect(unknown).toContainText('미확인')
    const trendGroup = page.getByRole('group', { name: '비용 추이 표시 방식', exact: true })
    await trendGroup.getByRole('button', { name: '표로 보기', exact: true }).click()
    const trend = page.getByRole('table', { name: '비용 추이 표', exact: true })
    await expect(trend).toContainText('9,007,199,254,740,993.125 KRW')
    await expect(
      trend
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: '구분 예산', exact: true }) }),
    ).toContainText('0 KRW')
    await expect(
      trend
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: '구분 전망', exact: true }) }),
    ).toContainText('미확인')
    await page
      .getByRole('group', { name: '비용 변화 요인 표시 방식', exact: true })
      .getByRole('button', { name: '표로 보기', exact: true })
      .click()
    const waterfall = page.getByRole('table', { name: '비용 변화 요인 표', exact: true })
    const negative = decisionWaterfallChart(fixture.costGraphs).rows.filter(
      (row) => row.cost.status === 'calculated' && row.cost.value.amount.startsWith('-'),
    )
    expect(negative.length).toBeGreaterThan(0)
    for (const row of negative) {
      if (row.cost.status !== 'calculated') throw new Error('음수 원값의 상태가 바뀌었습니다.')
      await expect(waterfall).toContainText(
        `${amount(row.cost.value.amount)} ${row.cost.value.currency}`,
      )
    }
    const overflow = await page.evaluate(() => ({
      viewport: innerWidth,
      documentWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      tables: Array.from(document.querySelectorAll('[role="region"]'))
        .filter((region) => region.querySelector('table'))
        .map((region) => ({
          label: region.getAttribute('aria-label'),
          width: region.clientWidth,
          scrollWidth: region.scrollWidth,
          overflowX: getComputedStyle(region).overflowX,
          tabIndex: (region as HTMLElement).tabIndex,
        })),
    }))
    expect(overflow.viewport).toBe(width)
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.documentWidth + 1)
    expect(overflow.tables.length).toBeGreaterThan(0)
    for (const region of overflow.tables) {
      expect(region.width).toBeGreaterThan(0)
      // 모바일 행 카드로 모두 읽을 수 있거나, 실제로 넘치는 표에 지역 스크롤이 있어야 합니다.
      if (region.scrollWidth > region.width + 1) {
        expect(['auto', 'scroll']).toContain(region.overflowX)
        expect(region.tabIndex).toBeGreaterThanOrEqual(0)
      }
    }
    expect(reads).toContain('status')
    expect(reads).toContain('workflow-workspace-display-stub')
    expect(reads).toContain('record-case-display-stub')
    for (const job of fixture.jobs) expect(reads).toContain(job.jobId)
    expect(writes).toEqual([])
    await page.screenshot({ path: testInfo.outputPath(`hostile-${width}.png`), fullPage: true })
    await testInfo.attach('display-boundary-proof', {
      body: JSON.stringify({
        ...fixture.provenance,
        width,
        geometry,
        measurements,
        overflow,
        reads,
        fingerprint: fixture.sensitivity.fingerprint,
        pointHash: point!.inputManifestHash,
      }),
      contentType: 'application/json',
    })
  })
}
