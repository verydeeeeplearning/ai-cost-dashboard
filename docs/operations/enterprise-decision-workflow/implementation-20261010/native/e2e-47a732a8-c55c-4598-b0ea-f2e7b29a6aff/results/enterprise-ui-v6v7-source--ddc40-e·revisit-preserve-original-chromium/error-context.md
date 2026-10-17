# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\source-adoption.spec.ts >> UX09 actual TCP producer: empty·explicit mapping·preview cancel·single adoption·separate TC freeze·revisit preserve original
- Location: test\e2e\enterprise-ui-v6v7\source-adoption.spec.ts:5:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const headers = { Authorization: 'Bearer synthetic-session' },
  4   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  5   | test('UX09 actual TCP producer: empty·explicit mapping·preview cancel·single adoption·separate TC freeze·revisit preserve original', async ({
  6   |   page,
  7   |   request,
  8   | }) => {
> 9   |   const seed = await (await request.get('/__ui-fixture/legacy-seed')).json(),
      |                ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  10  |     before = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  11  |   await page.goto('/enterprise/synthetic-server/screens/economics')
  12  |   const panel = page.getByRole('region', { name: '공급 후보 고정 계획 원장 채택' })
  13  |   await expect(panel.getByRole('button', { name: '새 계획 원장 채택', exact: true })).toBeDisabled()
  14  |   await expect(
  15  |     panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }),
  16  |   ).toBeDisabled()
  17  |   await panel.getByLabel('채택 원천 run ID').fill(seed.sourceRunId)
  18  |   await panel.getByLabel('채택 원장 경계 ID').fill(seed.boundaryRevisionId)
  19  |   await panel.getByLabel('명시적 기간 연결 JSON').fill(JSON.stringify(seed.periods))
  20  |   await panel.getByLabel('채택 기간 ID · 쉼표 구분').fill(seed.periodIds.join(','))
  21  |   await panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }).click()
  22  |   await expect(panel.getByTestId('legacy-adoption-preview')).toBeVisible()
  23  |   expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
  24  |     before,
  25  |   )
  26  |   await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  27  |   await page.getByRole('button', { name: '채택 확인 취소', exact: true }).click()
  28  |   expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
  29  |     before,
  30  |   )
  31  |   await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  32  |   await page
  33  |     .getByRole('button', { name: '채택 확인 실행', exact: true })
  34  |     .evaluate((b: HTMLButtonElement) => {
  35  |       b.click()
  36  |       b.click()
  37  |       b.click()
  38  |     })
  39  |   await expect(panel.getByTestId('legacy-adoption-saved')).toBeVisible()
  40  |   const after = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  41  |   expect(after.counts.proofs).toBe(before.counts.proofs + 1)
  42  |   expect(after.counts.ledgers).toBe(before.counts.ledgers + 1)
  43  |   expect(after.counts.audit).toBe(before.counts.audit + 1)
  44  |   expect(after.counts.tca).toBe(before.counts.tca)
  45  |   expect(after.original).toEqual(before.original)
  46  |   const projection = new URL(page.url()).searchParams.get('legacyProjection')!
  47  |   const proofResponse = await request.get(
  48  |     `${base}/legacy-plan-projections/${projection}?dataMode=demo`,
  49  |     { headers },
  50  |   )
  51  |   expect(proofResponse.status()).toBe(200)
  52  |   expect(proofResponse.headers()['cache-control']).toContain('no-store')
  53  |   const proof = await proofResponse.json()
  54  |   expect(proof.sourceRunId).toBe(seed.sourceRunId)
  55  |   expect(proof.syntheticDependency).toBe(true)
  56  |   await panel.getByRole('button', { name: '채택 원장 TC 미리보기', exact: true }).click()
  57  |   await expect(
  58  |     panel.getByLabel('채택 원장 TC 미리보기').getByTestId('tc-preview-total'),
  59  |   ).toBeVisible()
  60  |   await panel.getByRole('button', { name: '채택 원장 새 TC 고정', exact: true }).click()
  61  |   await page
  62  |     .getByRole('button', { name: '채택 확인 실행', exact: true })
  63  |     .evaluate((b: HTMLButtonElement) => {
  64  |       b.click()
  65  |       b.click()
  66  |     })
  67  |   await expect(panel.getByTestId('legacy-adoption-fixed')).toBeVisible()
  68  |   const frozen = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  69  |   expect(frozen.counts.tca).toBe(after.counts.tca + 1)
  70  |   expect(frozen.counts.proofs).toBe(after.counts.proofs)
  71  |   expect(frozen.original).toEqual(before.original)
  72  |   const run = new URL(page.url()).searchParams.get('legacyTcaRun')!,
  73  |     old = await (
  74  |       await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })
  75  |     ).json()
  76  |   const ledgerId = new URL(page.url()).searchParams.get('legacyLedger')!,
  77  |     ledgerRead = await request.get(
  78  |       `${base}/tca-ledgers/${ledgerId}?dataMode=demo&revisionId=${old.document.scenario.tca.ledgerRevisionId}`,
  79  |       { headers },
  80  |     )
  81  |   expect(ledgerRead.status()).toBe(200)
  82  |   const ledger = await ledgerRead.json(),
  83  |     sourceLines = ledger.revision.lines.filter(
  84  |       (line: { sourceProjection?: unknown }) => line.sourceProjection,
  85  |     ),
  86  |     fixedPanel = panel.getByTestId('legacy-adoption-fixed'),
  87  |     detailButton = fixedPanel.getByRole('button', { name: '총비용 근거 상세', exact: true }),
  88  |     drawer = page.getByRole('dialog', { name: '고정 비용 근거 상세' })
  89  |   expect(sourceLines.length).toBeGreaterThan(0)
  90  |   await detailButton.click()
  91  |   await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  92  |   await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  93  |   for (const line of sourceLines)
  94  |     await expect(drawer).toContainText(`원천 행 ${line.sourceProjection.rowKey}`)
  95  |   await page.keyboard.press('Escape')
  96  |   await expect(detailButton).toBeFocused()
  97  |   await page.setViewportSize({ width: 390, height: 844 })
  98  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  99  |   await page.reload()
  100 |   await expect(panel.getByTestId('legacy-adoption-proof')).toContainText(projection)
  101 |   await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  102 |   await detailButton.click()
  103 |   await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  104 |   await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  105 |   await page.keyboard.press('Escape')
  106 |   await page.goto('/enterprise/synthetic-server/screens/service')
  107 |   await page.goBack()
  108 |   await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  109 |   const read = await (
```