import { test, expect } from '@playwright/test'
import type { StoredDecisionEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
import { formatMoney, formatMoneyFull } from '@/presentation/view-models/format'

test('J01 네 후보를 이름으로 선택해 저장·고정하고 원참조로 다시 읽습니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const before = await (await request.get('/__fixture/witness')).json()
  expect(before.sameDatabase).toBe(true)
  await page.goto('/enterprise/synthetic-server/screens/portfolio')
  await expect(page.getByRole('button', { name: '후보 추가', exact: true })).toBeEnabled()
  while (await page.getByRole('button', { name: /^후보 제거 ·/ }).count())
    await page
      .getByRole('button', { name: /^후보 제거 ·/ })
      .first()
      .click()
  const name = '합성 UI/UX 네 후보 검토 조합'
  await page.getByLabel('조합 이름', { exact: true }).fill(name)
  const selected: {
    caseRevisionId: string
    evaluationRunId: string
    alternativeRevisionId: string
    evaluationFingerprint: string
  }[] = []
  // 같은 안건의 후보를 함께 채택할 수 없으므로 서로 다른 네 안건을 구성합니다.
  const candidates: { caseId: string; evaluationRunId: string; fingerprint: string }[] =
    fixture.syntheticEdge.portfolioCandidates
  expect(candidates).toHaveLength(4)
  expect(new Set(candidates.map((item) => item.caseId)).size).toBe(4)
  for (let index = 1; index <= 4; index++) {
    await page.getByRole('button', { name: '후보 추가', exact: true }).click()
    const caseSelect = page.getByLabel(`안건 선택 · 후보 ${index}`, { exact: true })
    await expect(caseSelect).toBeEnabled()
    const candidate = candidates[index - 1]!
    const expectedResponse = await request.get(
      `/api/organizations/${fixture.scope.organizationId}/enterprise/decision-cases/${candidate.caseId}/evaluations/${candidate.evaluationRunId}?dataMode=demo`,
    )
    expect(expectedResponse.status()).toBe(200)
    expect(expectedResponse.headers()['cache-control']).toContain('no-store')
    const expected: StoredDecisionEvaluation = await expectedResponse.json()
    expect(expected.id).toBe(candidate.evaluationRunId)
    expect(expected.organizationId).toBe(fixture.scope.organizationId)
    expect(expected.dataMode).toBe('demo')
    expect(expected.document.format).toBe('ai-cost-dashboard/decision-evaluation')
    expect(expected.document.fingerprint).toBe(candidate.fingerprint)
    expect(expected.caseRevisionId).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,
    )
    await caseSelect.selectOption(candidate.caseId)
    const evaluationSelect = page.getByLabel(`고정 평가 선택 · 후보 ${index}`, { exact: true })
    await expect(evaluationSelect).toBeEnabled()
    await expect(
      evaluationSelect.locator(`option[value="${candidate.evaluationRunId}"]`),
    ).toHaveCount(1)
    const evaluationRunId = candidate.evaluationRunId
    await evaluationSelect.selectOption(evaluationRunId)
    const alternativeSelect = page.getByLabel(`대안 선택 · 후보 ${index}`, { exact: true })
    await expect(alternativeSelect).toBeEnabled()
    await alternativeSelect.selectOption({ index: 1 })
    selected.push({
      caseRevisionId: expected.caseRevisionId,
      evaluationRunId,
      alternativeRevisionId: await alternativeSelect.inputValue(),
      evaluationFingerprint: candidate.fingerprint,
    })
    await page.getByRole('checkbox', { name: `조합에 포함 · 후보 ${index}`, exact: true }).check()
  }
  const savedResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/enterprise\/portfolios$/.test(new URL(response.url()).pathname),
  )
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  const saved = await savedResponse
  expect(saved.status()).toBe(201)
  const body: InvestmentServerView = await saved.json()
  if (!('choices' in body.revision)) throw new Error('저장 응답에 투자 조합 후보가 없습니다.')
  expect(body.revision.name).toBe(name)
  expect(body.revision.choices).toHaveLength(4)
  expect(body.revision.selectedChoiceIds).toHaveLength(4)
  for (const [index, choice] of body.revision.choices.entries()) {
    expect(choice.caseRevisionId).toBe(selected[index]!.caseRevisionId)
    expect(choice.evaluationRunId).toBe(selected[index]!.evaluationRunId)
    expect(choice.alternativeRevisionId).toBe(selected[index]!.alternativeRevisionId)
    expect(choice.evaluationFingerprint).toBe(selected[index]!.evaluationFingerprint)
  }
  const persistedResponse = await request.get(
    `/api/organizations/${fixture.scope.organizationId}/enterprise/portfolios/${body.identity.id}?dataMode=demo`,
  )
  expect(persistedResponse.status()).toBe(200)
  expect(persistedResponse.headers()['cache-control']).toContain('no-store')
  const persisted: InvestmentServerView = await persistedResponse.json()
  if (!('choices' in persisted.revision))
    throw new Error('재조회 응답에 투자 조합 후보가 없습니다.')
  expect(persisted.identity.id).toBe(body.identity.id)
  expect(persisted.revision.id).toBe(body.revision.id)
  expect(persisted.revision.choices).toEqual(body.revision.choices)
  expect(persisted.revision.selectedChoiceIds).toEqual(body.revision.selectedChoiceIds)
  expect(
    persisted.revision.choices.map((choice) => ({
      caseRevisionId: choice.caseRevisionId,
      alternativeRevisionId: choice.alternativeRevisionId,
      evaluationRunId: choice.evaluationRunId,
      evaluationFingerprint: choice.evaluationFingerprint,
    })),
  ).toEqual(selected)
  await expect(page.getByRole('button', { name: '서버 조합 미리보기', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 조합 미리보기', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 조합 고정 저장', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 조합 고정 저장', exact: true }).click()
  await page
    .getByRole('dialog', { name: '조합 고정 저장 확인', exact: true })
    .getByRole('button', { name: '조합 고정 저장 확인', exact: true })
    .click()
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  const fixed = await page.getByTestId('portfolio-fingerprint').textContent()
  await page.reload()
  await expect(page.getByTestId('portfolio-fingerprint')).toHaveText(fixed!)
  for (let index = 1; index <= 4; index++) {
    await expect(page.getByLabel(`고정 평가 선택 · 후보 ${index}`, { exact: true })).toHaveValue(
      selected[index - 1]!.evaluationRunId,
    )
    await expect(page.getByLabel(`대안 선택 · 후보 ${index}`, { exact: true })).toHaveValue(
      selected[index - 1]!.alternativeRevisionId,
    )
  }
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.sameDatabase).toBe(true)
  expect(after.after.decisions).toBe(before.after.decisions)
  await testInfo.attach('stored-reference-proof', {
    body: JSON.stringify({
      name,
      portfolioId: body.identity.id,
      selected,
      persistedChoices: persisted.revision.choices,
      revisionId: persisted.revision.id,
      sameDatabase: after.sameDatabase,
      fixed,
      decisionsBefore: before.after.decisions,
      decisionsAfter: after.after.decisions,
    }),
    contentType: 'application/json',
  })
  await page.screenshot({ path: testInfo.outputPath('s-four-fixed.png'), fullPage: true })
})

