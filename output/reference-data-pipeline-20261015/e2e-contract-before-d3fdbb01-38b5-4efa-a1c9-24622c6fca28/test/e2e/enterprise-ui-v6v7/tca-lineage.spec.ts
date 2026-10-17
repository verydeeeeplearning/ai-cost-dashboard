import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { click, laborUnknown } from './repair-flows'
import * as currentUi from './current-ui-flows'
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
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
  for (const binding of ['ledger', 'boundary', 'line'] as const) {
    await page.route(`**/tca-ledgers/${ledgerId}?**`, async (route) => {
      const response = await route.fetch(),
        value = await response.json()
      if (binding === 'ledger') value.revision.payloadHash = 'f'.repeat(64)
      else if (binding === 'boundary') value.boundary.payloadHash = 'f'.repeat(64)
      else for (const line of value.revision.lines) line.payloadHash = 'f'.repeat(64)
      await route.fulfill({ response, json: value })
    })
    await page.reload()
    await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
    await button.click()
    await expect(drawer).toContainText('이 결과와 같은 고정 원장 개정의 현재 읽기가 필요합니다.')
    await expect(drawer).not.toContainText(`책임 역할 ${labor.ownerRole}`)
    await expect(drawer.getByTestId(`fixed-line-details-${labor.sourceLineKey}`)).toHaveCount(0)
    mismatches.push({ binding, detailedFieldsHidden: true, fingerprintPreserved: fingerprint })
    await page.keyboard.press('Escape')
    await page.unroute(`**/tca-ledgers/${ledgerId}?**`)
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
  await fixed.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  await expect(page.getByTestId('tca-fingerprint')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: '고정 비용 근거 상세' })).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toContain(`책임 역할 ${labor.ownerRole}`)
  const restored = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'active' },
  })
  expect(restored.status()).toBe(200)
})
