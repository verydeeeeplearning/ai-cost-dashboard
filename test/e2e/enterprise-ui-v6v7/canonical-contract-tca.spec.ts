import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { timelineFixture } from '../../support/contract-transition-fixture'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type { ContractFields } from '@/application/enterprise/use-cases/investments'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'
import type { EnterpriseWire } from '@/infrastructure/api-client/enterprise-wire'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
const headers = {
  Authorization: 'Bearer synthetic-session',
  Origin: enterpriseUiOrigin(3193, 'localhost'),
  'x-ui-next-http': '1',
}
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
const out = resolve(enterpriseUiOutputRoot('.data/canonical-not-enabled'))
test.skip(
  process.env.ENTERPRISE_UI_NEXT_HTTP !== 'true',
  '격리 Next·합성 SQL 전용 설정에서 실행합니다.',
)
async function json(request: APIRequestContext, path: string) {
  const r = await request.get(path, { headers })
  expect(r.status(), await r.text()).toBe(200)
  return r.json()
}
async function control(request: APIRequestContext, body: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data: body })
  expect(r.status(), await r.text()).toBe(200)
}
async function contract(request: APIRequestContext, index: number) {
  const item = timelineFixture().change[index]!.contract
  const fields: ContractFields = {
    name: index === 0 ? '합성 유지 계약' : '합성 전환 계약',
    counterparty: item.counterparty,
    status: item.status,
    currency: item.currency,
    effectivePeriod: item.effectivePeriod,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: item.termination,
    recognitionPolicyRevisionId: null,
    evidence: item.evidence,
    paymentEvents: item.paymentEvents.map((e) => ({
      id: e.id,
      at: e.at,
      amount: e.amount,
      kind: e.kind,
      paymentStatus: e.paymentStatus,
      confidence: e.confidence,
      evidence: e.evidence,
    })),
  }
  const create = await request.post(`${base}/commercial-contracts`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { dataMode: 'demo', fields: investmentToJson(fields) },
  })
  expect(create.status(), await create.text()).toBe(201)
  const initial = (await create.json()) as InvestmentServerView
  const revision = initial.revision as Extract<
    InvestmentServerView['revision'],
    { paymentEvents: readonly unknown[] }
  >
  const body = {
    dataMode: 'demo',
    expectedRevisionId: revision.id,
    expectedGeneration: initial.identity.generation,
    fields: {
      method: 'calendar_days',
      lines: revision.paymentEvents.map((e) => ({
        cashEventId: e.id,
        servicePeriod: revision.effectivePeriod,
        inclusion: 'included',
        exclusionReason: null,
      })),
    },
  }
  const key = randomUUID()
  const saved = await request.post(
    `${base}/contracts/${initial.identity.id}/recognition-policies`,
    {
      headers: { ...headers, 'Idempotency-Key': key },
      data: body,
    },
  )
  expect(saved.status(), await saved.text()).toBe(201)
  const view = (await json(
    request,
    `${base}/commercial-contracts/${initial.identity.id}?dataMode=demo`,
  )) as InvestmentServerView
  const fixed = view.revision as typeof revision
  expect(
    fixed.paymentEvents.map((e) => ({
      id: e.id,
      at: e.at,
      amount: e.amount,
      paymentStatus: e.paymentStatus,
    })),
  ).toEqual(
    revision.paymentEvents.map((e) => ({
      id: e.id,
      at: e.at,
      amount: e.amount,
      paymentStatus: e.paymentStatus,
    })),
  )
  expect(fixed.recognitionPolicyRevisionId).toBeTruthy()
  const policy = (await json(
    request,
    `${base}/contract-recognition-policies/${fixed.recognitionPolicyRevisionId}?dataMode=demo&contractRevisionId=${fixed.id}`,
  )) as EnterpriseWire<ContractTransitionRecognitionRevision>
  expect(policy.contractRevision.revisionId).toBe(fixed.id)
  return { view, policy, initial }
}
async function readTca(page: Page, id: string) {
  await page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' }).fill(id)
  await page.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }).click()
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
}
test('canonical S07: 실제 정책 저장·네 지표·정정·취소·재방문·모바일', async ({ page, request }) => {
  await mkdir(out, { recursive: true })
  const a = await contract(request, 0),
    b = await contract(request, 1)
  const packets: unknown[] = []
  page.on('response', async (r) => {
    if (r.url().endsWith('/contract-transition-previews') && r.ok()) packets.push(await r.json())
  })
  await page.goto(`/enterprise/synthetic-server/screens/contracts?contract=${a.view.identity.id}`)
  await expect(page.getByRole('textbox', { name: '유지 계약 고정 개정' })).toHaveValue(
    a.view.revision.id,
  )
  await expect(page.getByText(/고정 지급 사건\s+2건/)).toBeVisible()
  await page.getByRole('textbox', { name: '전환 계약 ID' }).fill(b.view.identity.id)
  await page.getByRole('textbox', { name: '전환 계약 고정 개정' }).fill(b.view.revision.id)
  await page.getByRole('button', { name: '전환 영향 미리보기' }).click()
  await expect(page.getByTestId('transition-cash')).toContainText('6,100,000')
  await expect(page.getByTestId('transition-period-cost')).toContainText('6,100,000')
  await expect(page.getByTestId('transition-overlap')).toContainText('1416')
  await page.screenshot({ path: resolve(out, 'contract-fixed.png'), fullPage: true })
  await page.getByRole('textbox', { name: '전환 시점 (ISO)' }).fill('2026-02-01T00:00:00Z')
  await expect(page.getByTestId('transition-cash')).toContainText('2,100,000')
  await expect(page.getByTestId('transition-period-cost')).toContainText('2,894,915')
  await expect(page.getByTestId('transition-overlap')).toContainText('672')
  await expect(page.getByTestId('transition-obligations')).toContainText('2,100,000')
  await page.getByRole('textbox', { name: '전환 시점 (ISO)' }).fill('2026-02-02T00:00:00Z')
  await expect(page.getByTestId('transition-cash')).toContainText('PAYMENT_TIMING_UNCONFIRMED')
  await expect(page.getByTestId('transition-overlap')).toContainText('648')
  // Real browser delay keeps the actual server request intact and checks repeated-click cancellation.
  let started!: () => void, release!: () => void
  const pending = new Promise<void>((resolve) => {
      started = resolve
    }),
    gate = new Promise<void>((resolve) => {
      release = resolve
    })
  await page.route(
    '**/contract-transition-previews',
    async (route) => {
      started()
      await gate
      await route.continue().catch(() => {})
    },
    { times: 1 },
  )
  await page.getByRole('button', { name: '전환 영향 미리보기' }).dblclick()
  await pending
  await page.getByRole('button', { name: '미리보기 취소' }).click()
  release()
  await expect(page.getByTestId('contract-transition-result')).toHaveCount(0)
  await page.getByRole('button', { name: '전환 영향 미리보기' }).click()
  await expect(page.getByTestId('transition-overlap')).toContainText('648')
  await page.goto('/enterprise/synthetic-server/screens/resources')
  await page.goBack()
  await expect(page.getByRole('textbox', { name: '유지 계약 고정 개정' })).toHaveValue(
    a.view.revision.id,
  )
  await page.reload()
  await expect(page.getByRole('textbox', { name: '유지 계약 고정 개정' })).toHaveValue(
    a.view.revision.id,
  )
  await page.getByRole('textbox', { name: '전환 계약 ID' }).fill(b.view.identity.id)
  await page.getByRole('textbox', { name: '전환 계약 고정 개정' }).fill(b.view.revision.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '전환 영향 미리보기' }).click()
  await expect(page.getByTestId('transition-cash')).toContainText('6,100,000')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: resolve(out, 'contract-mobile.png'), fullPage: true })
  expect(JSON.stringify(packets)).toContain(a.policy.payloadHash)
  expect(JSON.stringify(packets)).toContain(b.policy.payloadHash)
  for (const packet of packets)
    expect(packet).toMatchObject({ persisted: false, authorizationCreated: false })
  const again = (await json(
    request,
    `${base}/commercial-contracts/${a.view.identity.id}?dataMode=demo`,
  )) as InvestmentServerView
  expect(again.revision).toEqual(a.view.revision)
  await writeFile(
    resolve(out, 'contract-evidence.json'),
    JSON.stringify(
      { scope: 'actual canonical Next+API+new migrated memory SQL / synthetic', a, b, packets },
      null,
      2,
    ),
  )
})
test('canonical TC/CSV: 고정 저장·drawer·실제 full/restricted 파일·현재 권한·뒤로·모바일', async ({
  page,
  request,
}) => {
  await mkdir(out, { recursive: true })
  const before = await json(request, '/__ui-fixture/stats'),
    oldRun = before.initialRunId
  const oldView = (await json(
    request,
    `${base}/tca-evaluations/${oldRun}?dataMode=demo`,
  )) as TcaEvaluationView
  await page.goto('/enterprise/synthetic-server/screens/economics')
  await page.getByRole('textbox', { name: 'TC 검토 이름' }).fill(`canonical-${randomUUID()}`)
  await page.getByRole('button', { name: '서버 TC 미리보기' }).click()
  await expect(page.getByRole('button', { name: '서버 TC 고정 저장' })).toBeEnabled()
  await page.getByRole('button', { name: '서버 TC 고정 저장' }).click()
  await page
    .getByRole('dialog', { name: '서버 TC 고정 저장 확인' })
    .getByRole('button', { name: '고정 취소' })
    .click()
  expect((await json(request, '/__ui-fixture/stats')).counts.tca).toBe(before.counts.tca)
  await page.getByRole('button', { name: '서버 TC 고정 저장' }).click()
  await page
    .getByRole('dialog', { name: '서버 TC 고정 저장 확인' })
    .getByRole('button', { name: '고정 저장 확인' })
    .click()
  const input = page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })
  await expect(input).not.toHaveValue('')
  const run = await input.inputValue()
  expect(run).not.toBe(oldRun)
  await readTca(page, run)
  const original = (await json(
    request,
    `${base}/tca-evaluations/${run}?dataMode=demo`,
  )) as TcaEvaluationView
  const binding = original.document!.inputManifest.evidenceBindings[0]!
  const row = original.document!.result.rows.find(
    (x) => x.lineRevisionId === binding.lineRevisionId,
  )!
  const amount = page.getByRole('button', { name: new RegExp(`금액 근거 · ${row.sourceLineKey}`) })
  await amount.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '비용 행 고정 근거' })
  await expect(dialog.getByRole('heading', { name: '비용 행 고정 근거', level: 3 })).toBeFocused()
  const source = dialog.getByRole('button', { name: `고정 원천 조회 · ${binding.evidence.id}` })
  await source.click()
  await expect(dialog).toContainText('현재 read 확인')
  await dialog.getByRole('button', { name: '비용 근거로 돌아가기' }).click()
  await expect(source).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(amount).toBeFocused()
  const fullEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }).click()
  const full = await fullEvent,
    fullPath = resolve(out, 'full.csv')
  await full.saveAs(fullPath)
  const fullText = await readFile(fullPath, 'utf8')
  expect(fullText).toContain(original.fingerprint)
  await expect(page.getByRole('textbox', { name: '서버 CSV 본문' })).toHaveCount(0)
  await page.reload()
  await expect(input).toHaveValue(run)
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  await page.goto('/enterprise/synthetic-server/screens/resources')
  await page.goBack()
  await expect(input).toHaveValue(run)
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  await control(request, { state: 'withdrawn' })
  await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  await expect(page.getByRole('dialog')).toContainText('원천 상태 withdrawn')
  await page.keyboard.press('Escape')
  expect((await json(request, `${base}/tca-evaluations/${run}?dataMode=demo`)).document).toEqual(
    original.document,
  )
  await control(request, { permissions: { read: 'denied' } })
  await page.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }).click()
  await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' })).toBeDisabled()
  const forbidden = await request.post(`${base}/tca-evaluations/${run}/export`, {
    headers,
    data: { dataMode: 'demo', expectedFingerprint: original.fingerprint, projection: 'full' },
  })
  expect(forbidden.status(), await forbidden.text()).toBe(403)
  const restrictedEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '고정 TC 제한 메타 CSV 다운로드' }).click()
  const restricted = await restrictedEvent,
    restrictedPath = resolve(out, 'restricted.csv')
  await restricted.saveAs(restrictedPath)
  const restrictedText = await readFile(restrictedPath, 'utf8')
  expect(restrictedText).toContain(run)
  expect(restrictedText).not.toContain(row.sourceLineKey)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: resolve(out, 'tca-restricted-mobile.png'), fullPage: true })
  const masked = (await json(
    request,
    `${base}/tca-evaluations/${run}?dataMode=demo`,
  )) as TcaEvaluationView
  expect(masked).toMatchObject({ access: 'restricted', document: null, sourceWarnings: [] })
  await control(request, { permissions: { read: 'allowed' } })
  expect((await json(request, `${base}/tca-evaluations/${oldRun}?dataMode=demo`)).document).toEqual(
    oldView.document,
  )
  const after = await json(request, '/__ui-fixture/stats')
  expect(after.counts.tca).toBe(before.counts.tca + 1)
  await writeFile(
    resolve(out, 'tca-evidence.json'),
    JSON.stringify(
      {
        scope:
          'actual canonical Next+API+new memory SQL/synthetic; file export idempotencyExempt, no durable replay claim',
        run,
        original,
        masked,
        fullFileName: full.suggestedFilename(),
        restrictedFileName: restricted.suggestedFilename(),
        before: before.counts,
        after: after.counts,
      },
      null,
      2,
    ),
  )
})