test('J02 같은 시각 평가 25개를 실제 다음 목록으로 중복 없이 탐색합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const before = await (await request.get('/__fixture/witness')).json()
  await page.goto('/enterprise/synthetic-server/screens/portfolio')
  const caseSelect = page.getByLabel('안건 선택 · 후보 1', { exact: true })
  await expect(caseSelect).toBeEnabled()
  const firstResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/evaluation-options') &&
      !new URL(response.url()).searchParams.has('cursor'),
  )
  await caseSelect.selectOption(fixture.syntheticEdge.caseId)
  const firstHttp = await firstResponse
  expect(firstHttp.status()).toBe(200)
  expect(firstHttp.headers()['cache-control']).toContain('no-store')
  expect(firstHttp.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack-synthetic-auth')
  const evaluationSelect = page.getByLabel('고정 평가 선택 · 후보 1', { exact: true })
  await expect(evaluationSelect.locator('option')).toHaveCount(21)
  const first = await evaluationSelect
    .locator('option[value]:not([value=""])')
    .evaluateAll((options) =>
      options.map((option) => ({
        id: (option as HTMLOptionElement).value,
        label: option.textContent,
      })),
    )
  expect(new Set(first.map((item) => item.label)).size).toBe(20)
  expect(await evaluationSelect.inputValue()).toBe('')
  await page.getByRole('button', { name: '평가 다음 목록 · 후보 1', exact: true }).click()
  await expect(evaluationSelect.locator('option')).toHaveCount(6)
  const second = await evaluationSelect
    .locator('option[value]:not([value=""])')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
  expect([...first.map((item) => item.id), ...second]).toEqual(
    fixture.syntheticEdge.exactSqlOrder.map(
      (item: { evaluationRunId: string }) => item.evaluationRunId,
    ),
  )
  expect(new Set([...first.map((item) => item.id), ...second]).size).toBe(25)
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.after).toEqual(before.after)
  await testInfo.attach('cursor-proof', {
    body: JSON.stringify({
      first,
      second,
      cacheControl: firstHttp.headers()['cache-control'],
      readCountsUnchanged: after.after,
      sourceRowsUnchanged:
        fixture.syntheticEdge.sourceRowsSha256Before ===
        fixture.syntheticEdge.sourceRowsSha256After,
    }),
    contentType: 'application/json',
  })
})

