# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-preparation.spec.ts >> J08 준비 계약만 실행: 빈 식별자·미입수·부분 mock 브라우저 기록 · 취소/반복/모바일 재방문 · 서버 복제 미실행
- Location: test\e2e\enterprise-ui-v6v7\customer-preparation.spec.ts:4:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('customer-review-prepared')
Expected substring: "0c139408-522e-4f73-b3b8-442cbcd0c1d6"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByTestId('customer-review-prepared') with timeout 30000ms
  - waiting for getByTestId('customer-review-prepared')

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { CUSTOMER_PREPARATION_STORAGE_KEY } from '@/infrastructure/persistence/browser-customer-review-preparation-repository'
  4   | test('J08 준비 계약만 실행: 빈 식별자·미입수·부분 mock 브라우저 기록 · 취소/반복/모바일 재방문 · 서버 복제 미실행', async ({
  5   |   page,
  6   |   request,
  7   | }) => {
  8   |   const headers = { Authorization: 'Bearer synthetic-session' }
  9   |   const stats = async () =>
  10  |     (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  11  |   const before = await stats()
  12  |   const apiWrites: string[] = []
  13  |   page.on('request', (r) => {
  14  |     if (r.url().includes('/api/') && r.method() === 'POST') apiWrites.push(r.url())
  15  |   })
  16  |   const url = '/enterprise/synthetic-server/prepare-customer-review'
  17  |   await page.goto(url)
  18  |   const stored = async () =>
  19  |     page.evaluate((key) => {
  20  |       const raw = localStorage.getItem(key)
  21  |       return raw ? JSON.parse(raw) : null
  22  |     }, CUSTOMER_PREPARATION_STORAGE_KEY)
  23  |   const prepare = page.getByRole('button', { name: '새 빈 검토 입력서 준비 확인', exact: true })
  24  |   await expect(prepare).toBeEnabled()
  25  |   expect(await stored()).toBeNull()
  26  |   await prepare.click()
  27  |   await page.getByRole('button', { name: '입력서 기록 취소', exact: true }).click()
  28  |   expect(await stored()).toBeNull()
  29  |   await prepare.click()
  30  |   await page
  31  |     .getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true })
  32  |     .evaluate((button: HTMLButtonElement) => {
  33  |       button.click()
  34  |       button.click()
  35  |       button.click()
  36  |     })
  37  |   const prepared = page.getByTestId('customer-review-prepared')
  38  |   await expect(prepared).toContainText('connection_deferred')
  39  |   await expect(prepared).toContainText('audit_only')
  40  |   await expect(prepared).toContainText('관측 0개 · 공개 참조 0개')
  41  |   const first = await stored()
  42  |   expect(first.generation).toBe(1)
  43  |   expect(first.records).toHaveLength(1)
  44  |   const original = first.records[0].preparation
  45  |   expect(original.id).not.toBe(original.revisionId)
  46  |   expect(original.derivedFrom).toEqual({
  47  |     fixtureRevisionId: 'DEMO-OPS-MONTH-r1',
  48  |     relationship: 'audit_only',
  49  |   })
  50  |   expect(original.internalValues).toEqual({})
  51  |   expect(original.observations).toEqual([])
  52  |   expect(original.publicReferences).toEqual([])
  53  |   expect(original.syntheticDependency).toBe(false)
  54  |   expect(
  55  |     original.requirements.every(
  56  |       (x: { status: string; fixed: unknown }) => x.status === 'missing' && x.fixed === null,
  57  |     ),
  58  |   ).toBe(true)
  59  |   await page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }).fill('12000')
  60  |   await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  61  |   await page.getByRole('button', { name: '입력서 기록 취소', exact: true }).click()
  62  |   expect(await stored()).toEqual(first)
  63  |   await page.getByRole('button', { name: '일부 합성 입력서 기록 확인', exact: true }).click()
  64  |   await page
  65  |     .getByRole('button', { name: '브라우저 합성 준비서 기록', exact: true })
  66  |     .evaluate((button: HTMLButtonElement) => {
  67  |       button.click()
  68  |       button.click()
  69  |     })
  70  |   await expect(page.getByTestId('customer-review-mock-scope')).toContainText(
  71  |     'acceptedOutcomes=12000 · synthetic_fixture',
  72  |   )
  73  |   const saved = await stored()
  74  |   expect(saved.generation).toBe(2)
  75  |   expect(saved.records[0]).toEqual(first.records[0])
  76  |   expect(saved.records[1].preparation).toEqual(original)
  77  |   expect(saved.records[1].mockInputs).toEqual([
  78  |     {
  79  |       field: 'acceptedOutcomes',
  80  |       value: '12000',
  81  |       sourceKind: 'synthetic_fixture',
  82  |       status: 'mock_draft',
  83  |     },
  84  |   ])
  85  |   expect(saved.records[1].syntheticDependency).toBe(true)
  86  |   expect(saved.records[1].execution).toBe('browser_preparation_only')
  87  |   await page.setViewportSize({ width: 390, height: 844 })
  88  |   await page.reload()
  89  |   await expect(prepared).toContainText(original.id)
  90  |   await expect(
  91  |     page.getByLabel('합성 대체자료 초안 · acceptedOutcomes', { exact: true }),
  92  |   ).toHaveValue('12000')
  93  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  94  |   await page.getByRole('link', { name: '서버 업무 요약으로 돌아가기', exact: true }).click()
  95  |   await page.goBack()
> 96  |   await expect(prepared).toContainText(original.id)
      |                          ^ Error: expect(locator).toContainText(expected) failed
  97  |   expect(await stored()).toEqual(saved)
  98  |   expect(await stats()).toEqual(before)
  99  |   expect(apiWrites).toEqual([])
  100 |   const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/customer-preparation`
  101 |   await mkdir(output, { recursive: true })
  102 |   await page.screenshot({ path: `${output}/prepared-mobile.png`, fullPage: true })
  103 |   await writeFile(
  104 |     `${output}/proof.json`,
  105 |     JSON.stringify(
  106 |       {
  107 |         scope:
  108 |           'actual browser + application prepare + browser-only immutable mock drafts; no server clone, customer data, observations, approval or payment',
  109 |         originalOracle: 'J08 server clone remains UNRUN/blocked',
  110 |         before,
  111 |         after: await stats(),
  112 |         saved,
  113 |         apiWrites,
  114 |         cancelNoWrite: true,
  115 |         repeatedClickSingleRecord: true,
  116 |         mobileReloadBackRestored: true,
  117 |         serverClone: 'UNRUN: no persisted clone API at received common checkpoint',
  118 |         customer: 'connection_deferred',
  119 |       },
  120 |       null,
  121 |       2,
  122 |     ),
  123 |   )
  124 | })
  125 | 
```