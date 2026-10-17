import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  org = '00000000-0000-4000-8000-000000000201',
  base = `/api/organizations/${org}/enterprise/customer-reviews`,
  disabled = process.env.ENTERPRISE_UI_CUSTOMER_MATERIAL_TEST === 'disabled',
  output = resolve(
    enterpriseUiOutputRoot('output/enterprise-ui-v6v7/j08-materials/browser'),
    'customer-materials',
  )
const stats = async (request: APIRequestContext) =>
  (await request.get('/__ui-fixture/stats', { headers })).json()
async function create(page: Page, fixture: 'PF-Q4' | 'OPS-MONTH') {
  await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  await page.getByLabel('합성 구조 선택', { exact: true }).selectOption(fixture)
  const initial = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  await expect(
    initial.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  ).toBeEnabled()
  await initial.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  await expect(initial.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByLabel('자료 업무 ID', { exact: true })).not.toHaveValue('')
  return p
}
async function confirm(page: Page, kind: 'material' | 'evaluation', repeat = false) {
  const open = kind === 'material' ? '자료 개정 저장 확인' : '현재 자료로 새 평가 확인',
    save = kind === 'material' ? '고정 자료 개정 저장' : '새 평가 서버 고정'
  const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  await p.getByRole('button', { name: open, exact: true }).click()
  if (repeat)
    await page.getByRole('button', { name: save, exact: true }).evaluate((e: HTMLButtonElement) => {
      e.click()
      e.click()
      e.click()
    })
  else await page.getByRole('button', { name: save, exact: true }).click()
}
async function readMaterial(page: Page, request: APIRequestContext) {
  const ids = await page.evaluate(() => ({
    review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
    material: sessionStorage.getItem('enterprise-server-ref:customerMaterial'),
  }))
  const response = await request.get(
    `${base}/${ids.review}/material-revisions/${ids.material}?dataMode=customer`,
    { headers },
  )
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  return { review: ids.review!, value: (await response.json()) as CustomerReviewMaterialRevision }
}
async function readEvaluation(page: Page, request: APIRequestContext) {
  const ids = await page.evaluate(() => ({
    review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
    evaluation: sessionStorage.getItem('enterprise-server-ref:customerEvaluation'),
  }))
  const response = await request.get(
    `${base}/${ids.review}/evaluations/${ids.evaluation}?dataMode=customer`,
    { headers },
  )
  expect(response.status()).toBe(200)
  return (await response.json()) as CustomerReviewEvaluationLink
}
async function native(request: APIRequestContext, link: CustomerReviewEvaluationLink) {
  const response = await request.get(
    `/api/organizations/${org}/enterprise/tca-evaluations/${link.run.runId}?dataMode=customer`,
    { headers },
  )
  expect(response.status()).toBe(200)
  return (await response.json()) as TcaEvaluationView
}