test('J04 실제 Next에서 저장된 S 후보와 X01 이름·고정 참조를 복원합니다', async ({
  page,
  request,
}, testInfo) => {
  const response = await request.get('/__fixture/bootstrap')
  expect(response.ok()).toBe(true)
  const fixture = await response.json()
  expect(fixture.syntheticAuth).toBe(true)
  expect(fixture.customerIntegration).toBe(false)
  await page.goto(fixture.s.portfolioPath)
  await expect(page.getByLabel('조합 이름', { exact: true })).not.toHaveValue('')
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await expect(page.getByLabel('안건 선택 · 후보 1', { exact: true })).not.toHaveValue('')
  await expect(page.getByLabel('고정 평가 선택 · 후보 1', { exact: true })).not.toHaveValue('')
  await expect(page.getByLabel('대안 선택 · 후보 1', { exact: true })).not.toHaveValue('')
  const references = await page.getByTestId('portfolio-fingerprint').textContent()
  await page.reload()
  await expect(page.getByTestId('portfolio-fingerprint')).toHaveText(references!)
  await expect(page.getByRole('button', { name: '서버 조합 개정 저장', exact: true })).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('s-restored.png'), fullPage: true })
  await page.goto(fixture.s.x01Path)
  await expect(page.getByText('비용 기준별 계획 총액', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('공유 자원과 역할 시간', { exact: true }).first()).toBeVisible()
  expect(page.url()).toContain('fingerprint=')
  await page.screenshot({ path: testInfo.outputPath('x01-fixed.png'), fullPage: true })
})

