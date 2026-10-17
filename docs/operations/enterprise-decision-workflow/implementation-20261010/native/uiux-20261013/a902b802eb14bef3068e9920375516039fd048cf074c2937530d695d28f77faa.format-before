import { randomUUID } from 'node:crypto'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'

async function bootstrap(request: APIRequestContext) {
  const response = await request.get('/__fixture/bootstrap')
  expect(response.status()).toBe(200)
  const fixture = await response.json()
  expect(fixture.syntheticAuth).toBe(true)
  expect(fixture.customerIntegration).toBe(false)
  expect(fixture.scope.dataMode).toBe('demo')
  return fixture
}

async function witness(request: APIRequestContext) {
  const response = await request.get('/__fixture/witness')
  expect(response.status()).toBe(200)
  const value = await response.json()
  expect(value.sameDatabase).toBe(true)
  return value.after as Record<string, number>
}

async function openStoredPortfolio(
  page: Page,
  request: APIRequestContext,
  base: Awaited<ReturnType<typeof bootstrap>>,
) {
  const seed = await (await request.get('/__ui-fixture/bootstrap')).json()
  const created = await request.post(
    `/api/organizations/${base.scope.organizationId}/enterprise/portfolios`,
    {
      headers: {
        Origin: 'http://localhost:3201',
        Authorization: 'Bearer synthetic-session',
        'Idempotency-Key': randomUUID(),
      },
      data: {
        dataMode: 'demo',
        fields: { ...seed.portfolioFields, name: `합성 복구 검증 ${randomUUID().slice(0, 8)}` },
      },
    },
  )
  const body = await created.json()
  expect(created.status(), JSON.stringify(body)).toBe(201)
  expect(Date.parse(body.identity.createdAt)).toBeLessThanOrEqual(Date.now())
  const fixture = {
    ...base,
    s: {
      ...base.s,
      portfolioId: body.identity.id,
      portfolioPath: `/enterprise/synthetic-server/screens/portfolio?portfolio=${body.identity.id}`,
    },
  }
  await page.goto(fixture.s.portfolioPath)
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await expect(page.getByRole('button', { name: '서버 조합 개정 저장', exact: true })).toBeEnabled()
  return fixture
}

test('J08 실제 저장 후 응답만 유실되어도 같은 키·본문으로 한 개정을 다시 확인합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await openStoredPortfolio(page, request, await bootstrap(request))
  const before = await witness(request)
  const path = `/portfolios/${fixture.s.portfolioId}/revisions`
  const attempts: { key: string; body: string }[] = []
  const replies: { revision: { id: string; name: string }; identity: { generation: number } }[] = []
  let committed: Record<string, number> | null = null
  await page.route(
    (url) => url.pathname.endsWith(path),
    async (route) => {
      const incoming = route.request()
      if (incoming.method() !== 'POST') return route.continue()
      const key = incoming.headers()['idempotency-key']
      const body = incoming.postData()
      expect(key).toBeTruthy()
      expect(body).not.toBeNull()
      attempts.push({ key: key!, body: body! })
      const response = await route.fetch()
      expect(response.status()).toBe(201)
      replies.push(await response.json())
      if (attempts.length === 1) {
        committed = await witness(request)
        expect(committed.audits).toBe(before.audits! + 1)
        await route.abort('failed')
      } else {
        expect(attempts).toHaveLength(2)
        await route.fulfill({ response })
      }
    },
  )
  const name = '합성 응답 유실 뒤 같은 요청 확인 조합'
  await page.getByLabel('조합 이름', { exact: true }).fill(name)
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  const retry = page.getByRole('button', { name: '같은 요청으로 결과 다시 확인', exact: true })
  await expect(retry).toBeEnabled()
  await expect(page.getByLabel('조합 이름', { exact: true })).toBeDisabled()
  await expect(
    page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }),
  ).toBeDisabled()
  expect(attempts).toHaveLength(1)
  await retry.click()
  await expect(page.getByTestId('investment-revision')).toContainText(name)
  await expect(retry).toHaveCount(0)
  expect(attempts).toHaveLength(2)
  expect(attempts[1]).toEqual(attempts[0])
  expect(replies[1]).toEqual(replies[0])
  expect(replies[0]!.revision.name).toBe(name)
  await expect(page.getByTestId('investment-revision')).toContainText(replies[0]!.revision.id)
  const after = await witness(request)
  expect(after).toEqual(committed)
  expect(after.decisions).toBe(before.decisions)
  expect(after.portfolio_evaluations).toBe(before.portfolio_evaluations)
  await testInfo.attach('same-request-proof', {
    body: JSON.stringify({ attempts, replies, before, committed, after }),
    contentType: 'application/json',
  })
})

