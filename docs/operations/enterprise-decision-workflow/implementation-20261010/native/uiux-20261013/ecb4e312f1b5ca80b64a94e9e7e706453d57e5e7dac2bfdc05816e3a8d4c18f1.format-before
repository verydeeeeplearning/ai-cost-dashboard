import { test, expect } from '@playwright/test'
import type { DecisionPortfolioView } from '@/application/enterprise/dtos/decision-portfolio'
import type { PortfolioChoiceDisplay } from '@/application/enterprise/dtos/portfolio-choice-display'
import type { DecisionEvaluationOptionsDto } from '@/application/enterprise/dtos/decision-evaluation-options'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'

const prefix = '2026년도아시아고객상담품질검토야간운영전환비용분석공동운영인수조건확인최종검토자료'
const longName = (suffix: string) => `${prefix.repeat(3).slice(0, 100 - suffix.length)}${suffix}`
const caseNames = [longName('안건서울센터'), longName('안건싱가포르센터')]
const alternativeNames = [longName('대안서울센터'), longName('대안싱가포르센터')]
const evaluationNames = [longName('평가서울센터'), longName('평가싱가포르센터')]

test('UXA035 실제 서로 다른 두 고정 개정의 이름·기간·후보 참조를 혼합하지 않습니다', async ({
  page,
  request,
}, testInfo) => {
  const bootstrapResponse = await request.get('/__fixture/bootstrap')
  expect(bootstrapResponse.status()).toBe(200)
  const fixture = await bootstrapResponse.json()
  expect(fixture.customerIntegration).toBe(false)
  const pair = fixture.distinctPortfolioPair
  expect(pair).toBeDefined()
  expect(pair.first.evaluationId).not.toBe(pair.second.evaluationId)
  expect(pair.first.fingerprint).not.toBe(pair.second.fingerprint)
  expect(pair.first.revisionId).not.toBe(pair.second.revisionId)
  expect(pair.first.portfolioName).not.toBe(pair.second.portfolioName)
  // 두 기간은 실제 같은 원 기간이며 표시 차이를 주입하지 않습니다.
  expect(pair.first.period).toEqual(pair.second.period)
  const before = await (await request.get('/__fixture/witness')).json()
  const params = new URLSearchParams({
    dataMode: 'demo',
    evaluationId: pair.first.evaluationId,
    fingerprint: pair.first.fingerprint,
    comparisonEvaluationId: pair.second.evaluationId,
    comparisonFingerprint: pair.second.fingerprint,
  })
  const endpoint = `/api/organizations/${fixture.scope.organizationId}/enterprise/views/portfolios/${pair.portfolioId}`
  const expectedResponse = await request.get(`${endpoint}?${params}`, {
    headers: { Authorization: 'Bearer synthetic-session' },
  })
  expect(expectedResponse.status()).toBe(200)
  expect(expectedResponse.headers()['cache-control']).toContain('no-store')
  const expected: DecisionPortfolioView = await expectedResponse.json()
  if (!expected.evaluation || !expected.comparison)
    throw new Error('두 실제 고정 평가가 함께 반환되어야 합니다.')
  const first = expected.evaluation
  const second = expected.comparison.evaluation
  expect(first.document.fingerprint).not.toBe(second.document.fingerprint)
  expect(first.portfolioRevisionId).not.toBe(second.portfolioRevisionId)
  expect(first.display.portfolioName).not.toBe(second.display.portfolioName)
  expect(first.choices.map((choice) => choice.caseRevisionId)).not.toEqual(
    second.choices.map((choice) => choice.caseRevisionId),
  )
  const writes: string[] = []
  page.on('request', (value) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(value.method()))
      writes.push(`${value.method()} ${new URL(value.url()).pathname}`)
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(
    `/enterprise/${fixture.scope.organizationId}/portfolios/${pair.portfolioId}/decision?${params}`,
  )
  const evidence = []
  for (const { pin, view, other, label, regionName } of [
    {
      pin: pair.first,
      view: first,
      other: second,
      label: '고정 조합 평가',
      regionName: '선택한 고정 조합',
    },
    {
      pin: pair.second,
      view: second,
      other: first,
      label: '명시적으로 비교할 평가',
      regionName: '명시적으로 선택한 비교 조합',
    },
  ]) {
    expect(view.id).toBe(pin.evaluationId)
    expect(view.portfolioRevisionId).toBe(pin.revisionId)
    expect(view.document.fingerprint).toBe(pin.fingerprint)
    expect(view.document.result.inputManifest.portfolioRevisionId).toBe(pin.revisionId)
    expect(view.display.portfolioName).toBe(pin.portfolioName)
    expect(view.display.period).toEqual(pin.period)
    expect(view.g08.period).toEqual(pin.period)
    expect(
      view.choices.map((choice) => ({
        id: choice.id,
        caseRevisionId: choice.caseRevisionId,
        alternativeRevisionId: choice.alternativeRevisionId,
        evaluationRunId: choice.evaluationRunId,
        evaluationFingerprint: choice.evaluationFingerprint,
      })),
    ).toEqual(
      pin.choices.map(
        (choice: {
          id: string
          caseRevisionId: string
          alternativeRevisionId: string
          evaluationRunId: string
          evaluationFingerprint: string
        }) => ({
          id: choice.id,
          caseRevisionId: choice.caseRevisionId,
          alternativeRevisionId: choice.alternativeRevisionId,
          evaluationRunId: choice.evaluationRunId,
          evaluationFingerprint: choice.evaluationFingerprint,
        }),
      ),
    )
    const selector = page.getByLabel(label, { exact: true })
    await expect(selector).toHaveValue(pin.evaluationId)
    await expect(
      selector.locator('..').locator('span').filter({ hasText: pin.portfolioName }),
    ).toBeVisible()
    const region = page.getByRole('region', { name: regionName, exact: true })
    await expect(region).toBeVisible()
    const openEvidence = region
      .getByRole('button', { name: '고정 원천·제약 근거 보기', exact: true })
      .first()
    await openEvidence.click()
    const drawer = page.getByRole('dialog', { name: '고정 조합 원천과 조건', exact: true })
    await expect(drawer).toBeVisible()
    const close = drawer.getByRole('button', { name: '닫기', exact: true })
    await expect(close).toBeFocused()
    const fingerprintParagraph = drawer.locator(':scope > p').filter({ hasText: /^평가 지문 / })
    await expect(fingerprintParagraph).toHaveCount(1)
    expect(await fingerprintParagraph.textContent()).toBe(`평가 지문 ${pin.fingerprint}`)
    const initialDrawer = await drawer.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        scrollLeft: element.scrollLeft,
        left: bounds.left,
        right: bounds.right,
        top: bounds.top,
        bottom: bounds.bottom,
        viewportWidth: document.documentElement.clientWidth,
        viewportHeight: innerHeight,
      }
    })
    expect(initialDrawer.scrollWidth).toBeLessThanOrEqual(initialDrawer.clientWidth)
    expect(initialDrawer.scrollLeft).toBe(0)
    expect(initialDrawer.left).toBeGreaterThanOrEqual(0)
    expect(initialDrawer.right).toBeLessThanOrEqual(initialDrawer.viewportWidth)
    const visibleBounds = []
    for (const target of [
      drawer.getByRole('heading', { name: '고정 조합 원천과 조건', exact: true }),
      close,
      fingerprintParagraph,
    ]) {
      await expect(target).toBeVisible()
      const bounds = await target.boundingBox()
      expect(bounds).not.toBeNull()
      expect(bounds!.x).toBeGreaterThanOrEqual(initialDrawer.left)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(initialDrawer.right)
      expect(bounds!.y).toBeGreaterThanOrEqual(initialDrawer.top)
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(
        Math.min(initialDrawer.bottom, initialDrawer.viewportHeight),
      )
      visibleBounds.push(bounds)
    }
    await expect(drawer).toContainText(`평가 지문 ${pin.fingerprint}`)
    await expect(drawer).not.toContainText(other.document.fingerprint)
    await expect(drawer).toContainText(
      `기간 ${pin.period.start} ~ ${pin.period.end} · ${pin.period.timeZone} · ${view.g08.currency}`,
    )
    const table = drawer.getByRole('table', { name: '고정 후보 의존과 배제', exact: true })
    for (const [index, choice] of view.choices.entries()) {
      const text = `${choice.display.caseName} · ${choice.display.alternativeName} (후보 ${index + 1})`
      const row = table.getByRole('row').filter({ hasText: text })
      await expect(row).toHaveCount(1)
      await expect(row).toContainText(choice.display.caseName)
      await expect(row).toContainText(choice.display.alternativeName)
      await row.locator('summary').filter({ hasText: '고정 안건 참조' }).click()
      for (const reference of [
        choice.id,
        choice.caseRevisionId,
        choice.evaluationRunId,
        choice.evaluationFingerprint,
      ])
        await expect(row).toContainText(reference)
    }
    for (const choice of other.choices) {
      await expect(table).not.toContainText(choice.caseRevisionId)
      await expect(table).not.toContainText(choice.display.caseName)
    }
    // 표의 자체 가로 스크롤은 허용하며 Drawer 전체의 가로 잘림만 거부합니다.
    const expandedDrawer = await drawer.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      scrollLeft: element.scrollLeft,
    }))
    expect(expandedDrawer.scrollWidth).toBeLessThanOrEqual(expandedDrawer.clientWidth)
    expect(expandedDrawer.scrollLeft).toBe(0)
    await page.screenshot({
      path: testInfo.outputPath(`actual-fixed-${pin.evaluationId}.png`),
      fullPage: true,
    })
    evidence.push({
      evaluationId: view.id,
      fingerprint: view.document.fingerprint,
      revisionId: view.portfolioRevisionId,
      display: view.display,
      choices: view.choices,
      costs: view.g08.costs,
      oppositeFingerprintAbsent: other.document.fingerprint,
      initialDrawer,
      visibleBounds,
      expandedDrawer,
    })
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(openEvidence).toBeFocused()
  }
  const url = new URL(page.url())
  for (const [key, value] of params) expect(url.searchParams.get(key)).toBe(value)
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.sameDatabase).toBe(true)
  expect(after.after).toEqual(before.after)
  expect(writes).toEqual([])
  await testInfo.attach('actual-distinct-fixed-targets', {
    body: JSON.stringify({
      pair,
      evidence,
      before: before.after,
      after: after.after,
      comparison: {
        status: expected.comparison.status,
        reasonCode: expected.comparison.reasonCode,
      },
      displayProjectionStress: false,
      realStoredNameChange: true,
      writes,
    }),
    contentType: 'application/json',
  })
})