test('J07 실제 Next D02에서 먼저 판단 조건을 읽고 같은 대안의 근거를 엽니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const target = fixture.cases[0]
  const before = await (await request.get('/__fixture/witness')).json()
  expect(before.sameDatabase).toBe(true)
  const writes: string[] = []
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()))
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  const loadedPromise = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return (
      response.request().method() === 'GET' &&
      url.pathname ===
        `/api/organizations/${fixture.scope.organizationId}/enterprise/views/decision-cases/${target.caseId}` &&
      url.searchParams.get('evaluationRunId') === target.supplyChainEvaluationId &&
      url.searchParams.get('contractVersion') === 'token-supply-chain/1' &&
      url.searchParams.get('dataMode') === 'demo'
    )
  })
  await page.goto(
    target.workspacePath +
      '?' +
      new URLSearchParams({
        dataMode: 'demo',
        contractVersion: 'token-supply-chain/1',
        evaluationRunId: target.supplyChainEvaluationId,
        fingerprint: target.supplyChainFingerprint,
      }),
  )
  await expect(page.getByRole('region', { name: '현재 확인된 범위', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '판단을 막는 조건', exact: true })).toBeVisible()
  const next = page.getByRole('region', { name: '다음 확인', exact: true })
  await expect(next).toBeVisible()
  const loaded = await loadedPromise
  expect(loaded.status()).toBe(200)
  expect(loaded.headers()['cache-control']).toContain('no-store')
  const fixed: StoredSupplyChainEvaluation = await loaded.json()
  expect(fixed.id).toBe(target.supplyChainEvaluationId)
  expect(fixed.organizationId).toBe(fixture.scope.organizationId)
  expect(fixed.dataMode).toBe('demo')
  expect(fixed.caseRevisionId).toBe(target.caseRevisionId)
  expect(fixed.document.fingerprint).toBe(target.supplyChainFingerprint)
  const projection = fixed.document.result
  expect(projection.context.caseId).toBe(target.caseId)
  expect(projection.context.caseRevisionId).toBe(target.caseRevisionId)
  expect(projection.projectionHash).toMatch(/^[a-f0-9]{64}$/)
  expect(projection.projectionHash).toBe(fixed.document.inputManifest.receipt.projectionHash)
  expect(projection.selectionRecommended).toBe(false)
  expect(projection.rows.length).toBeGreaterThanOrEqual(2)
  const rows = projection.rows.slice(0, 2)
  expect(new Set(rows.map((row) => row.alternativeRevisionId)).size).toBe(2)
  expect(new Set(rows.map((row) => row.name)).size).toBe(2)
  const eligibilityLabel = {
    eligible: '해당 조건에서 확인',
    excluded: '필수 조건 미충족',
    pending_validation: '조건 확인 필요',
  } as const
  const coverageLabel = {
    direct_only: '직접비 범위',
    full_tca: '전체 TCA 범위',
    unknown: '비용 범위 미확인',
  } as const
  const conditionLabel = {
    quality: '품질',
    slo: 'SLO',
    capability: '능력·언어',
    policy: '정책',
  } as const
  const checkLabel = { pass: '충족', fail: '미충족', unknown: '미확인' } as const
  const constraintKind = {
    budget: '예산',
    quality: '품질',
    human_minutes: '공수',
    response_time_ms: '응답시간',
  } as const
  const constraintLabel = { satisfied: '충족', violated: '미충족', undetermined: '미확인' } as const
  const proof: {
    row: (typeof rows)[number]
    observedProjectionText: string
  }[] = []
  for (const row of rows) {
    const action = next.getByRole('button', {
      name: `${row.name} 조건과 근거 보기`,
      exact: true,
    })
    await action.click()
    const dialog = page.getByRole('dialog', { name: `${row.name} · 조건과 근거`, exact: true })
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(dialog).toContainText(
      `${eligibilityLabel[row.eligibility]} · ${coverageLabel[row.costCoverage]}`,
    )
    const checks = dialog.locator('ul').nth(0).locator(':scope > li')
    await expect(checks).toHaveCount(row.checks.length)
    for (const [index, check] of row.checks.entries()) {
      await expect(checks.nth(index).locator('strong')).toHaveText(
        `${conditionLabel[check.condition]} ${checkLabel[check.state]}`,
      )
      await expect(checks.nth(index).locator('p')).toHaveText(check.reason)
    }
    const constraints = dialog.locator('ul').nth(1).locator(':scope > li')
    await expect(constraints).toHaveCount(row.requiredConstraints.length)
    for (const [index, constraint] of row.requiredConstraints.entries())
      await expect(constraints.nth(index)).toHaveText(
        `${constraint.required ? '필수' : '참고'} ${constraintKind[constraint.kind]} ${constraintLabel[constraint.status]}`,
      )
    const totalCost = dialog.locator('[data-status]').first()
    await expect(totalCost).toHaveAttribute('data-status', row.cost.status)
    if (row.cost.status === 'calculated') {
      await expect(totalCost).toHaveText(formatMoney(row.cost.value))
      await expect(totalCost.locator('[title]')).toHaveAttribute(
        'title',
        formatMoneyFull(row.cost.value),
      )
    } else {
      await expect(totalCost).toContainText(row.cost.status === 'unknown' ? '미산정' : '적용 불가')
      await expect(totalCost.locator('[title]')).toHaveCount(0)
      if (row.cost.status === 'unknown' && row.cost.knownPartial)
        await expect(totalCost).toContainText(`확인된 부분 ${formatMoney(row.cost.knownPartial)}`)
    }
    const refs = dialog.locator('details').filter({
      has: page.getByText('고정 참조와 재현 식별자', { exact: true }),
    })
    await refs.locator('summary').click()
    const projectionReference = refs.getByText(`표·상세 projection: ${projection.projectionHash}`, {
      exact: true,
    })
    await expect(projectionReference).toBeVisible()
    proof.push({ row, observedProjectionText: await projectionReference.innerText() })
    await page.screenshot({
      path: testInfo.outputPath(`d02-basis-${row.alternativeRevisionId}.png`),
      fullPage: true,
    })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(action).toBeFocused()
  }
  expect(proof[0]!.observedProjectionText).toBe(proof[1]!.observedProjectionText)
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.sameDatabase).toBe(true)
  expect(after.after).toEqual(before.after)
  expect(writes).toEqual([])
  await testInfo.attach('d02-projection-detail-proof', {
    body: JSON.stringify({
      evaluationRunId: fixed.id,
      fingerprint: fixed.document.fingerprint,
      projectionHash: projection.projectionHash,
      receiptProjectionHash: fixed.document.inputManifest.receipt.projectionHash,
      cacheControl: loaded.headers()['cache-control'],
      details: proof,
      sameDatabase: after.sameDatabase,
      readCountsUnchanged: after.after,
      writes,
    }),
    contentType: 'application/json',
  })
})