test('J08 자료 writer 비활성 actual Next 422는 native 자료·평가를 만들지 않는다', async ({
  page,
  request,
}) => {
  test.skip(!disabled, '비활성 writer 격리 프로세스 전용')
  await mkdir(output, { recursive: true })
  const before = await stats(request),
    b = before.bootstrap as ServerWorkspaceBootstrap,
    c = b.customerMaterials!,
    id = crypto.randomUUID()
  await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  await expect(
    page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true }),
  ).toContainText('초기 원본은 audit_only')
  const responses = []
  for (const [path, body] of [
    [
      'material-revisions',
      {
        serviceId: c.serviceId,
        period: c.period,
        expectedRevisionId: null,
        expectedGeneration: 0,
        changes: [{ requirementKey: 'investment', references: [c.candidates[0]!.reference] }],
      },
    ],
    ['evaluations', { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'tca' }],
  ] as const) {
    const response = await request.post(`${base}/${id}/${path}`, {
      headers: {
        ...headers,
        Origin: enterpriseUiOrigin(3192, 'localhost'),
        'Idempotency-Key': crypto.randomUUID(),
      },
      data: body,
    })
    expect(response.status()).toBe(422)
    expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
    responses.push({ path, status: response.status(), body: await response.json() })
  }
  expect((await stats(request)).counts).toEqual(before.counts)
  await writeFile(
    resolve(output, 'disabled-proof.json'),
    JSON.stringify(
      {
        before: before.counts,
        after: (await stats(request)).counts,
        responses,
        scope: 'Synthetic writer off; actual compiled Next HTTP',
      },
      null,
      2,
    ) + '\n',
  )
})
test('J08 부분 원장 교체·새 TC·과거 불변·응답유실·CAS 초안·현재권한·모바일', async ({
  page,
  request,
}) => {
  test.skip(disabled, '활성 합성 writer 전용')
  test.setTimeout(300000)
  await mkdir(output, { recursive: true })
  const before = await stats(request),
    p = await create(page, 'PF-Q4'),
    network: { path: string; key: string | undefined; body: unknown }[] = []
  page.on('request', (r) => {
    if (
      r.method() === 'POST' &&
      r.url().includes('/customer-reviews/') &&
      (r.url().endsWith('/material-revisions') || r.url().endsWith('/evaluations'))
    )
      network.push({
        path: new URL(r.url()).pathname,
        key: r.headers()['idempotency-key'],
        body: r.postDataJSON(),
      })
  })
  await p.getByLabel('자료 변경 · investment', { exact: true }).selectOption('replace')
  await p.getByLabel('investment · 합성 증분 현금 10 USD', { exact: true }).check()
  await p.getByRole('button', { name: '자료 개정 저장 확인', exact: true }).click()
  const beforeCancel = await stats(request)
  await page.getByRole('button', { name: '자료·평가 저장 취소', exact: true }).click()
  expect((await stats(request)).counts).toEqual(beforeCancel.counts)
  let lostMaterial: CustomerReviewMaterialRevision | null = null
  await page.route('**/material-revisions', async (route) => {
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    lostMaterial = await response.json()
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK' }),
    })
  })
  await confirm(page, 'material', true)
  await expect(p.getByRole('alert')).toContainText('HTTP 503')
  expect(network).toHaveLength(1)
  const afterLostMaterial = await stats(request)
  expect(afterLostMaterial.counts.customer_materials).toBe(
    beforeCancel.counts.customer_materials + 1,
  )
  await page.unroute('**/material-revisions')
  await page.reload()
  await expect(
    p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }),
  ).toBeEnabled()
  await p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }).click()
  await expect(p.getByTestId('customer-material-fixed')).toContainText('generation 1')
  expect(network[1]!.key).toBe(network[0]!.key)
  expect(network[1]!.body).toEqual(network[0]!.body)
  expect((await stats(request)).counts).toEqual(afterLostMaterial.counts)
  const first = await readMaterial(page, request)
  expect(first.value).toEqual(lostMaterial)
  expect(first.value).toMatchObject({
    dataMode: 'customer',
    generation: 1,
    approvalState: 'not_approved',
    syntheticDependency: true,
    completeness: 'partial',
  })
  expect(first.value.missingFields).toEqual([
    'investment.investmentLimit',
    'investment.dependencies',
  ])
  expect(first.value.requirements[0]!.providedFields).toEqual(['incrementalCash'])
  let lostEval: CustomerReviewEvaluationLink | null = null
  await page.route('**/evaluations', async (route) => {
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    lostEval = await response.json()
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK' }),
    })
  })
  await confirm(page, 'evaluation', true)
  await expect(p.getByRole('alert')).toContainText('HTTP 503')
  const afterLostEval = await stats(request)
  expect(afterLostEval.counts.customer_evaluations).toBe(
    afterLostMaterial.counts.customer_evaluations + 1,
  )
  expect(afterLostEval.counts.tca).toBe(afterLostMaterial.counts.tca + 1)
  await page.unroute('**/evaluations')
  await page.reload()
  await expect(
    p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }),
  ).toBeEnabled()
  await p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }).click()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('not_approved')
  const firstEval = await readEvaluation(page, request),
    firstNative = await native(request, firstEval)
  expect(firstEval).toEqual(lostEval)
  expect(firstNative.document?.result.total).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '10', currency: 'USD' },
  })
  expect((await stats(request)).counts).toEqual(afterLostEval.counts)
  expect(network[3]!.key).toBe(network[2]!.key)
  expect(network[3]!.body).toEqual(network[2]!.body)
  const b = before.bootstrap as ServerWorkspaceBootstrap,
    c = b.customerMaterials!,
    ref20 = c.candidates[1]!.reference
  await p.getByLabel('자료 변경 · investment', { exact: true }).selectOption('replace')
  await p.getByLabel('고정 참조 JSON · investment', { exact: true }).fill('{')
  await expect(p.getByRole('button', { name: '자료 개정 저장 확인', exact: true })).toBeDisabled()
  await p.getByLabel('고정 참조 JSON · investment', { exact: true }).fill(JSON.stringify([ref20]))
  const external = await request.post(`${base}/${first.review}/material-revisions`, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': crypto.randomUUID(),
    },
    data: {
      serviceId: c.serviceId,
      period: c.period,
      expectedRevisionId: first.value.id,
      expectedGeneration: 1,
      changes: [{ requirementKey: 'investment', references: [ref20] }],
    },
  })
  expect(external.status()).toBe(201)
  const externalValue = (await external.json()) as CustomerReviewMaterialRevision
  await confirm(page, 'material')
  await expect(p.getByRole('alert')).toContainText('STALE_REVISION')
  await expect(p.getByLabel('고정 참조 JSON · investment', { exact: true })).toHaveValue(
    JSON.stringify([ref20]),
  )
  await p.getByRole('button', { name: '현재 head 채택·초안 유지', exact: true }).click()
  await expect(p.getByTestId('customer-material-fixed')).toContainText(externalValue.id)
  await expect(p.getByLabel('고정 참조 JSON · investment', { exact: true })).toHaveValue(
    JSON.stringify([ref20]),
  )
  await confirm(page, 'material')
  await expect(p.getByTestId('customer-material-fixed')).toContainText('generation 3')
  const second = await readMaterial(page, request)
  expect(second.value.parentRevisionId).toBe(externalValue.id)
  expect(second.value.payloadHash).not.toBe(first.value.payloadHash)
  await confirm(page, 'evaluation')
  await expect(p.getByTestId('customer-native-tca')).toContainText('알려진 부분 20 USD')
  const secondEval = await readEvaluation(page, request),
    secondNative = await native(request, secondEval)
  expect(secondEval.run.runId).not.toBe(firstEval.run.runId)
  expect(secondEval.run.inputHash).not.toBe(firstEval.run.inputHash)
  expect(secondNative.document?.result.total).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '20', currency: 'USD' },
  })
  const evalRequest = network.at(-1)!
  const beforeReplay = await stats(request)
  const replay = await request.post(evalRequest.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': evalRequest.key!,
    },
    data: evalRequest.body,
  })
  expect(replay.status()).toBe(201)
  expect(await replay.json()).toEqual(secondEval)
  expect((await stats(request)).counts).toEqual(beforeReplay.counts)
  const conflict = await request.post(evalRequest.path, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192, 'localhost'),
      'Idempotency-Key': evalRequest.key!,
    },
    data: { ...(evalRequest.body as object), evaluationKind: 'economic' },
  })
  expect(conflict.status()).toBe(409)
  await p.getByLabel('새 평가 종류', { exact: true }).selectOption('economic')
  const beforeBlocked = await stats(request)
  await confirm(page, 'evaluation')
  await expect(p.getByRole('alert')).toContainText('HTTP 422')
  await expect(p.getByTestId('customer-material-blocked')).toContainText('outcomeDatasetRevisionId')
  expect((await stats(request)).counts).toEqual(beforeBlocked.counts)
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  await p.getByRole('button', { name: '처음 고정 자료·평가 조회', exact: true }).click()
  await expect(p.getByTestId('customer-material-past')).toContainText(first.value.payloadHash)
  await expect(p.getByTestId('customer-evaluation-past')).toContainText(firstEval.run.resultHash)
  expect(
    await (
      await request.get(
        `${base}/${first.review}/material-revisions/${first.value.id}?dataMode=customer`,
        { headers },
      )
    ).json(),
  ).toEqual(first.value)
  expect(
    await (
      await request.get(`${base}/${first.review}/evaluations/${firstEval.id}?dataMode=customer`, {
        headers,
      })
    ).json(),
  ).toEqual(firstEval)
  expect(await native(request, firstEval)).toEqual(firstNative)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByRole('alert')).toContainText('HTTP 404')
  await expect(p.getByTestId('customer-evaluation-fixed')).toHaveCount(0)
  await expect(p.getByLabel('자료 업무 ID', { exact: true })).toHaveCount(0)
  await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  const sourceId = secondNative.document!.inputManifest.evidenceBindings[0]!.source.id
  await request.post('/__ui-fixture/customer-material-control', {
    headers,
    data: { sourceId, purpose: 'process', permission: 'denied' },
  })
  const beforeDenied = await stats(request),
    denied = await request.post(evalRequest.path, {
      headers: {
        ...headers,
        Origin: enterpriseUiOrigin(3192, 'localhost'),
        'Idempotency-Key': evalRequest.key!,
      },
      data: evalRequest.body,
    })
  expect(denied.status()).toBe(422)
  expect((await stats(request)).counts).toEqual(beforeDenied.counts)
  expect(
    await (
      await request.get(`${base}/${first.review}/evaluations/${secondEval.id}?dataMode=customer`, {
        headers,
      })
    ).json(),
  ).toEqual(secondEval)
  await request.post('/__ui-fixture/customer-material-control', {
    headers,
    data: { sourceId, purpose: 'process', permission: 'allowed' },
  })
  await request.post('/__ui-fixture/customer-material-control', {
    headers,
    data: { sourceId, purpose: 'read', permission: 'denied' },
  })
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByRole('alert')).toContainText('현재 권한으로 이 자료를 확인할 수 없습니다.')
  const deniedDetails = p.locator('details').filter({ hasText: /\bHTTP 403\b/ })
  await deniedDetails.locator('summary').click()
  await expect(deniedDetails).toContainText(/\bHTTP 403\b/)
  await expect(p.getByTestId('customer-evaluation-fixed')).toHaveCount(0)
  expect(
    (
      await request.get(`${base}/${first.review}/evaluations/${secondEval.id}?dataMode=customer`, {
        headers,
      })
    ).status(),
  ).toBe(403)
  await request.post('/__ui-fixture/customer-material-control', {
    headers,
    data: { sourceId, purpose: 'read', permission: 'allowed' },
  })
  await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  await page.getByRole('link', { name: '서버 업무 요약으로 돌아가기', exact: true }).click()
  await page.waitForURL('**/screens/overview')
  await page.goBack()
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await p.getByTestId('customer-native-tca').scrollIntoViewIfNeeded()
  await page.screenshot({ path: resolve(output, 'material-mobile.png') })
  const final = await stats(request),
    transport = final.journal.filter((x: { path: string }) => x.path.startsWith(base))
  expect(
    transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  ).toBe(true)
  await writeFile(
    resolve(output, 'replacement-proof.json'),
    JSON.stringify(
      {
        scope:
          'customer mode synthetic fixed inputs; actual compiled Next/UoW/formal0046 isolatedPGlite; live customer deferred',
        first: first.value,
        firstEval,
        firstNative,
        externalValue,
        second: second.value,
        secondEval,
        secondNative,
        network,
        before: before.counts,
        after: final.counts,
        transport,
        checks: {
          cancelNoWrite: true,
          lostMaterialAckSameKeyBodyAfterReload: true,
          lostEvaluationAckSameKeyBodyAfterReload: true,
          repeatedClickOneCommand: true,
          cas409DraftPreserved: true,
          newNativeResult3: true,
          oldMaterialLinkRunUnchanged: true,
          sameKeyReplay: true,
          otherBody409: true,
          missingEconomic422NoWrite: true,
          currentMember404: true,
          currentSourceProcess422Read200: true,
          currentSourceRead403Recovery: true,
          revisit: true,
          back: true,
          mobile390: true,
        },
        wholeJ08:
          'Representative partial replacement PASS; original whole compound acceptance not promoted',
      },
      null,
      2,
    ) + '\n',
  )
})

