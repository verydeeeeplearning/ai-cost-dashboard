import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import {
  decisionBrowserData,
  BROWSER_MODEL_ID,
  BROWSER_GROQ_INPUT_PRICE,
} from '../support/decision-browser-data'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { priceRevisionInput } from '../support/price-revision'

test.skip(
  process.env.DECISION_HTTP_E2E !== '1',
  '고정 HTTP 자료로 실제 브라우저를 검증할 때 실행한다.',
)

async function fixture(page: Page) {
  const f = await decisionBrowserData()
  await page.route('**/api/catalog/**', async (route) => {
    const url = new URL(route.request().url())
    const body =
      url.pathname === '/api/catalog/current'
        ? f.current
        : url.pathname.endsWith('/data')
          ? f.data
          : { items: [{ releaseId: f.releaseId, publishedAt: '2026-10-02T00:00:00Z' }] }
    await route.fulfill({ json: body })
  })
  await page.route('**/api/model-performance/**', async (route) => {
    const body = route.request().url().endsWith('/status')
      ? {
          snapshotId: f.snapshot.snapshotId,
          scope: { kind: 'public' },
          current: true,
          withdrawal: null,
        }
      : f.snapshot
    await route.fulfill({ json: body })
  })
  return f
}

test('미분류 최신 모델의 수집 가격은 목록과 비교에 표시하고 적용일·계산 가격을 추정하지 않는다', async ({
  page,
}) => {
  const f = await fixture(page)
  const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
  const observations = (['input_token', 'output_token'] as const).map((dimension, index) => {
    const original = priceRevisionInput({
      id: `55555555-5555-4555-8555-${String(index + 1).padStart(12, '0')}`,
      modelId: BROWSER_MODEL_ID,
      provider: 'OpenRouter',
      channel: 'openrouter',
      dimension,
      rate: index === 0 ? '0.000002' : '0.00001',
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
    })
    const { id: _id, contentHash: _hash, ...payload } = original
    return {
      price: { ...original, contentHash: hash(payload) },
      evidence: [
        {
          id: 'evidence-one',
          sourceUrl: 'https://openrouter.ai/api/v1/models',
          observedAt: '2026-10-03T00:46:56.882Z',
          rawHash: 'b'.repeat(64),
        },
      ],
    }
  })
  const document = { releaseId: f.releaseId, scope: { kind: 'public' }, observations }
  const prices = { ...document, contentHash: hash(document) }
  const referenceRevisionIds = [
    f.data.modelRevisions[0]!.modelRevisionId,
    ...observations.map((row) => row.price.id),
  ]
  const manifest = { ...f.data.manifest, referenceRevisionIds }
  const releaseDocument = {
    ...f.data.releaseDocument,
    deploymentOptions: f.data.releaseDocument.deploymentOptions.filter(
      (row) => row.id !== 'browser-api-source',
    ),
    publication: { ...f.data.releaseDocument.publication, referenceRevisionIds },
  }
  const modelCatalogDocument = {
    ...f.data.modelCatalogDocument,
    models: f.data.modelCatalogDocument.models.map((model) =>
      model.id === BROWSER_MODEL_ID ? { ...model, qualityTier: null, weights: null } : model,
    ),
  }
  const data = {
    ...f.data,
    manifest,
    releaseDocument,
    modelCatalogDocument,
    contentHashes: {
      ...f.data.contentHashes,
      manifest: hash(manifest),
      release: hash(releaseDocument),
      catalog: hash(modelCatalogDocument),
    },
  }
  await page.route('**/api/catalog/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    await route.fulfill({
      json: path.endsWith('/prices')
        ? prices
        : path.endsWith('/data')
          ? data
          : path === '/api/catalog/current'
            ? f.current
            : { items: [{ releaseId: f.releaseId }] },
    })
  })
  await page.goto('/catalog')
  const row = page
    .getByRole('table', { name: '모델 목록' })
    .getByRole('row')
    .filter({ hasText: 'Browser Alpha' })
  await expect(row).toContainText('$2')
  await expect(row).toContainText('$10')
  await expect(row).toContainText('수집 가격')
  await expect(row).not.toContainText('기록 없음')
  await row.getByRole('button', { name: 'Browser Alpha' }).click()
  const detail = page.getByRole('region', { name: 'Browser Alpha' })
  await expect(detail).toContainText('OpenRouter')
  await expect(detail).toContainText('가격 적용일 미확인')
  await expect(detail).toContainText('견적 자동 적용 제외')
  await expect(detail).toContainText('https://openrouter.ai/api/v1/models')
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/models'),
    page.getByRole('link', { name: '대안 비교', exact: true }).click(),
  ])
  const performance = page
    .getByRole('table', { name: '모델별 성능과 비용' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Browser Alpha', exact: true }) })
  await expect(performance).toContainText('$2')
  await expect(performance).toContainText('$10')
  await expect(performance).toContainText('수집 가격')
  await expect(performance).toContainText('계산 조건 확인 필요')
})