test('J03 두 후보에서 평가 GET의 합성 403을 받으면 모든 이름·cursor·참조를 가립니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await bootstrap(request)
  await page.goto('/enterprise/synthetic-server/screens/portfolio')
  await expect(page.getByRole('button', { name: '후보 추가', exact: true })).toBeEnabled()
  while (await page.getByRole('button', { name: /^후보 제거 ·/ }).count())
    await page
      .getByRole('button', { name: /^후보 제거 ·/ })
      .first()
      .click()
  const names: string[] = []
  for (let index = 1; index <= 2; index++) {
    await page.getByRole('button', { name: '후보 추가', exact: true }).click()
    const cases = page.getByLabel(`안건 선택 · 후보 ${index}`, { exact: true })
    await expect(cases).toBeEnabled()
    await cases.selectOption(fixture.syntheticEdge.caseId)
    const evaluations = page.getByLabel(`고정 평가 선택 · 후보 ${index}`, { exact: true })
    await expect(evaluations.locator('option')).toHaveCount(21)
    await evaluations.selectOption(fixture.syntheticEdge.exactSqlOrder[index - 1].evaluationRunId)
    const alternatives = page.getByLabel(`대안 선택 · 후보 ${index}`, { exact: true })
    await expect(alternatives).toBeEnabled()
    await alternatives.selectOption({ index: 1 })
    names.push((await alternatives.locator('option:checked').textContent())!)
    await expect(
      page.getByRole('button', { name: `평가 다음 목록 · 후보 ${index}`, exact: true }),
    ).toBeEnabled()
  }
  const before = await witness(request)
  let faults = 0
  await page.route(
    (url) => url.pathname.endsWith('/evaluation-options'),
    async (route) => {
      faults++
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'FORBIDDEN',
          requestId: 'synthetic-transport-403',
          message: '합성 전송 오류 주입',
        }),
      })
    },
  )
  await page.getByRole('button', { name: '평가 다음 목록 · 후보 1', exact: true }).click()
  const panel = page.getByRole('region', { name: '서버 투자 조합', exact: true })
  await expect(panel.getByText(/현재 조회 권한/).first()).toBeVisible()
  for (let index = 1; index <= 2; index++) {
    await expect(panel.getByLabel(`안건 선택 · 후보 ${index}`, { exact: true })).toHaveCount(0)
    await expect(panel.getByLabel(`고정 평가 선택 · 후보 ${index}`, { exact: true })).toHaveCount(0)
    await expect(panel.getByLabel(`대안 선택 · 후보 ${index}`, { exact: true })).toHaveCount(0)
    await expect(
      panel.getByRole('button', { name: `평가 다음 목록 · 후보 ${index}`, exact: true }),
    ).toHaveCount(0)
  }
  await expect(panel.getByText('연결한 고정 근거', { exact: true })).toHaveCount(0)
  for (const name of names) await expect(panel).not.toContainText(name)
  await expect(panel).not.toContainText(fixture.syntheticEdge.sourceFingerprint)
  await expect(
    panel.getByRole('button', { name: '서버 조합 개정 저장', exact: true }),
  ).toBeDisabled()
  expect(faults).toBe(1)
  expect(await witness(request)).toEqual(before)
  await testInfo.attach('transport-denial-proof', {
    body: JSON.stringify({
      kind: 'transport-fault-only',
      realDatabaseRightsRevoked: false,
      faults,
      before,
    }),
    contentType: 'application/json',
  })
})