test('J08 품질 일부 제출과 명시 제거는 미입수·합성 의존·과거 평가를 보존한다', async ({
  page,
  request,
}) => {
  test.skip(disabled, '활성 합성 writer 전용')
  test.setTimeout(180000)
  await mkdir(output, { recursive: true })
  const p = await create(page, 'OPS-MONTH')
  await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  await p.getByLabel('quality · 합성 측정 자료 · 서버 필드 확인', { exact: true }).check()
  await confirm(page, 'material')
  await expect(p.getByTestId('customer-material-fixed')).toContainText('quality.reviewMinutes')
  const first = await readMaterial(page, request)
  expect(first.value.requirements[0]!.providedFields).toEqual(['acceptedOutcomes'])
  expect(first.value.missingFields).toEqual(['quality.qualityPopulation', 'quality.reviewMinutes'])
  expect(first.value.syntheticDependency).toBe(true)
  await confirm(page, 'evaluation')
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('synthetic_dependent')
  const firstEval = await readEvaluation(page, request),
    firstNative = await native(request, firstEval)
  expect(firstNative.document?.result.total.status).toBe('unknown')
  await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('remove')
  await confirm(page, 'material')
  await expect(p.getByTestId('customer-material-fixed')).toContainText('generation 2')
  const removed = await readMaterial(page, request)
  expect(removed.value.requirements[0]!.materials).toEqual([])
  expect(removed.value.requirements[0]!.status).toBe('missing')
  expect(removed.value.missingFields).toEqual([
    'quality.qualityPopulation',
    'quality.acceptedOutcomes',
    'quality.reviewMinutes',
  ])
  expect(removed.value.unsubmittedRequirementKeys).toEqual(['quality'])
  await confirm(page, 'evaluation')
  await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('not_approved')
  const secondEval = await readEvaluation(page, request)
  expect(secondEval.run.runId).not.toBe(firstEval.run.runId)
  await p.getByRole('button', { name: '처음 고정 자료·평가 조회', exact: true }).click()
  await expect(p.getByTestId('customer-material-past')).toContainText(first.value.payloadHash)
  expect(await native(request, firstEval)).toEqual(firstNative)
  await writeFile(
    resolve(output, 'quality-removal-proof.json'),
    JSON.stringify(
      {
        first: first.value,
        firstEval,
        firstNative,
        removed: removed.value,
        secondEval,
        checks: {
          partialAcceptedOutcomesOnlyQualityPopulationReviewMinutesMissing: true,
          syntheticDependencyTrue: true,
          explicitEmptyRemoval: true,
          unsubmittedMissingMaintained: true,
          newRun: true,
          oldNativeRunUnchanged: true,
          approvalNotApproved: true,
        },
        scope: 'synthetic customer-mode typed native sources; no live customer',
      },
      null,
      2,
    ) + '\n',
  )
})
