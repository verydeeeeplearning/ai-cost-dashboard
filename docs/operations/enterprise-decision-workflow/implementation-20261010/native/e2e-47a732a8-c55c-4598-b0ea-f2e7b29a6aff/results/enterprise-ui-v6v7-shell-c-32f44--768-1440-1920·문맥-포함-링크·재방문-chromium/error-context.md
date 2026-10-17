# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\shell-context.spec.ts >> 서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:136:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  40  |       closedMenuHidden: true,
  41  |       escapeFocusReturned: true,
  42  |       currentReselectFocusReturned: true,
  43  |       backClosed: true,
  44  |       overflow,
  45  |     })
  46  |   }
  47  |   await mkdir(output(), { recursive: true })
  48  |   await writeFile(`${output()}/mobile.json`, JSON.stringify(proof, null, 2))
  49  | })
  50  | test('TC header 기준 전환: 취소 무쓰기·새 경계·서버 미리보기/고정/CSV·과거 불변·재방문', async ({
  51  |   page,
  52  |   request,
  53  | }) => {
  54  |   await page.goto(`${root}/economics`)
  55  |   await laborUnknown(page)
  56  |   await click(page, '서버 TC 고정 저장')
  57  |   await click(page, '고정 저장 확인')
  58  |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  59  |   const ledgerId = new URL(page.url()).searchParams.get('editableLedger')!,
  60  |     oldRun = new URL(page.url()).searchParams.get('tcaRun')!,
  61  |     oldView = await (
  62  |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  63  |     ).json(),
  64  |     oldLedger = await (
  65  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  66  |     ).json(),
  67  |     before = await (await request.get('/__ui-fixture/stats', { headers })).json(),
  68  |     basis = page.getByLabel('금액 기준', { exact: true })
  69  |   await expect(basis).toHaveValue('period_cost')
  70  |   await basis.selectOption('nominal_cash')
  71  |   await page.keyboard.press('Escape')
  72  |   await expect(basis).toBeFocused()
  73  |   await expect(basis).toHaveValue('period_cost')
  74  |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  75  |     before.counts,
  76  |   )
  77  |   await basis.selectOption('nominal_cash')
  78  |   await click(page, '금액 기준 새 경계 저장')
  79  |   await expect(basis).toHaveValue('nominal_cash')
  80  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  81  |   await click(page, '서버 TC 미리보기')
  82  |   const preview = page.getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })
  83  |   await expect(preview).toContainText('nominal_cash')
  84  |   await expect(preview.getByTestId('tc-preview-total')).toContainText('미산정')
  85  |   await click(page, '서버 TC 고정 저장')
  86  |   await click(page, '고정 저장 확인')
  87  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeEnabled()
  88  |   const newRun = new URL(page.url()).searchParams.get('tcaRun')!
  89  |   expect(newRun).not.toBe(oldRun)
  90  |   const newView = await (
  91  |       await request.get(`${base}/tca-evaluations/${newRun}?dataMode=demo`, { headers })
  92  |     ).json(),
  93  |     newLedger = await (
  94  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  95  |     ).json()
  96  |   expect(newView.document.result.recognitionBasis).toBe('nominal_cash')
  97  |   expect(newView.document.scenario.tca.boundaryRevisionId).toBe(newLedger.boundary.id)
  98  |   expect(newLedger.boundary.id).not.toBe(oldLedger.boundary.id)
  99  |   expect(newView.fingerprint).not.toBe(oldView.fingerprint)
  100 |   await click(page, '서버 전체 CSV 받기')
  101 |   await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText(newView.fingerprint)
  102 |   const csv = await page.getByLabel('서버 CSV 본문', { exact: true }).inputValue()
  103 |   expect(
  104 |     await (
  105 |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  106 |     ).json(),
  107 |   ).toEqual(oldView)
  108 |   await page.reload()
  109 |   await expect(basis).toHaveValue('nominal_cash')
  110 |   await expect(page.getByTestId('tca-fingerprint')).toContainText(newView.fingerprint)
  111 |   await mkdir(output(), { recursive: true })
  112 |   await writeFile(
  113 |     `${output()}/basis.json`,
  114 |     JSON.stringify(
  115 |       {
  116 |         oldRun,
  117 |         newRun,
  118 |         oldView,
  119 |         newView,
  120 |         oldLedger,
  121 |         newLedger,
  122 |         beforeCounts: before.counts,
  123 |         missingCashDate: 'unknown retained',
  124 |         csv,
  125 |         basisColumnPresent: csv.includes('recognitionBasis'),
  126 |         fixedResultAndCsvFingerprintSame: csv.includes(newView.fingerprint),
  127 |       },
  128 |       null,
  129 |       2,
  130 |     ),
  131 |   )
  132 |   await writeFile(`${output()}/cash-result.csv`, csv)
  133 |   // Full CSV must explicitly carry the server-fixed recognition basis. Keep RED until the common exporter adds it.
  134 |   expect(csv).toContain('nominal_cash')
  135 | })
  136 | test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  137 |   page,
  138 |   request,
  139 | }) => {
> 140 |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
      |             ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  141 |     proof = []
  142 |   for (const width of [320, 390, 768, 1440, 1920]) {
  143 |     await page.setViewportSize({ width, height: 1080 })
  144 |     await page.goto(`${root}/comparison`)
  145 |     await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  146 |     await expect(page.getByRole('banner')).toContainText(b.operatingService.revision.name)
  147 |     await expect(page.getByRole('banner')).toContainText(
  148 |       b.decision.revision.baselineAlternativeRevisionId,
  149 |     )
  150 |     await expect(page.getByRole('banner')).toContainText(b.decision.revision.period.start)
  151 |     await expect(page.getByLabel('금액 기준', { exact: true })).toBeVisible()
  152 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  153 |     expect(overflow).toBe(false)
  154 |     await mkdir(output(), { recursive: true })
  155 |     await page.screenshot({ path: `${output()}/context-${width}.png`, fullPage: true })
  156 |     proof.push({ width, overflow, header: await page.getByRole('banner').innerText() })
  157 |   }
  158 |   await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  159 |   await expect
  160 |     .poll(() => new URL(page.url()).searchParams.get('organizationId'))
  161 |     .toBe(b.scenario.tca.organizationId)
  162 |   expect(new URL(page.url()).searchParams.get('baselineAlternativeRevisionId')).toBe(
  163 |     b.decision.revision.baselineAlternativeRevisionId,
  164 |   )
  165 |   await page.reload()
  166 |   await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  167 |   await writeFile(`${output()}/context.json`, JSON.stringify(proof, null, 2))
  168 | })
  169 | 
```