test('개별 공급 가격·기준 변경 취소·고정 성능 채택이 보고서와 결과 2에 일치한다', async ({
  page,
}) => {
  const f = await fixture(page)
  const input = createDefaultScenario(
    scopedReleaseOf(parseReferenceRelease(f.data.releaseDocument)),
  )
  const encoded = Buffer.from(JSON.stringify({ version: 1, scenario: input })).toString('base64url')
  await page.goto(`/models?s=${encoded}`)
  const table = page.getByRole('table', { name: '모델별 성능과 비용' })
  await expect(table).toBeVisible()
  const row = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Browser Alpha', exact: true }) })
  await row.getByRole('button', { name: '후보에 추가' }).click()
  const before = new URL(page.url()).searchParams.get('s')!
  expect(JSON.parse(Buffer.from(before, 'base64url').toString()).scenario).toEqual(input)
  await row.getByRole('button', { name: 'Groq · native_api 기준으로 변경' }).click()
  await expect(page.getByRole('alertdialog', { name: '비교 기준 변경' })).toBeVisible()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  expect(new URL(page.url()).searchParams.get('s')).toBe(before)
  await row.getByRole('button', { name: /Groq · native_api 적용/ }).click()
  await expect(page.getByText(/업무.*Groq.*적용했다/)).toBeVisible()
  const chosen = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  expect(chosen.apiOptions[0]).toMatchObject({
    modelId: BROWSER_MODEL_ID,
    sourceOptionId: 'browser-api-source',
  })
  expect(chosen.baselineSelection).toEqual(input.baselineSelection)
  await row.getByRole('button', { name: '성능 근거 채택' }).click()
  await expect(page.getByText(/선택한 고정 성능 근거를 채택했다/)).toBeVisible()
  await page
    .getByRole('navigation', { name: '화면' })
    .getByText('분석 도구', { exact: true })
    .click()
  await page.getByRole('link', { name: '검토 보고서', exact: true }).click()
  await expect(page.getByText('채택한 모델 성능 근거')).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON 내보내기' }).click()
  const download = await downloadPromise
  const document = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(document.version).toBe(2)
  expect(document.decisionEvidence.apiOptions[0].modelId).toBe(BROWSER_MODEL_ID)
  expect(document.decisionEvidence.modelPerformance[0].snapshotHash).toBe(f.snapshot.contentHash)
  expect(
    document.decisionEvidence.priceApplications.some((item: { resolvedPrices: { id: string }[] }) =>
      item.resolvedPrices.some((price) => price.id === BROWSER_GROQ_INPUT_PRICE),
    ),
  ).toBe(true)
})

test('부분 초안에 개별 API를 먼저 적용하고 최초 기준을 확인한 뒤 같은 가격으로 전체 계산한다', async ({
  page,
}) => {
  const f = await fixture(page)
  await page.goto('/workloads')
  await page.getByRole('combobox', { name: '견적 방식', exact: true }).selectOption('enterprise')
  await page.getByRole('combobox', { name: '단가 조건', exact: true }).selectOption('on_demand')
  await page.getByRole('button', { name: '표 보기', exact: true }).click()
  for (const field of await page.getByRole('textbox', { name: /년차 직원 수/ }).all())
    await field.fill('100')
  for (const field of await page.getByRole('textbox', { name: /참여율\(%\)/ }).all())
    await field.fill('50')
  for (const button of await page.getByRole('button', { name: /참고값 적용$/ }).all())
    await button.click()
  await page.getByRole('link', { name: '조건으로 후보 비교', exact: true }).click()
  const row = page
    .getByRole('table', { name: '모델별 성능과 비용' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Browser Alpha', exact: true }) })
  await row.getByRole('button', { name: /Groq · native_api 적용/ }).click()
  await expect(page.getByText(/업무.*Groq.*적용했다/)).toBeVisible()
  expect(new URL(page.url()).searchParams.has('s')).toBe(false)
  await page.getByRole('link', { name: '업무·조건', exact: true }).click()
  const work = page.getByRole('combobox', { name: '대상 업무', exact: true })
  await expect(work).toBeVisible()
  const ids = await work
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
  for (const id of ids) {
    await work.selectOption(id)
    const select = page.getByRole('combobox', { name: /기준자료 대안 선택$/ })
    if ((await select.inputValue()) !== '') continue
    await select.selectOption((await select.locator('option').nth(1).getAttribute('value'))!)
  }
  await page.getByRole('button', { name: '최초 기준 조합 설정', exact: true }).click()
  await page.getByRole('button', { name: '현재 선택을 기준으로 설정', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.has('s')).toBe(true)
  const scenario = JSON.parse(
    Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
  ).scenario
  expect(scenario.schemaVersion).toBe(6)
  expect(scenario.apiOptions[0].modelId).toBe(BROWSER_MODEL_ID)
  expect(scenario.selection).toEqual(scenario.baselineSelection)
  expect(scenario.references.vendorPriceSelections[0].priceRevisionId).toBe(
    BROWSER_GROQ_INPUT_PRICE,
  )
  expect(scenario.releaseId).toBe(f.releaseId)
})