test('J08 422 뒤 이름을 수정하면 허용된 초안으로 실제 서버에 저장합니다', async ({
  page,
  request,
}) => {
  const fixture = await openStoredPortfolio(page, request, await bootstrap(request))
  const path = `/portfolios/${fixture.s.portfolioId}/revisions`
  const attempts: { key: string; body: string }[] = []
  const before = await witness(request)
  await page.route(
    (url) => url.pathname.endsWith(path),
    async (route) => {
      const incoming = route.request()
      if (incoming.method() !== 'POST') return route.continue()
      attempts.push({ key: incoming.headers()['idempotency-key']!, body: incoming.postData()! })
      if (attempts.length === 1)
        return route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'INVALID_INPUT',
            message: '합성 입력 오류 주입',
            requestId: 'synthetic-transport-422',
          }),
        })
      const response = await route.fetch()
      expect(response.status()).toBe(201)
      await route.fulfill({ response })
    },
  )
  await page.getByLabel('조합 이름', { exact: true }).fill('합성 422 보존 조합')
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: '입력' }).first()).toBeVisible()
  await expect(page.getByLabel('조합 이름', { exact: true })).toHaveValue('합성 422 보존 조합')
  await expect(page.getByLabel('조합 이름', { exact: true })).toBeEnabled()
  expect(await witness(request)).toEqual(before)
  await page.getByLabel('조합 이름', { exact: true }).fill('합성 422 수정 조합')
  await expect(page.getByRole('button', { name: '서버 조합 개정 저장', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  await expect(page.getByTestId('investment-revision')).toContainText('합성 422 수정 조합')
  expect(attempts).toHaveLength(2)
  expect(attempts[1]!.key).not.toBe(attempts[0]!.key)
  const original = JSON.parse(attempts[0]!.body),
    corrected = JSON.parse(attempts[1]!.body)
  expect(corrected.expectedRevisionId).toBe(original.expectedRevisionId)
  expect(corrected.expectedGeneration).toBe(original.expectedGeneration)
  expect(corrected.fields.choices).toEqual(original.fields.choices)
  expect((await witness(request)).audits).toBe(before.audits! + 1)
})

test('J08 실제 경쟁 개정 409 뒤 최신 기준을 명시 선택하고 같은 초안을 저장합니다', async ({
  page,
  request,
}, testInfo) => {
  const fixture = await openStoredPortfolio(page, request, await bootstrap(request))
  const path = `/portfolios/${fixture.s.portfolioId}/revisions`
  const attempts: { key: string; body: string }[] = []
  let competing: {
    revision: { id: string; name: string }
    identity: { generation: number }
  } | null = null
  await page.route(
    (url) => url.pathname.endsWith(path),
    async (route) => {
      const incoming = route.request()
      if (incoming.method() !== 'POST') return route.continue()
      const body = incoming.postData()!
      attempts.push({ key: incoming.headers()['idempotency-key']!, body })
      if (attempts.length === 1) {
        const draft = JSON.parse(body)
        const competitor = await route.fetch({
          headers: { ...incoming.headers(), 'idempotency-key': randomUUID() },
          postData: JSON.stringify({
            ...draft,
            fields: { ...draft.fields, name: '합성 동시 수정 최신 조합' },
          }),
        })
        expect(competitor.status()).toBe(201)
        competing = await competitor.json()
        const stale = await route.fetch()
        expect(stale.status()).toBe(409)
        return route.fulfill({ response: stale })
      }
      const response = await route.fetch()
      expect(response.status()).toBe(201)
      await route.fulfill({ response })
    },
  )
  await page.getByLabel('조합 이름', { exact: true }).fill('합성 충돌 뒤 보존할 내 조합')
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  await expect(page.getByRole('button', { name: '최신 개정과 비교', exact: true })).toBeEnabled()
  await expect(page.getByLabel('조합 이름', { exact: true })).toHaveValue(
    '합성 충돌 뒤 보존할 내 조합',
  )
  await expect(
    page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }),
  ).toBeDisabled()
  expect(attempts).toHaveLength(1)
  await page.getByRole('button', { name: '최신 개정과 비교', exact: true }).click()
  await expect(page.getByText(/최신 개정: 합성 동시 수정 최신 조합/)).toBeVisible()
  await expect(page.getByLabel('조합 이름', { exact: true })).toHaveValue(
    '합성 충돌 뒤 보존할 내 조합',
  )
  await page.getByRole('button', { name: '최신 개정 기준으로 계속 편집', exact: true }).click()
  await expect(page.getByRole('button', { name: '서버 조합 개정 저장', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  await expect(page.getByTestId('investment-revision')).toContainText('합성 충돌 뒤 보존할 내 조합')
  expect(attempts).toHaveLength(2)
  expect(competing).not.toBeNull()
  const rebased = JSON.parse(attempts[1]!.body)
  expect(rebased.expectedRevisionId).toBe(competing!.revision.id)
  expect(rebased.expectedGeneration).toBe(competing!.identity.generation)
  expect(rebased.fields.choices).toEqual(JSON.parse(attempts[0]!.body).fields.choices)
  expect(attempts[1]!.key).not.toBe(attempts[0]!.key)
  await testInfo.attach('real-cas-conflict-proof', {
    body: JSON.stringify({ attempts, competing }),
    contentType: 'application/json',
  })
})