test('J05 J06 모바일 메뉴와 미저장 취소가 입력·초점과 명령을 보존합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(fixture.s.portfolioPath)
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') writes.push(new URL(request.url()).pathname)
  })
  await page.getByLabel('조합 이름', { exact: true }).fill('저장하지 않은 검토 조합')
  await expect(page.getByLabel('조합에 포함 · 후보 1', { exact: true })).toBeEnabled()
  await page.getByLabel('조합에 포함 · 후보 1', { exact: true }).uncheck()
  await page.getByLabel('조합에 포함 · 후보 2', { exact: true }).check()
  await page.getByLabel('적용 규모 · 후보 1', { exact: true }).fill('2')
  const draftUrl = page.url()
  const evaluationBefore = await page
    .getByLabel('고정 평가 선택 · 후보 1', { exact: true })
    .inputValue()
  const alternativeBefore = await page
    .getByLabel('대안 선택 · 후보 1', { exact: true })
    .inputValue()
  const summary = page.locator('summary').filter({ hasText: '화면 이동' })
  await summary.click()
  const navigation = page.getByRole('navigation', { name: '서버 11개 화면' })
  await expect(navigation.getByRole('link')).toHaveCount(11)
  const destination = navigation.getByRole('link', { name: '계약 조건', exact: true })
  await destination.click()
  const dialog = page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다', exact: true })
  await dialog.getByRole('button', { name: '계속 편집', exact: true }).click()
  await expect(page.getByLabel('조합 이름', { exact: true })).toHaveValue('저장하지 않은 검토 조합')
  await expect(page).toHaveURL(draftUrl)
  await expect(page.getByLabel('조합에 포함 · 후보 1', { exact: true })).not.toBeChecked()
  await expect(page.getByLabel('조합에 포함 · 후보 2', { exact: true })).toBeChecked()
  await expect(page.getByLabel('적용 규모 · 후보 1', { exact: true })).toHaveValue('2')
  await expect(page.getByLabel('고정 평가 선택 · 후보 1', { exact: true })).toHaveValue(
    evaluationBefore,
  )
  await expect(page.getByLabel('대안 선택 · 후보 1', { exact: true })).toHaveValue(
    alternativeBefore,
  )
  await expect(destination).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('s-mobile-cancel.png'), fullPage: true })
  await destination.click()
  await dialog.getByRole('button', { name: '변경을 버리고 이동', exact: true }).click()
  await expect(page).toHaveURL(/\/screens\/contracts/)
  await expect(page.locator('summary').filter({ hasText: '화면 이동' })).toContainText('계약 조건')
  expect(writes).toEqual([])
  expect(new URL(page.url()).searchParams.get('organizationId')).toBe(fixture.scope.organizationId)
  expect(new URL(page.url()).searchParams.get('dataMode')).toBe('demo')
})

test('J05 세 그룹의 11개 목적지를 실제 링크와 키보드로 엽니다', async ({ page, request }) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  await page.setViewportSize({ width: 320, height: 900 })
  const routes = [
    ['overview', '업무·검토 요약'],
    ['service', '업무 정의·요구 조건'],
    ['comparison', '대안 비교'],
    ['economics', '비용·경제성'],
    ['operations', '운영 공수·수요·재투입'],
    ['resources', '공유 자원'],
    ['contracts', '계약 조건'],
    ['portfolio', '투자 조합'],
    ['reviews', '고정 검토·선택'],
    ['actuals', '실적 정정'],
    ['product', '상품 조건'],
  ]
  for (const [id, name] of routes) {
    await page.goto('/enterprise/synthetic-server/screens/overview')
    await expect(
      page.getByRole('button', { name: '현재 서버 업무 목록 조회', exact: true }),
    ).toBeEnabled()
    const summary = page.locator('summary').filter({ hasText: '화면 이동' })
    await summary.focus()
    await summary.press('Space')
    if (id === 'overview') {
      const beforeNavigation = page.url()
      await summary.press('ArrowDown')
      expect(page.url()).toBe(beforeNavigation)
      await summary.press('Escape')
      await expect(summary).toBeFocused()
      await expect(page.getByRole('navigation', { name: '서버 11개 화면' })).toBeHidden()
      await summary.press('Enter')
    }
    const link = page
      .getByRole('navigation', { name: '서버 11개 화면' })
      .getByRole('link', { name, exact: true })
    await expect(link).toBeVisible()
    const expectedHref = await link.getAttribute('href')
    expect(expectedHref).not.toBeNull()
    expect(new URL(expectedHref!, page.url()).searchParams.get('organizationId')).toBe(
      fixture.scope.organizationId,
    )
    await link.focus()
    await link.press('Enter')
    await expect(page).toHaveURL(new URL(expectedHref!, page.url()).toString())
    await expect(page.locator('summary').filter({ hasText: '화면 이동' })).toContainText(name!)
    expect(new URL(page.url()).searchParams.get('organizationId')).toBe(
      fixture.scope.organizationId,
    )
  }
})
