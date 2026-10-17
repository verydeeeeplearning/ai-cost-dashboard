import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { click, laborUnknown } from './repair-flows'
import * as currentUi from './current-ui-flows'
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'

test.afterEach(async ({ request }) => {
  const restored = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'active' },
  })
  expect(restored.status()).toBe(200)
})
test('TC 고정 원장 상세: 동일revision/hash의 담당·가정·수량단가·기간·세금·포함·배부, 정정 후 과거 상세 불변', async ({
  page,
  request,
}) => {
  await page.goto('/enterprise/synthetic-server/screens/economics')
  await expect(page.getByRole('region', { name: '서버 비용 가정 원장 편집' })).toBeVisible()
  await laborUnknown(page)
  const ledgerId = new URL(page.url()).searchParams.get('editableLedger')!,
    old = await (
      await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
    ).json(),
    labor = old.revision.lines.find((x: { categoryId: string }) => x.categoryId === 'personnel')
  await click(page, '서버 TC 고정 저장')
  await currentUi.confirmAndReadFixedTca(page, request)
  await expect(currentUi.fixedTcaReference(page)).toBeVisible()
  const run = new URL(page.url()).searchParams.get('tcaRun')!,
    fingerprint = await currentUi.fixedTcaFingerprint(page),
    fixed = currentUi.fixedTcaRegion(page),
    button = fixed.getByRole('button', { name: /^총비용 근거 ·/ })
  await button.click()
  const drawer = page.getByRole('dialog', { name: '총비용 고정 근거', exact: true })
  expect(old.ledgerId).toBe(ledgerId)
  await expect(drawer).toContainText(`원장 ${old.revision.id}`)
  await expect(drawer).toContainText(old.revision.payloadHash)
  await expect(drawer).toContainText(`책임 역할 ${labor.ownerRole}`)
  await expect(drawer).toContainText('수량 6')
  await expect(drawer).toContainText('단가 9000000 KRW')
  await expect(drawer).toContainText('인식 정책')
  await expect(drawer).toContainText('세금 정책')
  await expect(drawer).toContainText('포함 관계')
  await expect(drawer).toContainText('배부 범위 unallocated')
  await expect(drawer).toContainText(labor.assumptions[0])
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await page.getByLabel('담당 역할 · 인력', { exact: true }).fill('정정된 편집 담당')
  await click(page, '비용 가정 원장 개정 저장')
  await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  await page.reload()
  await currentUi.readFixedTca(page, request, run)
  expect(await currentUi.fixedTcaFingerprint(page)).toBe(fingerprint)
  await button.click()
  await expect(drawer).toContainText(`책임 역할 ${labor.ownerRole}`)
  await expect(drawer).not.toContainText('정정된 편집 담당')
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/tca-lineage`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/fixed-old-after-correction.png`, fullPage: true })
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope: 'synthetic actor / actual fixed historical ledger GET and TC GET',
        ledgerId,
        oldLedger: old.revision.id,
        run,
        fingerprint,
        body: await drawer.innerText(),
      },
      null,
      2,
    ),
  )
  await page.keyboard.press('Escape')
  const mismatches = []
  const fixedLedgerPattern = `**/tca-ledger-revisions/${old.revision.id}?**`
  for (const binding of ['ledger', 'boundary', 'line'] as const) {
    let injected = 0
    await page.route(fixedLedgerPattern, async (route) => {
      const url = new URL(route.request().url())
      expect(url.searchParams.get('dataMode')).toBe('demo')
      expect(url.searchParams.get('expectedLedgerHash')).toBe(old.revision.payloadHash)
      const response = await route.fetch(),
        value = await response.json()
      expect(response.status()).toBe(200)
      if (binding === 'ledger') value.revision.payloadHash = 'f'.repeat(64)
      else if (binding === 'boundary') value.boundary.payloadHash = 'f'.repeat(64)
      else for (const line of value.revision.lines) line.payloadHash = 'f'.repeat(64)
      injected++
      await route.fulfill({ response, json: value })
    })
    await page.reload()
    await expect.poll(() => injected).toBeGreaterThan(0)
    await expect(fixed.getByRole('alert')).toHaveText(
      '같은 고정 TC의 범위·개정·hash 근거를 확인하지 못했습니다.',
    )
    await expect(page.getByLabel('근거 조회 TC 실행 ID', { exact: true })).toHaveValue(run)
    await expect(currentUi.fixedTcaReference(page)).toHaveCount(0)
    await expect(fixed.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toHaveCount(0)
    await expect(fixed).not.toContainText(`책임 역할 ${labor.ownerRole}`)
    await expect(page.getByTestId(`fixed-line-details-${labor.sourceLineKey}`)).toHaveCount(0)
    const retainedResponse = await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, {
      headers,
    })
    expect(retainedResponse.status()).toBe(200)
    const retained = await retainedResponse.json()
    expect(retained.fingerprint).toBe(fingerprint)
    expect(retained.document.inputManifest.ledgerHash).toBe(old.revision.payloadHash)
    mismatches.push({
      binding,
      injected,
      detailedFieldsHidden: true,
      fingerprintPreservedOnServer: retained.fingerprint,
    })
    await page.unroute(fixedLedgerPattern)
    await currentUi.readFixedTca(page, request, run)
    expect(await currentUi.fixedTcaFingerprint(page)).toBe(fingerprint)
    await button.click()
    await expect(drawer).toContainText(`책임 역할 ${labor.ownerRole}`)
    await expect(drawer).not.toContainText('정정된 편집 담당')
    await page.keyboard.press('Escape')
  }
  await writeFile(
    `${out}/hash-mismatches.json`,
    JSON.stringify(
      { scope: 'browser transport negative fixture; server rows unchanged', mismatches },
      null,
      2,
    ),
  )
  const denied = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'removed' },
  })
  expect(denied.status()).toBe(200)
  await fixed.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회', exact: true }).click()
  expect(
    (await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })).status(),
  ).toBe(404)
  await expect(page.getByTestId('tca-fingerprint')).toHaveCount(0)
  await expect(drawer).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toContain(`책임 역할 ${labor.ownerRole}`)
  const restored = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'active' },
  })
  expect(restored.status()).toBe(200)
  const recovered = await currentUi.readFixedTca(page, request, run)
  expect(recovered.fingerprint).toBe(fingerprint)
})
