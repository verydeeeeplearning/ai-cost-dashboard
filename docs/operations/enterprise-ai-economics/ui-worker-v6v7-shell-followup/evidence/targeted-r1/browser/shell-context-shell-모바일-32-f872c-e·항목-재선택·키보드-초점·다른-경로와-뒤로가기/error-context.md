# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: shell-context.spec.ts >> shell 모바일 320/390·Escape·항목 재선택·키보드 초점·다른 경로와 뒤로가기
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:8:5

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('heading', { level: 1 })
Expected: "전사 현황"
Received: "업무·검토 요약"
Timeout:  30000ms

Call log:
  - Expect "toHaveText" getByRole('heading', { level: 1 }) with timeout 30000ms
  - waiting for getByRole('heading', { level: 1 })
    63 × locator resolved to <h1>업무·검토 요약</h1>
       - unexpected value "업무·검토 요약"

```

```yaml
- heading "업무·검토 요약" [level=1]
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { click, laborUnknown } from './repair-flows'
  4   | const root = '/enterprise/synthetic-server/screens',
  5   |   headers = { Authorization: 'Bearer synthetic-session' },
  6   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  7   | const output = () => `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/shell-context`
  8   | test('shell 모바일 320/390·Escape·항목 재선택·키보드 초점·다른 경로와 뒤로가기', async ({
  9   |   page,
  10  | }) => {
  11  |   const proof = []
  12  |   for (const width of [320, 390]) {
  13  |     await page.setViewportSize({ width, height: 900 })
  14  |     await page.goto(`${root}/overview`)
  15  |     const opener = page.getByRole('button', { name: '전사 메뉴', exact: true }),
  16  |       nav = page.locator('#enterprise-navigation')
  17  |     await expect(nav).toBeHidden()
  18  |     await opener.focus()
  19  |     await opener.press('Enter')
  20  |     await expect(nav).toBeVisible()
  21  |     await opener.press('Tab')
  22  |     await page.keyboard.press('Escape')
  23  |     await expect(nav).toBeHidden()
  24  |     await expect(opener).toBeFocused()
  25  |     await opener.press('Enter')
  26  |     await page.getByRole('link', { name: '전사 현황', exact: true }).click()
  27  |     await expect(nav).toBeHidden()
  28  |     await expect(opener).toBeFocused()
  29  |     await opener.press('Enter')
  30  |     await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  31  |     await expect(page.getByRole('heading', { level: 1 })).toHaveText('대안 비교')
  32  |     await expect(nav).toBeHidden()
  33  |     await page.goBack()
> 34  |     await expect(page.getByRole('heading', { level: 1 })).toHaveText('전사 현황')
      |                                                           ^ Error: expect(locator).toHaveText(expected) failed
  35  |     await expect(nav).toBeHidden()
  36  |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  37  |     expect(overflow).toBe(false)
  38  |     proof.push({
  39  |       width,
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
  101 |   await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText('nominal_cash')
  102 |   expect(
  103 |     await (
  104 |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  105 |     ).json(),
  106 |   ).toEqual(oldView)
  107 |   await page.reload()
  108 |   await expect(basis).toHaveValue('nominal_cash')
  109 |   await expect(page.getByTestId('tca-fingerprint')).toContainText(newView.fingerprint)
  110 |   await mkdir(output(), { recursive: true })
  111 |   await writeFile(
  112 |     `${output()}/basis.json`,
  113 |     JSON.stringify(
  114 |       {
  115 |         oldRun,
  116 |         newRun,
  117 |         oldView,
  118 |         newView,
  119 |         oldLedger,
  120 |         newLedger,
  121 |         beforeCounts: before.counts,
  122 |         missingCashDate: 'unknown retained',
  123 |       },
  124 |       null,
  125 |       2,
  126 |     ),
  127 |   )
  128 | })
  129 | test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  130 |   page,
  131 |   request,
  132 | }) => {
  133 |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  134 |     proof = []
```