for (const width of [320, 390]) {
  test(`UXA058 ${width}px S 저장 후보의100자 표시 이름을 고정 참조와 분리해 읽습니다`, async ({
    page,
    request,
  }, testInfo) => {
    const bootstrapResponse = await request.get('/__fixture/bootstrap')
    expect(bootstrapResponse.status()).toBe(200)
    const fixture = await bootstrapResponse.json()
    expect(fixture.customerIntegration).toBe(false)
    const originalResponse = await request.get(
      `/api/organizations/${fixture.scope.organizationId}/enterprise/portfolios/${fixture.s.portfolioId}?dataMode=demo`,
      {
        headers: { Authorization: 'Bearer synthetic-session' },
      },
    )
    expect(originalResponse.status()).toBe(200)
    const original: InvestmentServerView = await originalResponse.json()
    if (!('choices' in original.revision) || !('choiceDisplays' in original))
      throw new Error('저장 후보의 표시 projection이 제공되지 않습니다.')
    const displays = original.choiceDisplays as readonly PortfolioChoiceDisplay[]
    expect(displays.length).toBeGreaterThanOrEqual(2)
    const renamed = displays.map((display, index) => ({
      ...display,
      frozenCaseName: caseNames[index % 2]!,
      frozenAlternativeName: alternativeNames[index % 2]!,
    }))
    const writes: string[] = []
    page.on('request', (incoming) => {
      if (incoming.method() !== 'GET') writes.push(new URL(incoming.url()).pathname)
    })
    await page.route(
      (url) => url.pathname.endsWith(`/portfolios/${fixture.s.portfolioId}`),
      async (route) => {
        const response = await route.fetch()
        expect(response.status()).toBe(200)
        const view: InvestmentServerView = await response.json()
        const stressed = {
          ...view,
          choiceDisplays: renamed,
          revision: { ...view.revision, name: evaluationNames[0]! },
        }
        if (!('choices' in view.revision) || !('choices' in stressed.revision))
          throw new Error('조합 조회 형식이 아닙니다.')
        expect(stressed.revision.choices).toEqual(view.revision.choices)
        expect(stressed.revision.id).toBe(view.revision.id)
        await route.fulfill({ response, json: stressed })
      },
    )
    await page.route(
      (url) => url.pathname.endsWith('/evaluation-options'),
      async (route) => {
        const response = await route.fetch()
        expect(response.status()).toBe(200)
        const dto: DecisionEvaluationOptionsDto = await response.json()
        const stressed = {
          ...dto,
          items: dto.items.map((item) => {
            const saved = renamed.find((display) => display.caseRevisionId === item.caseRevisionId)
            return {
              ...item,
              caseName: saved?.frozenCaseName ?? item.caseName,
              alternatives: item.alternatives.map((alternative) => ({
                ...alternative,
                alternativeName:
                  renamed.find(
                    (display) =>
                      display.alternativeRevisionId === alternative.alternativeRevisionId,
                  )?.frozenAlternativeName ?? alternative.alternativeName,
              })),
            }
          }),
        }
        expect(
          stressed.items.map((item) => [item.evaluationRunId, item.evaluationFingerprint]),
        ).toEqual(dto.items.map((item) => [item.evaluationRunId, item.evaluationFingerprint]))
        await route.fulfill({ response, json: stressed })
      },
    )
    await page.setViewportSize({ width, height: 844 })
    await page.goto(fixture.s.portfolioPath)
    const panel = page.getByRole('region', { name: '서버 투자 조합', exact: true })
    await expect(panel.getByLabel('조합 이름', { exact: true })).toHaveValue(evaluationNames[0]!)
    for (let index = 1; index <= 2; index++) {
      const display = renamed[index - 1]!
      const candidate = panel
        .locator('fieldset')
        .filter({ has: page.getByLabel(`안건 선택 · 후보 ${index}`, { exact: true }) })
        .last()
      const caseNameSpan = candidate
        .locator('span')
        .filter({ hasText: new RegExp(`^${display.frozenCaseName}$`) })
      const alternativeNameSpan = candidate
        .locator('span')
        .filter({ hasText: new RegExp(`^${display.frozenAlternativeName}$`) })
      await expect(caseNameSpan).toHaveCount(1)
      await expect(caseNameSpan).toBeVisible()
      await expect(alternativeNameSpan).toHaveCount(1)
      await expect(alternativeNameSpan).toBeVisible()
      await expect(
        candidate.getByLabel(`고정 평가 선택 · 후보 ${index}`, { exact: true }),
      ).toHaveValue(display.evaluationRunId)
      await expect(candidate.getByLabel(`대안 선택 · 후보 ${index}`, { exact: true })).toHaveValue(
        display.alternativeRevisionId,
      )
      await candidate.locator('summary').filter({ hasText: '연결한 고정 근거' }).click()
      await expect(candidate).toContainText(display.evaluationFingerprint)
      const fullNames = await caseNameSpan.evaluate((element) => ({
        text: element.textContent,
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflow: getComputedStyle(element).textOverflow,
        parentRight: element.parentElement!.getBoundingClientRect().right,
        textRight: (() => {
          const range = document.createRange()
          range.selectNodeContents(element)
          return Math.max(...Array.from(range.getClientRects()).map((rect) => rect.right))
        })(),
      }))
      expect(fullNames.text).toBe(display.frozenCaseName)
      expect(fullNames.overflow).not.toBe('ellipsis')
      expect(fullNames.scrollWidth).toBeLessThanOrEqual(fullNames.width + 1)
      expect(fullNames.textRight).toBeLessThanOrEqual(fullNames.parentRight + 1)
    }
    const root = await page.evaluate(() => ({
      viewport: innerWidth,
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }))
    expect(root.viewport).toBe(width)
    expect(root.scrollWidth).toBeLessThanOrEqual(root.width + 1)
    expect(writes).toEqual([])
    await page.screenshot({ path: testInfo.outputPath(`s-names-${width}.png`), fullPage: true })
    await testInfo.attach('name-projection-proof', {
      body: JSON.stringify({
        displayProjectionStress: true,
        realStoredNameChange: false,
        width,
        root,
        names: renamed.slice(0, 2),
        originalRevisionId: original.revision.id,
      }),
      contentType: 'application/json',
    })
  })

  test(`UXA058 ${width}px X01 선택 평가와 실제 제공되는 비교 평가의100자 이름을 구분합니다`, async ({
    page,
    request,
  }, testInfo) => {
    const bootstrapResponse = await request.get('/__fixture/bootstrap')
    expect(bootstrapResponse.status()).toBe(200)
    const fixture = await bootstrapResponse.json()
    expect(fixture.customerIntegration).toBe(false)
    const endpoint = `/api/organizations/${fixture.scope.organizationId}/enterprise/views/portfolios/${fixture.s.portfolioId}`
    const protectedFields: { id: string; fingerprint: string }[] = []
    let available: DecisionPortfolioView | null = null
    await page.route(
      (url) => url.pathname === endpoint,
      async (route) => {
        expect(route.request().method()).toBe('GET')
        const response = await route.fetch()
        expect(response.status()).toBe(200)
        const dto: DecisionPortfolioView = await response.json()
        available = dto
        const slot = (id: string) => (id === fixture.s.portfolioEvaluationId ? 0 : 1)
        const rename = (evaluation: NonNullable<DecisionPortfolioView['evaluation']>) => ({
          ...evaluation,
          display: { ...evaluation.display, portfolioName: evaluationNames[slot(evaluation.id)]! },
          choices: evaluation.choices.map((choice, index) => ({
            ...choice,
            display: {
              ...choice.display,
              caseName: caseNames[index % 2]!,
              alternativeName: alternativeNames[index % 2]!,
            },
          })),
        })
        const stressed: DecisionPortfolioView = {
          ...dto,
          portfolio: {
            ...dto.portfolio,
            revision: { ...dto.portfolio.revision, name: evaluationNames[0]! },
          },
          evaluations: {
            ...dto.evaluations,
            items: dto.evaluations.items.map((item) => ({
              ...item,
              display: { ...item.display, portfolioName: evaluationNames[slot(item.id)]! },
            })),
          },
          evaluation: dto.evaluation ? rename(dto.evaluation) : null,
          comparison: dto.comparison
            ? { ...dto.comparison, evaluation: rename(dto.comparison.evaluation) }
            : null,
        }
        expect(stressed.evaluations.items.map((item) => item.document)).toEqual(
          dto.evaluations.items.map((item) => item.document),
        )
        expect(stressed.evaluation?.document).toEqual(dto.evaluation?.document)
        expect(stressed.comparison?.evaluation.document).toEqual(
          dto.comparison?.evaluation.document,
        )
        for (const item of dto.evaluations.items)
          protectedFields.push({ id: item.id, fingerprint: item.document.fingerprint })
        await route.fulfill({ response, json: stressed })
      },
    )
    await page.setViewportSize({ width, height: 844 })
    await page.goto(fixture.s.x01Path)
    const selected = page.getByLabel('고정 조합 평가', { exact: true })
    await expect(selected).toHaveValue(fixture.s.portfolioEvaluationId)
    const selectedLabel = selected
      .locator('..')
      .locator('span')
      .filter({ hasText: evaluationNames[0]! })
    await expect(selectedLabel).toBeVisible()
    const selectedRegion = page.getByRole('region', { name: '선택한 고정 조합', exact: true })
    await expect(selectedRegion).toBeVisible()
    for (const name of [...caseNames, ...alternativeNames])
      await expect(selectedRegion).toContainText(name)
    await selectedRegion
      .getByRole('button', { name: '고정 원천·제약 근거 보기', exact: true })
      .first()
      .click()
    const drawer = page.getByRole('dialog', { name: '고정 조합 원천과 조건', exact: true })
    await expect(drawer).toBeVisible()
    const evidence = drawer.getByRole('table', { name: '고정 후보 의존과 배제', exact: true })
    for (const name of [...caseNames, ...alternativeNames])
      await expect(evidence).toContainText(name)
    await expect(drawer).toContainText(fixture.s.portfolioFingerprint)
    await drawer.getByRole('button', { name: '닫기', exact: true }).click()
    expect(available).not.toBeNull()
    const dto = available as unknown as DecisionPortfolioView
    const comparison = dto.evaluations.items.find(
      (item) => item.id !== fixture.s.portfolioEvaluationId,
    )
    if (comparison) {
      await page.getByLabel('명시적으로 비교할 평가', { exact: true }).selectOption(comparison.id)
      const comparisonRegion = page.getByRole('region', {
        name: '명시적으로 선택한 비교 조합',
        exact: true,
      })
      await expect(comparisonRegion).toBeVisible()
      await expect(
        page
          .getByLabel('명시적으로 비교할 평가', { exact: true })
          .locator('..')
          .locator('span')
          .filter({ hasText: evaluationNames[1]! }),
      ).toBeVisible()
      for (const name of [...caseNames, ...alternativeNames])
        await expect(comparisonRegion).toContainText(name)
      await comparisonRegion
        .getByRole('button', { name: '고정 원천·제약 근거 보기', exact: true })
        .first()
        .click()
      await expect(drawer).toBeVisible()
      for (const name of [...caseNames, ...alternativeNames])
        await expect(evidence).toContainText(name)
      await expect(drawer).toContainText(comparison.document.fingerprint)
      await drawer.getByRole('button', { name: '닫기', exact: true }).click()
      expect(new URL(page.url()).searchParams.get('comparisonEvaluationId')).toBe(comparison.id)
      expect(new URL(page.url()).searchParams.get('comparisonFingerprint')).toBe(
        comparison.document.fingerprint,
      )
    }
    expect(new URL(page.url()).searchParams.get('evaluationId')).toBe(
      fixture.s.portfolioEvaluationId,
    )
    expect(new URL(page.url()).searchParams.get('fingerprint')).toBe(fixture.s.portfolioFingerprint)
    const root = await page.evaluate(() => ({
      viewport: innerWidth,
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }))
    expect(root.viewport).toBe(width)
    expect(root.scrollWidth).toBeLessThanOrEqual(root.width + 1)
    await page.screenshot({ path: testInfo.outputPath(`x01-names-${width}.png`), fullPage: true })
    await testInfo.attach('name-projection-proof', {
      body: JSON.stringify({
        displayProjectionStress: true,
        realStoredNameChange: false,
        width,
        root,
        protectedFields,
        comparisonAvailable: Boolean(comparison),
        missingEvidence: comparison
          ? []
          : ['실제 fixture에 별도 ID의 비교 평가가 없어 비교 이름의 수용 판정은 pending입니다.'],
      }),
      contentType: 'application/json',
    })
  })
}
