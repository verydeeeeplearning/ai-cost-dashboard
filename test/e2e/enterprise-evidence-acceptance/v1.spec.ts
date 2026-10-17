import { test, expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'
import { randomUUID, createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import {
  enterpriseUiOrigin,
  enterpriseUiArtifactPath,
} from '../../support/enterprise-ui-runtime-paths'

// 실제 localhost TCP HTTP → production route/UoW → 디스크 PGlite와 실제 Chromium을 사용한다.
// 인증 identity만 합성이며 fixture 제어 경로는 제품 API의 수용 증거로 세지 않는다.
const origin = enterpriseUiOrigin(3181)
const headers = { Authorization: 'Bearer synthetic-session', Origin: origin }
const output = enterpriseUiArtifactPath('.data/evidence-acceptance-v1-v2/browser-evidence')
const amounts = ['4000000', '3000000', '10000000', '7800']
const rawCanary = '시험용 원문입니다. 실제 외부 계약이나 이용 조건이 아닙니다.'
type Target = {
  scope: { organizationId: string; dataMode: 'demo' }
  kind: 'portfolio'
  runId: string
  expectedFingerprint: string
  returnPath: string
}
type Receipt = {
  id: string
  organizationId: string
  dataMode: string
  contentHash: string
  fixed: { fingerprint: string }
  outputPolicy: { projection: string }
}
type Stats = {
  reviewTarget: Target
  counts: Record<string, number> & { receipts: number; artifacts: number; completed_keys: number }
  journal: readonly Record<string, unknown>[]
  bootstrap: {
    serviceId: string
    operatingService: { service: { id: string } }
    definitionFields: Record<string, unknown>
    measurement: { fields: Record<string, unknown>; sourceText: string; sourceLocation: string }
  }
}
async function stats(request: APIRequestContext): Promise<Stats> {
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  return r.json()
}
async function control(request: APIRequestContext, data: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status(), await r.text()).toBe(200)
}
function root(t: Target, organizationId = t.scope.organizationId) {
  return `/api/organizations/${organizationId}/enterprise`
}
function reportPath(t: Target, projection: 'full' | 'restricted' = 'full') {
  return `${root(t)}/reviews/portfolio/${t.runId}?${new URLSearchParams({
    dataMode: 'demo',
    projection,
    expectedFingerprint: t.expectedFingerprint,
  })}`
}
function body(t: Target, projection: 'full' | 'restricted' = 'full', artifactFormat = 'csv') {
  return {
    dataMode: 'demo',
    logicalCommandId: randomUUID(),
    kind: 'portfolio',
    runId: t.runId,
    expectedFingerprint: t.expectedFingerprint,
    projection,
    artifactFormat,
    returnPath: t.returnPath,
  }
}
async function create(
  request: APIRequestContext,
  t: Target,
  command = body(t),
  key = randomUUID(),
) {
  return request.post(`${root(t)}/review-exports`, {
    headers: { ...headers, 'Idempotency-Key': key },
    data: command,
  })
}
async function make(
  request: APIRequestContext,
  t: Target,
  projection: 'full' | 'restricted' = 'full',
  format = 'csv',
) {
  const command = body(t, projection, format),
    key = randomUUID(),
    response = await create(request, t, command, key)
  expect(response.status(), await response.text()).toBe(201)
  return { receipt: (await response.json()) as Receipt, command, key }
}
async function download(request: APIRequestContext, t: Target, id: string, auth = true) {
  return request.get(`${root(t)}/review-exports/${id}/download?dataMode=demo`, {
    ...(auth ? { headers } : {}),
  })
}
function noCanary(text: string) {
  expect(text).not.toContain(rawCanary)
  for (const amount of amounts) expect(text.replaceAll(',', '')).not.toContain(amount)
}
async function denied(response: APIResponse, expected: number) {
  expect(response.status(), await response.text()).toBe(expected)
  noCanary(await response.text())
}
async function evidence(page: Page, request: APIRequestContext, name: string, facts: unknown) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify({ facts, stats: await stats(request) }, null, 2),
  )
}
function href(t: Target, receipt: Receipt) {
  return (
    '/enterprise/synthetic-server/review-output?' +
    new URLSearchParams({
      organizationId: t.scope.organizationId,
      kind: t.kind,
      runId: t.runId,
      fingerprint: t.expectedFingerprint,
      exportId: receipt.id,
    })
  )
}
test.beforeEach(async ({ request }) => {
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
    role: 'admin',
    memberStatus: 'active',
    failure: false,
    rendererDisabled: false,
  })
})
test('V1: 민감 금액 양성 대조와 제한 CSV·PDF·화면 및 비인증 공유의 비노출', async ({
  page,
  request,
}) => {
  const t = (await stats(request)).reviewTarget
  const full = await make(request, t),
    fullFile = await download(request, t, full.receipt.id)
  expect(fullFile.status()).toBe(200)
  const positiveText = await fullFile.text()
  expect(positiveText).toContain('10000000')
  expect(fullFile.headers()['cache-control']).toBe('private, no-store')
  const restricted = await make(request, t, 'restricted'),
    privateFile = await download(request, t, restricted.receipt.id)
  expect(privateFile.status()).toBe(200)
  noCanary(await privateFile.text())
  expect(privateFile.headers()['cache-control']).toBe('private, no-store')
  await denied(await download(request, t, full.receipt.id, false), 401)
  const shareBody = {
    dataMode: 'demo',
    logicalCommandId: randomUUID(),
    exportId: full.receipt.id,
    expectedContentHash: full.receipt.contentHash,
  }
  const shared = await request.post(`${root(t)}/review-shares`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: shareBody,
  })
  expect(shared.status(), await shared.text()).toBe(201)
  const share = await shared.json()
  await denied(await request.get(`${root(t)}/review-shares/${share.id}?dataMode=demo`), 401)
  await denied(
    await request.get(`${root(t)}/review-shares/${share.id}/download?dataMode=demo`),
    401,
  )
  const restrictedPdf = await make(request, t, 'restricted', 'pdf'),
    pdf = await download(request, t, restrictedPdf.receipt.id),
    bytes = await pdf.body()
  expect(pdf.status()).toBe(200)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(restrictedPdf.receipt.contentHash)
  await mkdir(output, { recursive: true })
  await writeFile(`${output}/restricted.pdf`, bytes)
  const fullPdf = await make(request, t, 'full', 'pdf'),
    fullPdfResponse = await download(request, t, fullPdf.receipt.id)
  expect(fullPdfResponse.status()).toBe(200)
  await writeFile(`${output}/full-positive.pdf`, await fullPdfResponse.body())
  const decodePdf = (file: string) =>
    execFileSync(
      'C:/Users/aquap/AppData/Local/Programs/Python/Python312/python.exe',
      [
        '-X',
        'utf8',
        '-c',
        'import fitz,sys; doc=fitz.open(sys.argv[1]); print(chr(10).join(p.get_text() for p in doc))',
        resolve(file),
      ],
      { encoding: 'utf8' },
    )
  const decodedRestricted = decodePdf(`${output}/restricted.pdf`),
    decodedPositive = decodePdf(`${output}/full-positive.pdf`)
  expect(decodedPositive.replaceAll(',', '')).toContain('10000000')
  noCanary(decodedRestricted)
  await writeFile(`${output}/restricted-pdf-text.txt`, decodedRestricted)
  await writeFile(`${output}/full-positive-pdf-text.txt`, decodedPositive)
  await writeFile(`${output}/restricted.csv`, await privateFile.body())
  await page.goto(href(t, restricted.receipt))
  await expect(page.getByTestId('server-review-report')).toBeVisible()
  noCanary(await page.locator('main').innerText())
  const storage = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))
  noCanary(storage)
  await evidence(page, request, '01-restricted-output', {
    positiveCanary: '10000000',
    restrictedCsvHash: restricted.receipt.contentHash,
    restrictedPdfHash: restrictedPdf.receipt.contentHash,
    pdfScanScope: 'actual PDF bytes hash and PyMuPDF decoded text with full positive control',
    anonymousShareStatus: 401,
    fixtureIdentity: 'synthetic session; production current-access and source-rights',
  })
})
test('V1: 성공 뒤 권리 회수는 저장 파일·고정 hash를 보존하고 GET·download·replay·화면 캐시를 차단한다', async ({
  page,
  request,
}) => {
  const t = (await stats(request)).reviewTarget,
    made = await make(request, t),
    beforeFile = await download(request, t, made.receipt.id),
    beforeBytes = await beforeFile.body()
  await page.goto(href(t, made.receipt))
  await expect(page.getByTestId('server-review-report')).toBeVisible()
  expect((await request.get(reportPath(t), { headers })).status()).toBe(200)
  const before = await stats(request)
  await control(request, { permissions: { internal_report: 'denied' } })
  await denied(await download(request, t, made.receipt.id), 403)
  await denied(await create(request, t, made.command, made.key), 403)
  await denied(
    await request.get(`${root(t)}/review-exports/${made.receipt.id}?dataMode=demo`, { headers }),
    403,
  )
  await page.getByRole('button', { name: '현재 권한으로 출력 다시 조회', exact: true }).click()
  await expect(page.locator('p[role=alert]')).toHaveText(
    '현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요.',
  )
  noCanary(await page.locator('main').innerText())
  await expect(page.getByTestId('export-receipt')).toHaveCount(0)
  const after = await stats(request)
  expect(after.counts).toEqual(before.counts)
  await evidence(page, request, '02-rights-revoked', {
    before: before.counts,
    after: after.counts,
    receipt: made.receipt,
  })
  await control(request, { permissions: { internal_report: 'allowed' } })
  const restored = await download(request, t, made.receipt.id)
  expect(restored.status()).toBe(200)
  expect(await restored.body()).toEqual(beforeBytes)
  expect(createHash('sha256').update(beforeBytes).digest('hex')).toBe(made.receipt.contentHash)
})
test('V1: 역할 네 종류와 원천 이용권의 교집합을 실제 HTTP에서 확인한다', async ({ request }) => {
  const t = (await stats(request)).reviewTarget,
    cases: Record<string, unknown>[] = []
  for (const role of ['admin', 'budget_approver', 'editor', 'viewer']) {
    for (const permission of ['allowed', 'denied', 'unconfirmed'] as const) {
      await control(request, {
        role,
        permissions: { read: 'allowed', process: 'allowed', internal_report: permission },
      })
      const response = await request.get(reportPath(t), { headers }),
        expected =
          ['admin', 'budget_approver'].includes(role) && permission === 'allowed' ? 200 : 403
      expect(response.status(), `${role}/${permission}: ${await response.text()}`).toBe(expected)
      if (expected !== 200) noCanary(await response.text())
      const reduced = await request.get(reportPath(t, 'restricted'), { headers })
      expect(reduced.status(), await reduced.text()).toBe(200)
      noCanary(await reduced.text())
      cases.push({
        role,
        sourceInternalReport: permission,
        fullStatus: response.status(),
        restrictedStatus: reduced.status(),
      })
    }
  }
  await mkdir(output, { recursive: true })
  await writeFile(`${output}/03-role-rights-matrix.json`, JSON.stringify(cases, null, 2))
})
test('V1: 동일 명령 replay·본문 충돌·fingerprint와 조직/mode 은폐는 저장 수를 보존한다', async ({
  request,
}) => {
  const t = (await stats(request)).reviewTarget,
    before = await stats(request),
    made = await make(request, t)
  const replay = await create(request, t, made.command, made.key)
  expect(replay.status()).toBe(201)
  expect(await replay.json()).toEqual(made.receipt)
  const logicalReplay = await create(request, t, made.command)
  expect(logicalReplay.status()).toBe(201)
  expect(await logicalReplay.json()).toEqual(made.receipt)
  await denied(
    await create(request, t, { ...made.command, projection: 'restricted' }, made.key),
    409,
  )
  await denied(await create(request, t, { ...body(t), expectedFingerprint: 'f'.repeat(64) }), 409)
  const other = '00000000-0000-4000-8000-000000000202'
  const crossExisting = await request.get(
      `${root(t, other)}/review-exports/${made.receipt.id}/download?dataMode=demo`,
      { headers },
    ),
    crossMissing = await request.get(
      `${root(t, other)}/review-exports/${randomUUID()}/download?dataMode=demo`,
      { headers },
    )
  await denied(crossExisting, 404)
  await denied(crossMissing, 404)
  expect((await crossExisting.json()).code).toBe((await crossMissing.json()).code)
  await denied(
    await request.get(`${root(t)}/review-exports/${made.receipt.id}/download?dataMode=customer`, {
      headers,
    }),
    404,
  )
  const after = await stats(request)
  expect(after.counts.receipts - before.counts.receipts).toBe(1)
  expect(after.counts.artifacts - before.counts.artifacts).toBe(1)
  await mkdir(output, { recursive: true })
  await writeFile(
    `${output}/04-isolation-idempotency.json`,
    JSON.stringify(
      {
        receipt: made.receipt,
        before: before.counts,
        after: after.counts,
        crossStatuses: [crossExisting.status(), crossMissing.status()],
      },
      null,
      2,
    ),
  )
})
test('V1: 시연 측정 계획을 저장하고 보호 서버 결과 정의의 역할을 별도 검사한다', async ({
  request,
  page,
}) => {
  const s = await stats(request),
    t = s.reviewTarget
  await control(request, { role: 'editor' })
  const saved = await request.post(
    `${root(t)}/services/${s.bootstrap.operatingService.service.id}/outcomes`,
    {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {
        dataMode: 'demo',
        kind: 'outcome_definition',
        fields: s.bootstrap.definitionFields,
        parentRevisionId: null,
      },
    },
  )
  const editorBody = await saved.json()
  await denied(await request.get(reportPath(t), { headers }), 403)
  const imported = await request.post(`${root(t)}/measurement-imports`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { dataMode: 'demo', ...s.bootstrap.measurement },
  })
  await denied(imported, 403)
  await control(request, { role: 'admin' })
  const adminSaved = await request.post(
    `${root(t)}/services/${s.bootstrap.operatingService.service.id}/outcomes`,
    {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {
        dataMode: 'demo',
        kind: 'outcome_definition',
        fields: s.bootstrap.definitionFields,
        parentRevisionId: null,
      },
    },
  )
  const adminBody = await adminSaved.json()
  await mkdir(output, { recursive: true })
  await writeFile(
    `${output}/05-editor-plan.json`,
    JSON.stringify(
      {
        scope:
          'server nonfinancial outcome definition; UI-only prototype plan is not treated as persisted',
        expectedServerOutcomeEditorStatus: 403,
        editorStatus: saved.status(),
        editorBody,
        adminStatus: adminSaved.status(),
        adminBody,
        sensitiveImportStatus: imported.status(),
      },
      null,
      2,
    ),
  )
  expect(adminSaved.status(), JSON.stringify(adminBody)).toBe(201)
  expect(saved.status(), JSON.stringify(editorBody)).toBe(403)
  await control(request, { role: 'editor' })
  const browserErrors: string[] = [],
    rejectedAssets: { url: string; status: number }[] = []
  page.on('pageerror', (error) => browserErrors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400)
      rejectedAssets.push({ url: response.url(), status: response.status() })
  })
  await page.goto('/enterprise/demo/services/support/actuals')
  await expect(page.locator('main [aria-live="polite"]').first()).toHaveAttribute(
    'aria-busy',
    'false',
  )
  await page.getByLabel('첫 확인일', { exact: true }).fill('2026-11-15')
  await page.getByLabel('자료 담당 역할', { exact: true }).fill('합성 자료 담당자 V1')
  const planPanel = page.getByRole('region', { name: '실적 측정 계획', exact: true })
  const planButton = planPanel.getByRole('button', { name: '측정 계획 저장', exact: true })
  // 버튼 활성화를 실제 UI에서 확인하고 실패 화면·자산 오류를 항상 남긴다.
  try {
    await expect(planButton).toBeEnabled({ timeout: 10_000 })
    await planButton.click()
    await expect(planPanel.getByText('저장된 측정 계획:', { exact: false })).toContainText(
      '합성 자료 담당자 V1',
    )
    await page.reload()
    await expect(planPanel.getByText('저장된 측정 계획:', { exact: false })).toContainText(
      '2026-11-15',
    )
  } finally {
    await evidence(page, request, '05-editor-plan', {
      serverOutcomeDefinition: {
        editorStatus: saved.status(),
        adminStatus: adminSaved.status(),
        sensitiveImportStatus: imported.status(),
      },
      demoMeasurementPlan: {
        storage: 'browser local demo workspace',
        buttonDisabled: await planButton.isDisabled(),
        disabledReason: await planButton.getAttribute('title'),
        firstCheck: '2026-11-15',
        ownerRole: '합성 자료 담당자 V1',
        browserErrors,
        rejectedAssets,
      },
      roleScope:
        'fixture editor role protects server APIs; browser demo plan has no server role binding and does not prove full UX10',
    })
  }
})
test('V1: 과대 수입 요청은 확정 전에 거부하고 화면의 이전 요청은 이동 뒤 적용하지 않는다', async ({
  page,
  request,
}) => {
  const s = await stats(request),
    t = s.reviewTarget,
    before = s.counts
  const oversized = await request.post(`${root(t)}/measurement-imports`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: {
      dataMode: 'demo',
      ...s.bootstrap.measurement,
      sourceText: 'x'.repeat(5 * 1024 * 1024 + 1),
    },
  })
  await denied(oversized, 422)
  const afterSize = (await stats(request)).counts
  // 4xx 재전송 응답은 업무 롤백 뒤 별도 저장한다. 확정 업무 행은 증가하지 않아야 한다.
  for (const [key, value] of Object.entries(before)) {
    if (key !== 'completed_keys') expect(afterSize[key], key).toBe(value)
  }
  expect(afterSize.completed_keys - before.completed_keys).toBe(1)
  let held: (() => void) | undefined
  const gate = new Promise<void>((done) => {
    held = done
  })
  let seen: (() => void) | undefined
  const observed = new Promise<void>((done) => {
    seen = done
  })
  await page.route('**/enterprise/reviews/portfolio/**', async (route) => {
    seen?.()
    await gate
    try {
      await route.continue()
    } catch {
      /* 이동으로 취소된 이전 요청은 응답을 표시하지 않는다. */
    }
  })
  await page.goto('/enterprise/synthetic-server/review-output')
  await observed
  await page.goto('/enterprise/customer')
  held?.()
  await expect(page.getByTestId('server-review-report')).toHaveCount(0)
  noCanary(await page.locator('body').innerText())
  await evidence(page, request, '06-size-navigation', {
    oversizedStatus: oversized.status(),
    businessCountsBefore: before,
    businessCountsAfter: afterSize,
    rejectedResponseMetadata: 'one completed idempotency error response; no confirmed business row',
    staleScope: 'unmount navigation only; full account/project switch remains separate',
    compressionLimit: 'UNRUN',
    documentInstructions: 'UNRUN',
  })
})
