# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: operations-policy.spec.ts >> 운영 수요: 대기·거절·대체와 변경 한도의 실제 고정 개정, 운영 적용 구분
- Location: test\e2e\enterprise-ui-v6v7\operations-policy.spec.ts:5:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('demand-revision')
Expected substring: "실제 한도 변경 아님"
Received string:    "수요 개정 be14d33d-474a-447f-bd1a-c5ff5446553e · 요청 20000 · 처리 18000 · 대기 2000 · 거절 0 · 대체 0 · 품질 unchanged · 실제 한도 변경 전"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByTestId('demand-revision') with timeout 30000ms
  - waiting for getByTestId('demand-revision')
    63 × locator resolved to <p data-testid="demand-revision">…</p>
       - unexpected value "수요 개정 be14d33d-474a-447f-bd1a-c5ff5446553e · 요청 20000 · 처리 18000 · 대기 2000 · 거절 0 · 대체 0 · 품질 unchanged · 실제 한도 변경 전"

```

```yaml
- paragraph: 수요 개정 be14d33d-474a-447f-bd1a-c5ff5446553e · 요청 20000 · 처리 18000 · 대기 2000 · 거절 0 · 대체 0 · 품질 unchanged · 실제 한도 변경 전
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test'
  2  | import { mkdir, writeFile } from 'node:fs/promises'
  3  | import { click } from './repair-flows'
  4  | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/repair'}/evidence`
  5  | test('운영 수요: 대기·거절·대체와 변경 한도의 실제 고정 개정, 운영 적용 구분', async ({
  6  |   page,
  7  |   request,
  8  | }) => {
  9  |   const headers = { Authorization: 'Bearer synthetic-session' }
  10 |   await page.goto('/enterprise/synthetic-server/screens/operations')
  11 |   await expect(
  12 |     page.getByRole('heading', { level: 2, name: '서버 운영 공수·수요·재투입' }),
  13 |   ).toBeVisible()
  14 |   await click(page, '운영 공수 개정 저장')
  15 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  16 |   const cases = [
  17 |     {
  18 |       kind: 'queued',
  19 |       limit: '18000',
  20 |       served: '18000',
  21 |       queued: '2000',
  22 |       rejected: '0',
  23 |       alternative: '0',
  24 |     },
  25 |     {
  26 |       kind: 'rejected',
  27 |       limit: '15000',
  28 |       served: '15000',
  29 |       queued: '0',
  30 |       rejected: '5000',
  31 |       alternative: '0',
  32 |     },
  33 |     {
  34 |       kind: 'alternative',
  35 |       limit: '17000',
  36 |       served: '17000',
  37 |       queued: '0',
  38 |       rejected: '0',
  39 |       alternative: '3000',
  40 |     },
  41 |   ]
  42 |   const rows = []
  43 |   for (const value of cases) {
  44 |     await page.getByLabel('수요 한도', { exact: true }).fill(value.limit)
  45 |     await page.getByLabel('초과 처리 방식').selectOption(value.kind)
  46 |     if (value.kind === 'alternative')
  47 |       await page.getByLabel('대체 품질 영향').selectOption('unknown')
  48 |     const previous = (await page.getByTestId('demand-revision').count())
  49 |       ? await page.getByTestId('demand-revision').innerText()
  50 |       : ''
  51 |     await click(page, '수요 정책 개정 저장')
  52 |     await expect(page.getByTestId('demand-revision')).not.toHaveText(previous)
  53 |     for (const [label, key] of [
  54 |       ['처리', 'served'],
  55 |       ['대기', 'queued'],
  56 |       ['거절', 'rejected'],
  57 |       ['대체', 'alternative'],
  58 |     ] as const)
  59 |       await expect(page.getByTestId('demand-revision')).toContainText(`${label} ${value[key]}`)
> 60 |     await expect(page.getByTestId('demand-revision')).toContainText('실제 한도 변경 아님')
     |                                                       ^ Error: expect(locator).toContainText(expected) failed
  61 |     if (value.kind === 'alternative')
  62 |       await expect(page.getByTestId('demand-revision')).toContainText('품질 unknown')
  63 |     rows.push({ input: value, actual: await page.getByTestId('demand-revision').innerText() })
  64 |   }
  65 |   await mkdir(output, { recursive: true })
  66 |   await page.screenshot({ path: `${output}/repair-demand-three-policies.png`, fullPage: true })
  67 |   const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  68 |   await writeFile(
  69 |     `${output}/repair-demand-three-policies.json`,
  70 |     JSON.stringify(
  71 |       {
  72 |         mode: 'synthetic / actual production HTTP+PGlite',
  73 |         rows,
  74 |         journal: stats.journal,
  75 |         executionApplication: 'unrun; actual operations not applied',
  76 |       },
  77 |       null,
  78 |       2,
  79 |     ),
  80 |   )
  81 | })
  82 | 
```